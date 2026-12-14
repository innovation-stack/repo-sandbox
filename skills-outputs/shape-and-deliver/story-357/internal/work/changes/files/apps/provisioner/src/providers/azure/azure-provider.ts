import { guardRails, type GuardRailRefused } from "@repo-sandbox/azure/guard-rails";
import { fileStoreIdOf, organizationFileStore } from "@repo-sandbox/azure/organization-file-store";
import { networkConnectionIdOf, organizationNetwork } from "@repo-sandbox/azure/organization-network";
import type { Principal } from "@repo-sandbox/azure/principal";
import { organizationRegistry } from "@repo-sandbox/azure/organization-registry";
import { namesOf, type OrganizationIdInvalid } from "@repo-sandbox/azure/resource-names";
import {
    sandboxGroupIdentity,
    sandboxGroupResourceType,
    type SandboxGroupLimits,
} from "@repo-sandbox/azure/sandbox-service";
import { labelsOf, productTagsOf } from "@repo-sandbox/azure/tag-rules";
import type { ApplicationEnvironment } from "@repo-sandbox/domain/application-setting/model";
import {
    ProvisioningFailed,
    type OrganizationConfigurationMissing,
    type OrganizationConfigurationUnreadable,
} from "@repo-sandbox/domain/organization/errors";
import {
    CloudResource,
    type FailureReason,
    type Organization,
    type OrganizationConfiguration,
} from "@repo-sandbox/domain/organization/model";
import {
    OrganizationRepository,
    type NewCloudResource,
    type OrganizationConfigurations,
    type OrganizationProvisioner,
    type RemovalState,
} from "@repo-sandbox/domain/organization/ports";
import type { StorageUnavailable } from "@repo-sandbox/domain/storage/errors";
import type { RetryGaveUp } from "@repo-sandbox/retry/retry-policy";
import { Duration, Effect, Schema } from "effect";
import {
    AzureCallFailed,
    type AzureDoor,
    type DiskImageTimedOut,
    type FileStoreNotReady,
    type SandboxGroupTimedOut,
} from "./door";
import { prepareOrganizationFileStore } from "./organization-file-store";
import { OrganizationNetworkFailed, prepareOrganizationNetwork } from "./organization-network";
import { copyRelease, createDiskImage, prepareRegistry, type RegistryAsk } from "./organization-registry";
import { reasonOf } from "./service-roles-check";
import { sandboxGroupIdOf, requestSandboxGroup } from "./sandbox-group";
import { prepareAuditWorkspace, prepareVault, workspaceApiVersion, type SecretStoreRequest } from "./secret-store";

// The Azure provider: everything one organization needs in Azure, made in one resource group of its own, one kind of
// resource at a time so each can be kept as it is made, and removed by removing that group. It joins the steps of
// `secret-store.ts`, `organization-network.ts`, `sandbox-group.ts`, `organization-registry.ts` and
// `organization-file-store.ts`; every call goes through the door.

/** The organization's placement names a region in which Azure does not offer every kind of resource an organization owns. */
class RegionNotServed extends Schema.TaggedError<RegionNotServed>()("RegionNotServed", {}) {}

/** What the provider is told when the provisioner starts; none of it is an organization's own. */
export type AzureProviderSettings = {
    readonly subscriptionId: string;
    /** The directory the secret store's roles are checked in. */
    readonly tenantId: string;
    readonly environment: typeof ApplicationEnvironment.Type;
    /** Where the broker calls from; the secret stores answer no other address. */
    readonly brokerAddresses: readonly string[];
    /** Receives the keys role on each secret store. */
    readonly broker: Principal;
    /** Receives the sandboxes role on each sandbox group. */
    readonly orchestrator: Principal;
    /**
     * The region's sandbox core quota: the cores of every group's cap together stay within it, a cap being one sandbox's
     * CPU cores. It is the operator's setting, AZURE_SANDBOX_REGION_CORE_QUOTA, set from the subscription's sandbox core
     * quota for the region as Azure Quota Management shows it; Azure documents sandboxes limited to 2,000 cores and how
     * to request more (https://learn.microsoft.com/azure/container-apps/quotas#sandboxes-and-express-quotas).
     */
    readonly regionCoreQuota: number;
    /** How many leading bits of its range every organization's subnet fixes; the default when none is given. */
    readonly subnetPrefixLength?: number;
};

