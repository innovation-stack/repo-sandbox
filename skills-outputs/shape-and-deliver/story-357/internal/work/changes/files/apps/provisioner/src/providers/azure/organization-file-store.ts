import {
    fileStoreContainerIdOf,
    fileStoreIdOf,
    organizationFileStore,
    readyWithinSeconds,
} from "@repo-sandbox/azure/organization-file-store";
import { organizationSubnetIdOf } from "@repo-sandbox/azure/organization-network";
import { namesOf } from "@repo-sandbox/azure/resource-names";
import { storageBlobDataContributor } from "@repo-sandbox/azure/role-ids";
import { sandboxGroupIdentity } from "@repo-sandbox/azure/sandbox-service";
import type { SandboxGroupRequest } from "@repo-sandbox/azure/guard-rails";
import { retry } from "@repo-sandbox/retry/retry-policy";
import { Duration, Effect } from "effect";
import type { AzureDoor } from "./door";
import { passesByItself, sandboxGroupIdOf } from "./sandbox-group";

// An organization's file store: its own storage account and container, the subnet rule that admits only its own subnet,
// its sandbox group's volume of the container and the container-scoped data role for the group's own identity, then the
// volume read back as ready, which proves the chain before the organization is marked ready. The provisioner runs no
// sandbox and holds no sandbox action: a mount of the container by a real sandbox is proved by the live suite, signed in
// as someone who holds the sandboxes role. Every request goes through the door, so the guard rails refuse an account
// that is not locked down, another organization's subnet, and a role wider than the container; Azure itself refuses the
// blob data role anywhere but the file stores' resource group.

/** How long the provisioner waits for Azure to make the sandbox group again with its identity, which it has already made. */
const sandboxGroupWait = Duration.minutes(5);

/**
 * The waits before each new try at the data role: an identity that has just been made may be refused for a short while
 * before Azure knows it everywhere, so the tries span a little over a minute.
 */
const roleWaits: readonly Duration.Duration[] = [5, 10, 20, 40].map((seconds) => Duration.seconds(seconds));

/** What the provisioner knows when it asks for an organization's file store. */
export type FileStoreAsk = Pick<SandboxGroupRequest, "limits" | "otherCoreCaps" | "regionCoreQuota"> & {
    readonly organizationId: string;
    readonly subscriptionId: string;
    readonly region: string;
    /** The tags the account carries; they must name the organization. */
    readonly tags: Readonly<Record<string, string>>;
};

/**
 * Makes the organization's file store and proves it is reachable: its account with its one subnet rule, then the container
 * with versioning and soft-delete, then the sandbox group with its own identity (the same request that made it, now
 * naming the identity), the container-scoped data role for that identity, the group's volume of the container, and the
 * volume read back until it is ready, cut off at 90 seconds. The role is granted before the volume is made, so Azure has
 * the longer to apply it. A role this call has just made may not be applied yet, so then a volume that timed out is read
 * once more; with the role already held, one timeout ends the step as `FileStoreNotReady`, and a second timeout of a
 * fresh role does too.
 * Asking again changes nothing: every name is made from the organization's id alone, and the role's from the container,
 * the identity and the role.
 * @param door the door every call to Azure goes through
 * @param ask the organization, its place, its labels and the group's limits
 * @param waits the waits before each new try at the role
 * @returns where the file store is, its account's id, or the door's refusal or failure, `RetryGaveUp`,
 * `FileStoreNotReady` or `OrganizationIdInvalid`
 */
export const prepareOrganizationFileStore = Effect.fn("AzureOrganizationFileStore.prepare")(function* (
    door: AzureDoor,
    ask: FileStoreAsk,
    waits: readonly Duration.Input[] = roleWaits,
) {
    const names = yield* namesOf(ask.organizationId);
    const belongsTo = { kind: "organization", id: ask.organizationId } as const;
    const made = { tags: ask.tags, belongsTo };
    const accountId = fileStoreIdOf(ask.subscriptionId, names);
    const containerId = fileStoreContainerIdOf(accountId);
    const groupId = sandboxGroupIdOf(ask.subscriptionId, names);
    yield* door.createFileStoreAccount({
        ...made,
        id: accountId,
        location: ask.region,
        subnetId: organizationSubnetIdOf(ask.subscriptionId, names.resourceGroup, names),
    });
    yield* door.createFileStoreContainer({ ...made, accountId, containerId });
    // A group made before it held an identity is made again with it; one that holds it is left as it is.
    yield* door.createSandboxGroup({
        ...made,
        id: groupId,
        location: ask.region,
        identity: sandboxGroupIdentity,
        limits: ask.limits,
        otherCoreCaps: ask.otherCoreCaps,
        regionCoreQuota: ask.regionCoreQuota,
        wait: sandboxGroupWait,
    });
    const role = yield* retry(
        door.grantFileStoreRole({
            ...made,
            groupId,
            containerId,
            roleDefinitionId: `/subscriptions/${ask.subscriptionId}/providers/Microsoft.Authorization/roleDefinitions/${storageBlobDataContributor.id}`,
        }),
        { waits, worthRetrying: passesByItself },
    );
    yield* door.createFileStoreVolume({
        ...made,
        groupId,
        account: names.fileStore,
        container: organizationFileStore.container,
    });
    const ready = door.waitForFileStoreVolume({
        ...made,
        groupId,
        wait: Duration.seconds(readyWithinSeconds),
    });
    // A role made by this very call may not be applied yet, so a volume not ready is read once more; a role already held
    // for an earlier pass is applied, so a volume not ready then is not ready for another reason and ends the step.
    yield* role.created ? ready.pipe(Effect.catchTag("FileStoreNotReady", () => ready)) : ready;
    return { accountId };
});
