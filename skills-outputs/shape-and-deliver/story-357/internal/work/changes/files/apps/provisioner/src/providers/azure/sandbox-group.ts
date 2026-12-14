import { networkConnectionIdOf, organizationSubnetIdOf } from "@repo-sandbox/azure/organization-network";
import { namesOf, type OrganizationNames } from "@repo-sandbox/azure/resource-names";
import type { Principal } from "@repo-sandbox/azure/principal";
import { serviceRoles } from "@repo-sandbox/azure/role-ids";
import { sandboxGroupResourceType } from "@repo-sandbox/azure/sandbox-service";
import type { SandboxGroupRequest } from "@repo-sandbox/azure/guard-rails";
import { retry } from "@repo-sandbox/retry/retry-policy";
import { Duration, Effect } from "effect";
import type { AzureDoor } from "./door";

// A customer's sandbox group: one per organization, made inside its resource group, so removing that group removes it
// with everything in it. It holds its own system-assigned identity, which receives the role on the organization's file
// store container and no other. It carries one role assignment, the Run orchestrator's, made when the group is made, and one
// connection to the organization's own subnet, which already exists: its network is made before the group.

/** How long the provisioner waits for Azure to make a sandbox group, which takes about 40 seconds. */
const sandboxGroupWait = Duration.minutes(5);

/**
 * The waits before each new try at the orchestrator's assignment: a group that has just become ready may refuse it for a
 * short while, so the tries span a little over a minute.
 */
const orchestratorWaits: readonly Duration.Duration[] = [5, 10, 20, 40].map((seconds) => Duration.seconds(seconds));

/** What the provisioner knows when it asks for an organization's sandbox group. */
export type SandboxGroupAsk = Pick<SandboxGroupRequest, "identity" | "limits" | "otherCoreCaps" | "regionCoreQuota"> & {
    readonly organizationId: string;
    readonly subscriptionId: string;
    readonly region: string;
    /** The tags the group carries; they must name the organization. */
    readonly tags: Readonly<Record<string, string>>;
    /** Who receives the runner role on the group, and no one else. */
    readonly orchestrator: Principal;
};

/** Azure refused the assignment for a reason that passes by itself: the group or the identity is not yet known everywhere. */
export const passesByItself = (failure: {
    readonly _tag: string;
    readonly status?: number | undefined;
    readonly code?: string | undefined;
}) => failure._tag === "AzureCallFailed" && (failure.status === 403 || failure.code === "PrincipalNotFound");

/**
 * Where an organization's sandbox group is, as Azure names it.
 * @param subscriptionId the subscription the provisioner works in
 * @param names the organization's names
 * @returns the group's id
 */
export const sandboxGroupIdOf = (
    subscriptionId: string,
    names: Pick<OrganizationNames, "resourceGroup" | "sandboxGroup">,
) =>
    `/subscriptions/${subscriptionId}/resourceGroups/${names.resourceGroup}/providers/${sandboxGroupResourceType}/${names.sandboxGroup}`;

/**
 * Asks for the organization's sandbox group in its resource group, then for the orchestrator's runner role on that
 * group, retrying a temporary refusal for a little over a minute, then for the group's connection to the organization's
 * own subnet. Asking again changes nothing: the group's and the connection's names are made from the organization's id
 * alone, and the assignment's from the group, the identity and the role.
 * @param door the door every call to Azure goes through
 * @param ask the organization, its place, the limits and the orchestrator
 * @param waits the waits before each new try at the assignment
 * @returns Azure's answer for the group, or the door's refusal or failure, `RetryGaveUp` or `OrganizationIdInvalid`
 */
export const requestSandboxGroup = Effect.fn("AzureSandboxGroup.request")(function* (
    door: AzureDoor,
    ask: SandboxGroupAsk,
    waits: readonly Duration.Input[] = orchestratorWaits,
) {
    const names = yield* namesOf(ask.organizationId);
    const id = sandboxGroupIdOf(ask.subscriptionId, names);
    const group = yield* door.createSandboxGroup({
        id,
        location: ask.region,
        tags: ask.tags,
        belongsTo: { kind: "organization", id: ask.organizationId },
        identity: ask.identity,
        limits: ask.limits,
        otherCoreCaps: ask.otherCoreCaps,
        regionCoreQuota: ask.regionCoreQuota,
        wait: sandboxGroupWait,
    });
    yield* retry(
        door.grantRole({
            roleDefinitionId: `/subscriptions/${ask.subscriptionId}/providers/Microsoft.Authorization/roleDefinitions/${serviceRoles.sandboxes.id}`,
            scope: id,
            principal: ask.orchestrator,
        }),
        { waits, worthRetrying: passesByItself },
    );
    yield* door.createNetworkConnection({
        id: networkConnectionIdOf(id, names),
        location: ask.region,
        subnetId: organizationSubnetIdOf(ask.subscriptionId, names.resourceGroup, names),
        tags: ask.tags,
        belongsTo: { kind: "organization", id: ask.organizationId },
    });
    return group;
});