/** What an organization's preparation made: the secret store as it is kept, and the sandbox group as it is reached. No secret is among it. */
type PreparedOrganization = {
    readonly secretStore: NewCloudResource;
    readonly sandboxGroup: { readonly name: string; readonly id: string; readonly region: string };
};

type Failure =
    | AzureCallFailed
    | DiskImageTimedOut
    | FileStoreNotReady
    | GuardRailRefused
    | OrganizationConfigurationMissing
    | OrganizationConfigurationUnreadable
    | OrganizationIdInvalid
    | OrganizationNetworkFailed
    | RegionNotServed
    | RetryGaveUp
    | SandboxGroupTimedOut
    | StorageUnavailable;

/**
 * The reason Azure's answer comes to. A request Azure refuses as wrong (a region or size it does not offer, a name taken,
 * a thing missing) is `misconfigured`, which no wait mends; only no answer, a timeout, a throttle or a server failure is
 * `unreachable`, which the flow retries.
 */
const reasonOfCall = (failure: AzureCallFailed): typeof FailureReason.Type =>
    [400, 404, 409, 422].includes(failure.status ?? 0) ? "misconfigured" : reasonOf(failure);

/** The one reason from the closed set that a step's failure comes to; the failure's own detail never leaves. */
const reasonOfFailure = (failure: Failure): typeof FailureReason.Type => {
    switch (failure._tag) {
        case "AzureCallFailed":
            return reasonOfCall(failure);
        case "GuardRailRefused":
            return failure.rule === "core-quota-exceeded" ? "quota exceeded" : "misconfigured";
        case "OrganizationConfigurationMissing":
            return "configuration missing";
        case "OrganizationConfigurationUnreadable":
            return "configuration unreadable";
        case "OrganizationIdInvalid":
        case "RegionNotServed":
            return "misconfigured";
        case "OrganizationNetworkFailed":
            return failure.reason;
        case "RetryGaveUp":
            return failure.last instanceof AzureCallFailed ? reasonOfCall(failure.last) : "unknown";
        case "DiskImageTimedOut":
        case "FileStoreNotReady":
        case "SandboxGroupTimedOut":
            return failure.reason;
        case "StorageUnavailable":
            return "unreachable";
    }
};

/** The reason of a failure that is Azure's own call failing, or a retry that gave up on one; undefined for any other. */
const azureReasonOf = (failure: AzureCallFailed | RetryGaveUp) => {
    const call = failure instanceof AzureCallFailed ? failure : failure.last;
    return call instanceof AzureCallFailed ? reasonOfCall(call) : undefined;
};

/**
 * The failure of the network's step as the network's own: it is logged by the network's name and holds the reason of the
 * closed set Azure's answer comes to, so a person sees the nearest reason while the log names the network. A retry that
 * gave up on anything but Azure's answer stays as it is.
 */
const networkNotMade = (failure: AzureCallFailed | RetryGaveUp) => {
    const reason = azureReasonOf(failure);
    return Effect.logWarning("Organization network not made").pipe(
        Effect.annotateLogs({ "failure.name": "OrganizationNetworkFailed", "failure.reason": reason ?? "unknown" }),
        Effect.andThen(Effect.fail(reason === undefined ? failure : new OrganizationNetworkFailed({ reason }))),
    );
};

/**
 * The organization's labels, by the one rule: the product's own tags and its organization's id, which its resource group
 * and everything in it carry, and what a guard rail checks a request against.
 */
const tagsOf = (settings: AzureProviderSettings, organizationId: Organization["id"]) =>
    labelsOf({ organization: organizationId }, productTagsOf(settings.environment, "repo-sandbox-provisioner"));

type Kind = CloudResource["kind"];

/**
 * Each kind of resource an organization owns, as Azure names it. Which regions serve each is Azure's own list, asked
 * before anything is made, so no region is written here and a region Azure starts to offer needs no change.
 */
const resourceTypeOf: Readonly<Record<Kind, string>> = {
    "resource group": "Microsoft.Resources/resourceGroups",
    "audit workspace": "Microsoft.OperationalInsights/workspaces",
    "secret store": "Microsoft.KeyVault/vaults",
    "organization network": organizationNetwork.resourceType,
    "sandbox group": sandboxGroupResourceType,
    "organization registry": organizationRegistry.resourceType,
    "file store": organizationFileStore.resourceType,
};

/** How long a request to remove an organization's resource group is left alone before it is made again. */
const resendAfter = Duration.minutes(5);

const limitsOf = (configuration: OrganizationConfiguration): SandboxGroupLimits => ({
    cpuCores: configuration.sandboxCpuCores,
    memoryGib: configuration.sandboxMemoryGib,
    diskGib: configuration.sandboxDiskGib,
});

/**
 * The provider that makes an organization's resources in Azure.
 * @param door the door every call to Azure goes through
 * @param configurations where an organization's limits are kept; read once for each preparation
 * @param settings what the provisioner was started with
 * @returns the provisioner the domain asks for, which prepares one kind of resource at a time and removes them all;
 * `create`, which makes every kind and gives back the sandbox group too; and `remove`
 */
export const makeAzureProvider = (
    door: AzureDoor,
    configurations: OrganizationConfigurations["Service"],
    settings: AzureProviderSettings,
    /** What must hold before a removal is requested of Azure, not before each time it is asked how far one is. */
    beforeRequesting: Effect.Effect<void, ProvisioningFailed> = Effect.void,
) => {
    // When each organization's removal was last requested of Azure, kept only while the process runs: a restart asks once
    // more, which Azure answers as it answers any repeat.
    const requestedAt = new Map<Organization["id"], number>();
    /**
     * What every step of one organization's preparation is made from. Everything that can be refused is refused here,
     * before anything is made in Azure, so a refusal leaves nothing behind; every step asks again, as a restart starts at a
     * step of its own. The region is refused when Azure, asked afresh each time, does not offer every kind in it.
     */
    const ground = Effect.fnUntraced(function* (organization: Pick<Organization, "id" | "placement">) {
        const names = yield* namesOf(organization.id);
        const region = organization.placement.region;
        const offered = yield* Effect.forEach(
            CloudResource.fields.kind.literals,
            (kind) => door.offers({ resourceType: resourceTypeOf[kind], region }),
            { concurrency: "unbounded" },
        );
        if (offered.includes(false)) {
            return yield* new RegionNotServed();
        }
        const configuration = yield* configurations.current.pipe(
            Effect.provideService(OrganizationRepository, { id: organization.id }),
        );
        const limits = limitsOf(configuration);
        const belongsTo = { kind: "organization", id: organization.id } as const;
        const tags = tagsOf(settings, organization.id);
        // Only the other customers' caps are unknown here: no port lists them, so each group is held to the quota alone.
        yield* guardRails.checkSandboxGroup({
            kind: "sandbox group",
            tags,
            belongsTo,
            limits,
            otherCoreCaps: 0,
            regionCoreQuota: settings.regionCoreQuota,
        });
        const secretStore = {
            organizationId: organization.id,
            subscriptionId: settings.subscriptionId,
            tenantId: settings.tenantId,
            location: region,
            tags,
            brokerAddresses: settings.brokerAddresses,
            broker: settings.broker,
            recovering: false,
        } satisfies SecretStoreRequest;
        return { names, region, limits, belongsTo, tags, secretStore };
    });

    /**
     * Makes one kind of the organization's resources and gives back where it can be reached: the resource group's id,
     * the audit workspace's id, the vault's address, the network's subnet id, the sandbox group's id. Each step changes
     * nothing already made.
     */
    const prepareKind = Effect.fn("AzureProvider.prepareKind")(function* (
        organization: Pick<Organization, "id" | "placement">,
        kind: Kind,
    ) {
        yield* Effect.annotateCurrentSpan({ "repo-sandbox.organization.id": organization.id });
        const { names, region, limits, belongsTo, tags, secretStore } = yield* ground(organization);
        switch (kind) {
            case "resource group": {
                yield* door.createResourceGroup({ name: names.resourceGroup, location: region, tags, belongsTo });
                return {
                    kind,
                    address: `/subscriptions/${settings.subscriptionId}/resourceGroups/${names.resourceGroup}`,
                } satisfies NewCloudResource;
            }
            case "audit workspace": {
                const { workspaceId } = yield* prepareAuditWorkspace(door, secretStore);
                return { kind, address: workspaceId } satisfies NewCloudResource;
            }
            case "secret store": {
                const { address } = yield* prepareVault(door, secretStore);
                return { kind, address } satisfies NewCloudResource;
            }
            case "organization network": {
                const { subnetId } = yield* prepareOrganizationNetwork(door, {
                    organizationId: organization.id,
                    subscriptionId: settings.subscriptionId,
                    region,
                    tags,
                    subnetPrefixLength: settings.subnetPrefixLength,
                }).pipe(
                    // Azure's refusal or failure is the network's own: it is named in the log, and the organization fails
                    // with the nearest reason of the closed set.
                    Effect.catchTags({
                        AzureCallFailed: (failure) => networkNotMade(failure),
                    }),
                );
                return { kind, address: subnetId } satisfies NewCloudResource;
            }
            case "sandbox group": {
                yield* requestSandboxGroup(door, {
                    organizationId: organization.id,
                    subscriptionId: settings.subscriptionId,
                    region,
                    tags,
                    limits,
                    otherCoreCaps: 0,
                    regionCoreQuota: settings.regionCoreQuota,
                    orchestrator: settings.orchestrator,
                    identity: sandboxGroupIdentity,
                });
                return { kind, address: sandboxGroupIdOf(settings.subscriptionId, names) } satisfies NewCloudResource;
            }
            case "organization registry": {
                const { registryId } = yield* prepareRegistry(door, askOf(organization.id, tags), region);
                return { kind, address: registryId } satisfies NewCloudResource;
            }
            case "file store": {
                const { accountId } = yield* prepareOrganizationFileStore(door, {
                    organizationId: organization.id,
                    subscriptionId: settings.subscriptionId,
                    region,
                    tags,
                    limits,
                    otherCoreCaps: 0,
                    regionCoreQuota: settings.regionCoreQuota,
                });
                return { kind, address: accountId } satisfies NewCloudResource;
            }
        }
    });

    const askOf = (organizationId: Organization["id"], tags: Readonly<Record<string, string>>): RegistryAsk => ({
        organizationId,
        subscriptionId: settings.subscriptionId,
        tags,
    });

    const prepareStep = (organization: Pick<Organization, "id" | "placement">, kind: Kind) =>
        prepareKind(organization, kind).pipe(
            Effect.mapError((failure) => new ProvisioningFailed({ reason: reasonOfFailure(failure) })),
        );

    /** Makes every kind in order, as a preparation that keeps nothing in between does, and gives back what was made. */
    const create = Effect.fn("AzureProvider.create")(function* (organization: Pick<Organization, "id" | "placement">) {
        const names = yield* namesOf(organization.id);
        const made: NewCloudResource[] = [];
        for (const kind of CloudResource.fields.kind.literals) {
            made.push(yield* prepareKind(organization, kind));
        }
        const secretStore = made.find((resource) => resource.kind === "secret store");
        const sandboxGroup = made.find((resource) => resource.kind === "sandbox group");
        // Every kind was made above, so both are found; a kind added to the set without a step is a defect.
        if (secretStore === undefined || sandboxGroup === undefined) {
            return yield* Effect.die("a kind of cloud resource has no step");
        }
        return {
            secretStore,
            sandboxGroup: {
                name: names.sandboxGroup,
                id: sandboxGroup.address,
                region: organization.placement.region,
            },
        } satisfies PreparedOrganization;
    });

    const prepare = (organization: Pick<Organization, "id" | "placement">) =>
        create(organization).pipe(
            Effect.mapError((failure) => new ProvisioningFailed({ reason: reasonOfFailure(failure) })),
        );

    /**
     * Asks Azure to remove everything of the organization and says how far it is, without waiting. The group is read
     * first: gone is gone, and one Azure is already removing is left to finish. Only a group Azure is not removing gets the
     * request: its audit workspace for good first, since a removed resource group only soft-deletes it for 14 days, its
     * sandbox group's volume of the file store, the file store's account (it lies in the file stores' resource group, and
     * its files go with it) and its connection to the subnet, then its resource group, which holds its secret store, its
     * network and its sandbox group. The secret store
     * stays soft-deleted for its 7
     * days and is then gone; nothing else remains. A request is not made again within `resendAfter`, as the request of a
     * removal Azure refused would otherwise be made at every pass.
     */
    const remove = Effect.fn("AzureProvider.remove")(function* (organizationId: Organization["id"]) {
        yield* Effect.annotateCurrentSpan({ "repo-sandbox.organization.id": organizationId });
        const names = yield* namesOf(organizationId);
        const tags = tagsOf(settings, organizationId);
        const belongsTo = { kind: "organization", id: organizationId } as const;
        const group = { name: names.resourceGroup, tags, belongsTo };
        const state = yield* door.resourceGroupState(group);
        if (state === "absent") {
            requestedAt.delete(organizationId);
            return "gone" satisfies RemovalState;
        }
        const now = yield* Effect.clockWith((clock) => clock.currentTimeMillis);
        const before = requestedAt.get(organizationId);
        if (state === "present" && (before === undefined || now - before >= Duration.toMillis(resendAfter))) {
            yield* beforeRequesting;
            yield* door.deleteAuditWorkspace({
                id: `/subscriptions/${settings.subscriptionId}/resourceGroups/${names.resourceGroup}/providers/Microsoft.OperationalInsights/workspaces/${names.auditWorkspace}`,
                apiVersion: workspaceApiVersion,
                tags,
                belongsTo,
            });
            // The sandbox group's volume goes first, as the connection and the volume are what a sandbox in use holds; one
            // Azure will not delete is named in the log and left like a connection, since the group's removal follows.
            yield* door
                .removeFileStoreVolume({ groupId: sandboxGroupIdOf(settings.subscriptionId, names), tags, belongsTo })
                .pipe(
                    Effect.catchTag("AzureCallFailed", (failure) =>
                        Effect.logWarning("File store volume not removed").pipe(
                            Effect.annotateLogs({
                                "failure.name": "FileStoreVolumeNotRemoved",
                                "failure.reason": azureReasonOf(failure) ?? "unknown",
                            }),
                        ),
                    ),
                );
            // The file store's account lies in the file stores' resource group, which an organization's removal does not
            // reach, so it is removed here; a failure ends the pass, and the organization is not gone while its account remains.
            yield* door.removeFileStoreAccount({
                id: fileStoreIdOf(settings.subscriptionId, names),
                tags,
                belongsTo,
            });
            // The sandbox group's connection to the subnet goes before the group is removed, so Azure is not asked to
            // remove a subnet a service is still bound to. A connection Azure will not delete (one a sandbox is using
            // answers a conflict) is named in the log and left: the resource group's removal follows regardless.
            yield* door
                .deleteNetworkConnection({
                    id: networkConnectionIdOf(sandboxGroupIdOf(settings.subscriptionId, names), names),
                    tags,
                    belongsTo,
                })
                .pipe(
                    Effect.catchTag("AzureCallFailed", (failure) =>
                        Effect.logWarning("Network connection not removed").pipe(
                            Effect.annotateLogs({
                                "failure.name": "NetworkConnectionNotRemoved",
                                "failure.reason": azureReasonOf(failure) ?? "unknown",
                            }),
                        ),
                    ),
                );
            yield* door.requestResourceGroupDeletion(group);
            requestedAt.set(organizationId, now);
        }
        return "still deleting" satisfies RemovalState;
    });

    const removeAll = (organizationId: Organization["id"]) =>
        remove(organizationId).pipe(
            Effect.mapError((failure) =>
                failure._tag === "ProvisioningFailed"
                    ? failure
                    : new ProvisioningFailed({ reason: reasonOfFailure(failure) }),
            ),
        );

    const failedAs = Effect.mapError(
        (failure: Failure) => new ProvisioningFailed({ reason: reasonOfFailure(failure) }),
    );

    const provisioner: OrganizationProvisioner["Service"] = {
        prepare: prepareStep,
        copyRelease: (organization, release) =>
            copyRelease(door, askOf(organization.id, tagsOf(settings, organization.id)), release).pipe(failedAs),
        createDiskImage: (organization, release) =>
            createDiskImage(door, askOf(organization.id, tagsOf(settings, organization.id)), release).pipe(failedAs),
        remove: (organization) => removeAll(organization.id),
    };

    return {
        provisioner,
        /** Prepares the organization and gives back everything made, the sandbox group too; it fails with a reason from the closed set. */
        create: prepare,
        /** Asks Azure to remove the organization's resource group and says how far it is; it fails with a reason from the closed set. */
        remove: removeAll,
    };
};
