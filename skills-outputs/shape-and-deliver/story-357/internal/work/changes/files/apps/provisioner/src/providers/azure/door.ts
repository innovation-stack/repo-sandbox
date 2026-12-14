import type { AuthorizationManagementClient } from "@azure/arm-authorization";
import type { ResourceManagementClient } from "@azure/arm-resources";
import {
    GuardRailRefused,
    guardRails,
    type GrantRequest,
    type ResourceRequest,
    type SandboxGroupRequest,
} from "@repo-sandbox/azure/guard-rails";
import {
    blobServiceIdOf,
    blobServiceProperties,
    containerProperties,
    fileStoreProperties,
    organizationFileStore,
    volumeBody,
    volumeIsReady,
} from "@repo-sandbox/azure/organization-file-store";
import { organizationNetwork, sandboxNetworkConnection } from "@repo-sandbox/azure/organization-network";
import { organizationRegistry, pullActionsOf } from "@repo-sandbox/azure/organization-registry";
import type { Principal } from "@repo-sandbox/azure/principal";
import { assignmentNameOf, storageBlobDataContributor } from "@repo-sandbox/azure/role-ids";
import { namesOf } from "@repo-sandbox/azure/resource-names";
import {
    DiskImageAnswer,
    DiskImageList,
    GroupIdentityAnswer,
    diskImageBody,
    isSandboxDataPlaneAddress,
    sandboxDataPlaneVersion,
    sandboxDiskImageVersion,
    sandboxGroupDataPathOf,
    sandboxGroupIdentity,
    sandboxGroupProperties,
    sandboxServiceVersion,
} from "@repo-sandbox/azure/sandbox-service";
import type { Owner } from "@repo-sandbox/azure/tag-rules";
import { Duration, Effect, Option, Redacted, Schema } from "effect";

// The one door the Azure provider's steps make every call to Azure through. Each request passes the guard rails first,
// so a refused one never reaches Azure, and no other file in this layer imports Azure's management libraries.

/** Azure answered a call with a failure. It holds Azure's status and code and never its message, which may quote what a customer put in. */
export class AzureCallFailed extends Schema.TaggedError<AzureCallFailed>()("AzureCallFailed", {
    status: Schema.UndefinedOr(Schema.Finite),
    code: Schema.UndefinedOr(Schema.String),
}) {}

/** The sandbox group was not made within the time given. It holds the reason the provisioner reports and nothing else. */
export class SandboxGroupTimedOut extends Schema.TaggedError<SandboxGroupTimedOut>()("SandboxGroupTimedOut", {
    reason: Schema.Literal("timeout"),
}) {}

/** The disk image was not ready within the time given. It holds the reason the provisioner reports and nothing else. */
export class DiskImageTimedOut extends Schema.TaggedError<DiskImageTimedOut>()("DiskImageTimedOut", {
    reason: Schema.Literal("timeout"),
}) {}

/** The file store's volume did not read back as ready within the time given. It holds the reason the provisioner reports and nothing else. */
export class FileStoreNotReady extends Schema.TaggedError<FileStoreNotReady>()("FileStoreNotReady", {
    reason: Schema.Literal("timeout"),
}) {}

/** What a registry answers when a pull token's password is made: the token's name and the password it is pulled with. */
const CredentialsAnswer = Schema.Struct({
    username: Schema.String,
    passwords: Schema.Array(Schema.Struct({ value: Schema.String })),
});

/** What a sandbox group reports of itself that the door reads: where its data plane is. */
const GroupAnswer = Schema.Struct({ managementEndpoint: Schema.String });

/** The few calls the door makes of Azure's management clients; the libraries' own clients satisfy them, and a test stubs them. */
export type AzureClients = {
    /** Azure's own list of where each kind of resource is offered, read at the tenant, so the provisioner's role needs no action for it. */
    readonly providers: Pick<ResourceManagementClient["providers"], "getAtTenantScope">;
    readonly resourceGroups: Pick<ResourceManagementClient["resourceGroups"], "createOrUpdate" | "delete" | "get">;
    readonly resources: Pick<ResourceManagementClient["resources"], "createOrUpdateById" | "deleteById" | "getById">;
    /**
     * Azure's management service for the one kind of call the libraries have no client for: a POST to an action of a
     * resource, which it waits to its end. It rejects with Azure's status and code when Azure refuses, and its answer's body when it ends.
     */
    readonly management: {
        readonly post: (id: string, apiVersion: string, body: unknown) => Promise<unknown>;
    };
    /**
     * A call to a sandbox group's data plane, signed with the sandbox service's token; the address is the group's own host
     * and nothing else. It rejects with the service's status and code when it refuses, and its answer's body otherwise.
     */
    readonly dataPlane: (request: {
        readonly method: "GET" | "POST" | "PUT" | "DELETE";
        readonly url: string;
        readonly body?: unknown;
    }) => Promise<unknown>;
    readonly roleAssignments: Pick<AuthorizationManagementClient["roleAssignments"], "create" | "get">;
    readonly roleDefinitions: Pick<AuthorizationManagementClient["roleDefinitions"], "get">;
    /** Deletes an audit workspace for good, which the resource group's own removal does not: it only soft-deletes it for 14 days. */
    readonly workspaces: { readonly forceDeleteById: (id: string, apiVersion: string) => Promise<void> };
};

type Located = ResourceRequest & { readonly location: string };

/** A request to a call that makes or reaches one kind only, which the door names itself. */
type OfItsKind<T extends ResourceRequest> = Omit<T, "kind">;

const failureOf = (error: unknown) =>
    new AzureCallFailed({
        status:
            typeof error === "object" && error !== null && "statusCode" in error && typeof error.statusCode === "number"
                ? error.statusCode
                : undefined,
        code:
            typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
                ? error.code
                : undefined,
    });

const call = <A>(run: () => Promise<A>) => Effect.tryPromise({ try: run, catch: failureOf });

const unexpectedAnswer = () => new AzureCallFailed({ status: undefined, code: "UnexpectedAnswer" });

/** How long the door waits between two looks at a disk image that is not ready. */
const diskImagePoll = Duration.seconds(5);

/**
 * Whether the resource lies in the organization's own resource group, so a request for a registry or a sandbox group
 * can never reach the application's registry or another organization's resource, whatever the provisioner's role allows.
 */
const inOwnGroup = (id: string, belongsTo: Owner) =>
    belongsTo.kind === "organization" && id.toLowerCase().includes(`/resourcegroups/rg-repo-sandbox-${belongsTo.id}/`)
        ? Effect.void
        : Effect.fail(new GuardRailRefused({ rule: "scope-too-wide", detail: "not the organization's own resource" }));

/** The organization's names, for a request that belongs to one. */
const ownNames = (belongsTo: Owner) =>
    belongsTo.kind === "organization"
        ? namesOf(belongsTo.id).pipe(
              Effect.mapError(() => new GuardRailRefused({ rule: "scope-too-wide", detail: "not an organization" })),
          )
        : Effect.fail(new GuardRailRefused({ rule: "scope-too-wide", detail: "not an organization" }));

/**
 * Whether the resource is the organization's own file store account, or lies under it, in the file stores' resource group:
 * the account is the one its names make from the organization's id, so a request can never reach another organization's
 * account or any other resource of that group.
 */
const inOwnFileStore = (id: string, belongsTo: Owner) =>
    Effect.gen(function* () {
        const names = yield* ownNames(belongsTo);
        const subscription = /^\/subscriptions\/[^/]+/i.exec(id)?.[0];
        const account = `/resourcegroups/${organizationFileStore.resourceGroup}/providers/${organizationFileStore.resourceType}/${names.fileStore}`;
        const held = id.toLowerCase();
        // The account is read from the id's own subscription prefix, so it cannot be found elsewhere in the id.
        const rest =
            subscription !== undefined && held.startsWith(`${subscription.toLowerCase()}${account.toLowerCase()}`)
                ? held.slice(subscription.length + account.length)
                : undefined;
        if (rest !== "" && rest?.startsWith("/") !== true) {
            return yield* new GuardRailRefused({
                rule: "scope-too-wide",
                detail: "not the organization's own file store",
            });
        }
    });

/** A request to a registry or a sandbox group of an organization. */
type OnOwnResource = OfItsKind<ResourceRequest>;

/**
 * A region as a placement names it: Azure lists a region by its display name ("Central India") and is placed by its
 * name ("centralindia"), which is the display name in lower case without its spaces.
 */
const regionNameOf = (region: string) => region.toLowerCase().replaceAll(" ", "");

/**
 * The door to Azure's management service.
 * @param clients Azure's clients, signed in as the provisioner
 * @returns the calls a step may make; each fails with `GuardRailRefused` before it reaches Azure, or `AzureCallFailed`
 */
export const makeAzureDoor = (clients: AzureClients) => {
    /** Where the group's disk images are, on the group's data plane: the address the group reports, only when it is the service's own host. */
    const dataPlaneOf = Effect.fnUntraced(function* (groupId: string) {
        const path = sandboxGroupDataPathOf(groupId);
        if (path === undefined) {
            return yield* new GuardRailRefused({ rule: "scope-too-wide", detail: "not a sandbox group" });
        }
        const group = yield* call(() => clients.resources.getById(groupId, sandboxServiceVersion));
        const found = Schema.decodeUnknownOption(GroupAnswer)(group.properties);
        if (Option.isNone(found) || !isSandboxDataPlaneAddress(found.value.managementEndpoint)) {
            return yield* new AzureCallFailed({ status: undefined, code: "DataPlaneAddressUnknown" });
        }
        return `${found.value.managementEndpoint}${path}`;
    });
    /** Looks at the disk image until it is ready; one that failed ends the wait as a refusal of the request. */
    const untilReady = (base: string, id: string): Effect.Effect<string, AzureCallFailed> =>
        Effect.gen(function* () {
            const answer = yield* call(() =>
                clients.dataPlane({
                    method: "GET",
                    url: `${base}/diskimages/${id}?api-version=${sandboxDiskImageVersion}`,
                }),
            );
            const image = yield* Schema.decodeUnknownEffect(DiskImageAnswer)(answer).pipe(
                Effect.mapError(unexpectedAnswer),
            );
            if (image.status?.state === "Ready") {
                return image.id;
            }
            if (image.status?.state === "Failed") {
                return yield* new AzureCallFailed({ status: 422, code: "DiskImageFailed" });
            }
            yield* Effect.sleep(diskImagePoll);
            return yield* untilReady(base, id);
        });
    const withinWait = (wait: Duration.Input) =>
        Effect.timeoutOrElse({
            duration: wait,
            orElse: () => Effect.fail(new DiskImageTimedOut({ reason: "timeout" })),
        });
    return {
        /**
         * Whether Azure offers the kind of resource in the region, as Azure itself lists it: a kind Azure does not list is
         * offered nowhere. It reads and makes nothing, so no guard rail applies.
         * @param request the kind as Azure names it, its namespace then its type ("Microsoft.KeyVault/vaults"), and the region
         * @returns true when the region is among those Azure lists for the kind, or `AzureCallFailed`
         */
        offers: Effect.fn("AzureDoor.offers")(function* (request: {
            readonly resourceType: string;
            readonly region: string;
        }) {
            const [namespace = "", ...type] = request.resourceType.split("/");
            const provider = yield* call(() => clients.providers.getAtTenantScope(namespace));
            const listed = provider.resourceTypes?.find(
                (resourceType) => resourceType.resourceType?.toLowerCase() === type.join("/").toLowerCase(),
            );
            return (listed?.locations ?? []).some(
                (location) => regionNameOf(location) === regionNameOf(request.region),
            );
        }),
        /** Creates the resource group, or finds it as it is made. */
        createResourceGroup: Effect.fn("AzureDoor.createResourceGroup")(function* (
            request: OfItsKind<Located> & { readonly name: string },
        ) {
            yield* guardRails.checkResource({ ...request, kind: "resource group" });
            return yield* call(() =>
                clients.resourceGroups.createOrUpdate(request.name, {
                    location: request.location,
                    ...(request.tags === undefined ? {} : { tags: { ...request.tags } }),
                }),
            );
        }),
        /** Creates the resource at its id, at the API version given, and waits until Azure has made it. */
        createResource: Effect.fn("AzureDoor.createResource")(function* (
            request: Located & {
                readonly id: string;
                readonly apiVersion: string;
                readonly properties: Readonly<Record<string, unknown>>;
                /** The tier, for the kinds of resource Azure prices by one. */
                readonly sku?: { readonly name: string };
            },
        ) {
            yield* guardRails.checkResource(request);
            return yield* call(() =>
                clients.resources
                    .createOrUpdateById(request.id, request.apiVersion, {
                        location: request.location,
                        properties: { ...request.properties },
                        ...(request.sku === undefined ? {} : { sku: { ...request.sku } }),
                        ...(request.tags === undefined ? {} : { tags: { ...request.tags } }),
                    })
                    .pollUntilDone(),
            );
        }),
        /**
         * Creates the sandbox group at its id, at the sandbox service's version, and waits until Azure has made it, which
         * takes about 40 seconds; it gives up after `wait`. Asking again for a group that exists changes nothing.
         * @returns Azure's answer, or `GuardRailRefused` (before any call), `AzureCallFailed` or `SandboxGroupTimedOut`
         */
        createSandboxGroup: Effect.fn("AzureDoor.createSandboxGroup")(function* (
            request: OfItsKind<Located & SandboxGroupRequest> & {
                readonly id: string;
                /** How long to wait for Azure to make the group. */
                readonly wait: Duration.Input;
            },
        ) {
            const group = { ...request, kind: "sandbox group" as const };
            const limits = yield* guardRails.checkSandboxGroup(group);
            yield* guardRails.checkResource(group);
            return yield* call(() =>
                clients.resources
                    .createOrUpdateById(request.id, sandboxServiceVersion, {
                        location: request.location,
                        properties: sandboxGroupProperties(limits),
                        ...(request.identity === undefined || request.identity === null
                            ? {}
                            : { identity: sandboxGroupIdentity }),
                        ...(request.tags === undefined ? {} : { tags: { ...request.tags } }),
                    })
                    .pollUntilDone(),
            ).pipe(
                Effect.timeoutOrElse({
                    duration: request.wait,
                    orElse: () => Effect.fail(new SandboxGroupTimedOut({ reason: "timeout" })),
                }),
            );
        }),
        /**
         * Creates the organization's virtual network with its one subnet in a single request, and waits until Azure has made
         * both, so a network is never left without its subnet. Asking again with the same properties changes nothing. The
         * network must lie in the organization's own resource group.
         * @returns Azure's answer, or `GuardRailRefused` (before any call) or `AzureCallFailed`
         */
        createOrganizationNetwork: Effect.fn("AzureDoor.createOrganizationNetwork")(function* (
            request: OfItsKind<Located> & {
                readonly id: string;
                readonly properties: Readonly<Record<string, unknown>>;
            },
        ) {
            yield* inOwnGroup(request.id, request.belongsTo);
            yield* guardRails.checkResource({ ...request, kind: "organization network" });
            return yield* call(() =>
                clients.resources
                    .createOrUpdateById(request.id, organizationNetwork.apiVersion, {
                        location: request.location,
                        properties: { ...request.properties },
                        ...(request.tags === undefined ? {} : { tags: { ...request.tags } }),
                    })
                    .pollUntilDone(),
            );
        }),
        /**
         * Binds the organization's sandbox group to the organization's own subnet, at the sandbox service's version, and
         * waits until Azure has made the connection. The subnet must be the organization's own, which the guard rails check
         * before any call, so no service of an organization is bound to another's subnet. Asking again changes nothing.
         * @returns Azure's answer, or `GuardRailRefused` (before any call) or `AzureCallFailed`
         */
        createNetworkConnection: Effect.fn("AzureDoor.createNetworkConnection")(function* (
            request: OnOwnResource & { readonly id: string; readonly location: string; readonly subnetId: string },
        ) {
            yield* inOwnGroup(request.id, request.belongsTo);
            yield* guardRails.checkNetworkBinding({
                subnetId: request.subnetId,
                organizationId: request.belongsTo.kind === "organization" ? request.belongsTo.id : "",
            });
            yield* guardRails.checkResource({ ...request, kind: "network connection" });
            // A connection is a child of the sandbox group and carries no tags of its own.
            return yield* call(() =>
                clients.resources
                    .createOrUpdateById(request.id, sandboxServiceVersion, {
                        location: request.location,
                        properties: sandboxNetworkConnection.propertiesOf(request.subnetId),
                    })
                    .pollUntilDone(),
            );
        }),
        /** Removes a connection of the organization's sandbox group, so the subnet is free to go with the resource group; one that is not there is as good as removed. */
        deleteNetworkConnection: Effect.fn("AzureDoor.deleteNetworkConnection")(function* (
            request: OnOwnResource & { readonly id: string },
        ) {
            yield* inOwnGroup(request.id, request.belongsTo);
            yield* guardRails.checkResource({ ...request, kind: "network connection" });
            yield* call(() => clients.resources.deleteById(request.id, sandboxServiceVersion).pollUntilDone()).pipe(
                Effect.catchIf(
                    (failure) => failure.status === 404,
                    () => Effect.void,
                ),
            );
        }),
        /**
         * Gives the blob data role on the organization's own file store container to the organization's own sandbox group
         * identity, and to no other. The door reads that identity itself, from the organization's own group, so a caller
         * names no principal and cannot name another organization's. The container must be the organization's own, the
         * group must be its own and the role must be the blob data role, each checked before any call to Azure, then the
         * grant passes the guard rails as any other. A group that reports no identity is Azure's failure to answer as asked.
         * @returns whether the assignment was made by this call (`created`) or already held, or `GuardRailRefused` (before any call: scope-too-wide, role-not-allowed) or `AzureCallFailed`
         */
        grantFileStoreRole: Effect.fn("AzureDoor.grantFileStoreRole")(function* (
            request: OnOwnResource & {
                readonly groupId: string;
                readonly containerId: string;
                readonly roleDefinitionId: string;
            },
        ) {
            yield* inOwnFileStore(request.containerId, request.belongsTo);
            yield* inOwnGroup(request.groupId, request.belongsTo);
            if (request.roleDefinitionId.slice(-36).toLowerCase() !== storageBlobDataContributor.id) {
                return yield* new GuardRailRefused({
                    rule: "role-not-allowed",
                    detail: "only the blob data role on a file store container",
                });
            }
            yield* guardRails.checkResource({ ...request, kind: "sandbox group", id: request.groupId });
            const group = yield* call(() => clients.resources.getById(request.groupId, sandboxServiceVersion));
            const found = Schema.decodeUnknownOption(GroupIdentityAnswer)(group);
            if (Option.isNone(found)) {
                return yield* new AzureCallFailed({ status: undefined, code: "GroupIdentityUnknown" });
            }
            const principalId = found.value.identity.principalId;
            const grant = { roleDefinitionId: request.roleDefinitionId, scope: request.containerId };
            yield* guardRails.checkGrant(grant);
            const name = assignmentNameOf(request.containerId, principalId, storageBlobDataContributor.id);
            const held = yield* call(() => clients.roleAssignments.get(request.containerId, name)).pipe(
                Effect.as(true),
                Effect.catchIf(
                    (failure) => failure.status === 404,
                    () => Effect.succeed(false),
                ),
            );
            if (held) {
                return { created: false };
            }
            yield* call(() =>
                clients.roleAssignments.create(request.containerId, name, {
                    roleDefinitionId: request.roleDefinitionId,
                    principalId,
                    principalType: "ServicePrincipal",
                }),
            );
            return { created: true };
        }),
        /**
         * Creates the organization's file store account in the file stores' resource group, in its region, with the lock-down
         * `fileStoreProperties` sets and the one rule for the organization's own subnet, and waits until Azure has made it.
         * The subnet must be the organization's own and the properties must hold `fileStoreBreaches` none, both checked before
         * any call. Asking again with the same properties changes nothing.
         * @returns Azure's answer, or `GuardRailRefused` (before any call) or `AzureCallFailed`
         */
        createFileStoreAccount: Effect.fn("AzureDoor.createFileStoreAccount")(function* (
            request: OfItsKind<Located> & { readonly id: string; readonly subnetId: string },
        ) {
            yield* inOwnFileStore(request.id, request.belongsTo);
            yield* guardRails.checkNetworkBinding({
                subnetId: request.subnetId,
                organizationId: request.belongsTo.kind === "organization" ? request.belongsTo.id : "",
            });
            const properties = fileStoreProperties(request.subnetId);
            yield* guardRails.checkResource({ ...request, kind: "file store", properties });
            return yield* call(() =>
                clients.resources
                    .createOrUpdateById(request.id, organizationFileStore.apiVersion, {
                        location: request.location,
                        kind: organizationFileStore.kind,
                        sku: { ...organizationFileStore.sku },
                        properties,
                        ...(request.tags === undefined ? {} : { tags: { ...request.tags } }),
                    })
                    .pollUntilDone(),
            );
        }),
        /**
         * Sets versioning and the retention of deleted blobs and containers on the file store account's blob service, then
         * makes the account's one container with no public access. Asking again changes nothing. A blob service and a
         * container are children of the account and carry no tags of their own.
         * @returns `GuardRailRefused` (before any call) or `AzureCallFailed`
         */
        createFileStoreContainer: Effect.fn("AzureDoor.createFileStoreContainer")(function* (
            request: OnOwnResource & { readonly accountId: string; readonly containerId: string },
        ) {
            yield* inOwnFileStore(request.accountId, request.belongsTo);
            yield* guardRails.checkResource({ ...request, kind: "file store", id: blobServiceIdOf(request.accountId) });
            yield* call(() =>
                clients.resources
                    .createOrUpdateById(blobServiceIdOf(request.accountId), organizationFileStore.apiVersion, {
                        properties: { ...blobServiceProperties },
                    })
                    .pollUntilDone(),
            );
            yield* call(() =>
                clients.resources
                    .createOrUpdateById(request.containerId, organizationFileStore.apiVersion, {
                        properties: { ...containerProperties },
                    })
                    .pollUntilDone(),
            );
        }),
        /**
         * Makes the sandbox group's volume of the file store's container on the group's data plane, read with the group's own
         * identity. Asking again changes nothing.
         * @returns `GuardRailRefused` (before any call) or `AzureCallFailed`
         */
        createFileStoreVolume: Effect.fn("AzureDoor.createFileStoreVolume")(function* (
            request: OnOwnResource & {
                readonly groupId: string;
                readonly account: string;
                readonly container: string;
            },
        ) {
            yield* inOwnGroup(request.groupId, request.belongsTo);
            yield* guardRails.checkResource({ ...request, kind: "file store volume", id: request.groupId });
            const names = yield* ownNames(request.belongsTo);
            const base = yield* dataPlaneOf(request.groupId);
            yield* call(() =>
                clients.dataPlane({
                    method: "PUT",
                    url: `${base}/volumes/${names.fileStoreVolume}?api-version=${sandboxDataPlaneVersion}`,
                    body: volumeBody({ account: request.account, container: request.container }),
                }),
            );
        }),
        /**
         * Removes the sandbox group's volume of the file store's container; one that is not there is as good as removed.
         */
        removeFileStoreVolume: Effect.fn("AzureDoor.removeFileStoreVolume")(function* (
            request: OnOwnResource & { readonly groupId: string },
        ) {
            yield* inOwnGroup(request.groupId, request.belongsTo);
            yield* guardRails.checkResource({ ...request, kind: "file store volume", id: request.groupId });
            const names = yield* ownNames(request.belongsTo);
            const base = yield* dataPlaneOf(request.groupId);
            yield* call(() =>
                clients.dataPlane({
                    method: "DELETE",
                    url: `${base}/volumes/${names.fileStoreVolume}?api-version=${sandboxDataPlaneVersion}`,
                }),
            ).pipe(
                Effect.catchIf(
                    (failure) => failure.status === 404,
                    () => Effect.void,
                ),
            );
        }),
        /**
         * Removes the organization's file store account, and so its container, versions and the role on it; one that is not
         * there is as good as removed. It is made in the file stores' resource group, which an organization's own removal
         * does not reach, so its removal asks for it.
         * @returns `GuardRailRefused` (before any call) or `AzureCallFailed`
         */
        removeFileStoreAccount: Effect.fn("AzureDoor.removeFileStoreAccount")(function* (
            request: OnOwnResource & { readonly id: string },
        ) {
            yield* inOwnFileStore(request.id, request.belongsTo);
            yield* guardRails.checkResource({ ...request, kind: "file store" });
            yield* call(() =>
                clients.resources.deleteById(request.id, organizationFileStore.apiVersion).pollUntilDone(),
            ).pipe(
                Effect.catchIf(
                    (failure) => failure.status === 404,
                    () => Effect.void,
                ),
            );
        }),
        /**
         * Proves the file store is reachable without running a sandbox: reads the group's volume back until the service
         * reports it ready, which it does only once it has reached the container with the group's identity. A wrong role,
         * rule or network leaves it in another state, so it is given up after `wait`.
         * @returns `FileStoreNotReady` when the volume was not ready in `wait`, `GuardRailRefused` (before any call) or `AzureCallFailed`
         */
        waitForFileStoreVolume: Effect.fn("AzureDoor.waitForFileStoreVolume")(function* (
            request: OnOwnResource & {
                readonly groupId: string;
                /** How long to wait for the volume to be ready. */
                readonly wait: Duration.Input;
            },
        ) {
            yield* inOwnGroup(request.groupId, request.belongsTo);
            yield* guardRails.checkResource({ ...request, kind: "file store volume", id: request.groupId });
            const names = yield* ownNames(request.belongsTo);
            const base = yield* dataPlaneOf(request.groupId);
            const ready: Effect.Effect<void, AzureCallFailed> = Effect.gen(function* () {
                const answer = yield* call(() =>
                    clients.dataPlane({
                        method: "GET",
                        url: `${base}/volumes/${names.fileStoreVolume}?api-version=${sandboxDataPlaneVersion}`,
                    }),
                );
                if (!volumeIsReady(answer)) {
                    yield* Effect.sleep(diskImagePoll);
                    return yield* ready;
                }
            });
            yield* ready.pipe(
                Effect.timeoutOrElse({
                    duration: request.wait,
                    orElse: () => Effect.fail(new FileStoreNotReady({ reason: "timeout" })),
                }),
            );
        }),
        /**
         * Whether a resource of the organization's own resource group is there: a 404 is the answer no, and any other
         * failure is Azure's.
         */
        resourceExists: Effect.fn("AzureDoor.resourceExists")(function* (
            request: OnOwnResource & { readonly id: string; readonly apiVersion: string },
        ) {
            yield* inOwnGroup(request.id, request.belongsTo);
            return yield* call(() => clients.resources.getById(request.id, request.apiVersion)).pipe(
                Effect.as(true),
                Effect.catchIf(
                    (failure) => failure.status === 404,
                    () => Effect.succeed(false),
                ),
            );
        }),
        /**
         * Copies an image, by its digest, from one registry into the organization's registry and waits until Azure has
         * done it. The target must lie in the organization's own resource group; copying an image the registry holds changes
         * nothing, as the copy forces the same digest.
         * @returns Azure's answer, or `GuardRailRefused` (before any call) or `AzureCallFailed`
         */
        importImage: Effect.fn("AzureDoor.importImage")(function* (
            request: OnOwnResource & {
                readonly registryId: string;
                readonly source: { readonly registryId: string; readonly image: string };
                readonly repository: string;
            },
        ) {
            yield* inOwnGroup(request.registryId, request.belongsTo);
            yield* guardRails.checkResource({ ...request, kind: "organization registry", id: request.registryId });
            return yield* call(() =>
                clients.management.post(`${request.registryId}/importImage`, organizationRegistry.apiVersion, {
                    source: { resourceId: request.source.registryId, sourceImage: request.source.image },
                    untaggedTargetRepositories: [request.repository],
                    mode: "Force",
                }),
            );
        }),
        /**
         * Makes the organization's pull token: a scope map that lets it read the content of the one repository and nothing
         * else, the token it limits, and a password for it that lives an hour at most. Asking again replaces the same token.
         * The guard rails refuse a token that writes, deletes or reaches a second repository before anything is made.
         * @returns the token's name and its password, which no log, span or record may hold; or `GuardRailRefused` or `AzureCallFailed`
         */
        createPullToken: Effect.fn("AzureDoor.createPullToken")(function* (
            request: OnOwnResource & { readonly registryId: string },
        ) {
            yield* inOwnGroup(request.registryId, request.belongsTo);
            yield* guardRails.checkResource({ ...request, kind: "organization registry", id: request.registryId });
            const actions = pullActionsOf(organizationRegistry.repository);
            yield* guardRails.checkPullToken({ actions });
            const scopeMapId = `${request.registryId}/scopeMaps/${organizationRegistry.pullTokenName}`;
            const tokenId = `${request.registryId}/tokens/${organizationRegistry.pullTokenName}`;
            yield* call(() =>
                clients.resources
                    .createOrUpdateById(scopeMapId, organizationRegistry.apiVersion, { properties: { actions } })
                    .pollUntilDone(),
            );
            yield* call(() =>
                clients.resources
                    .createOrUpdateById(tokenId, organizationRegistry.apiVersion, {
                        properties: { scopeMapId, status: "enabled" },
                    })
                    .pollUntilDone(),
            );
            const now = yield* Effect.clockWith((clock) => clock.currentTimeMillis);
            const answer = yield* call(() =>
                clients.management.post(`${request.registryId}/generateCredentials`, organizationRegistry.apiVersion, {
                    tokenId,
                    name: "password1",
                    expiry: new Date(now + organizationRegistry.pullTokenLifetimeMinutes * 60_000).toISOString(),
                }),
            );
            const credentials = yield* Schema.decodeUnknownEffect(CredentialsAnswer)(answer).pipe(
                Effect.mapError(unexpectedAnswer),
            );
            const password = credentials.passwords[0]?.value;
            if (password === undefined) {
                return yield* unexpectedAnswer();
            }
            return { username: credentials.username, password: Redacted.make(password) };
        }),
        /** Removes the pull token, then the scope map that limited it, with the passwords the token held; one that is not there is as good as removed. */
        removePullToken: Effect.fn("AzureDoor.removePullToken")(function* (
            request: OnOwnResource & { readonly registryId: string },
        ) {
            yield* inOwnGroup(request.registryId, request.belongsTo);
            yield* guardRails.checkResource({ ...request, kind: "organization registry", id: request.registryId });
            // The token first: it names the scope map, which cannot be removed while a token uses it.
            for (const id of [
                `${request.registryId}/tokens/${organizationRegistry.pullTokenName}`,
                `${request.registryId}/scopeMaps/${organizationRegistry.pullTokenName}`,
            ]) {
                yield* call(() =>
                    clients.resources.deleteById(id, organizationRegistry.apiVersion).pollUntilDone(),
                ).pipe(
                    Effect.catchIf(
                        (failure) => failure.status === 404,
                        () => Effect.void,
                    ),
                );
            }
        }),
        /**
         * Finds the disk image a group holds under the name, on the group's data plane, whose address the group reports and
         * which is refused unless it is the sandbox service's own host.
         * @returns the image's id and where it stands, or undefined when the group holds none of that name
         */
        findDiskImage: Effect.fn("AzureDoor.findDiskImage")(function* (
            request: OnOwnResource & { readonly groupId: string; readonly name: string },
        ) {
            yield* inOwnGroup(request.groupId, request.belongsTo);
            yield* guardRails.checkResource({ ...request, kind: "sandbox group", id: request.groupId });
            const base = yield* dataPlaneOf(request.groupId);
            const answer = yield* call(() =>
                clients.dataPlane({ method: "GET", url: `${base}/diskimages?api-version=${sandboxDiskImageVersion}` }),
            );
            const list = yield* Schema.decodeUnknownEffect(DiskImageList)(answer).pipe(
                Effect.mapError(unexpectedAnswer),
            );
            const found = list.find((image) => image.labels?.name === request.name);
            return found === undefined ? undefined : { id: found.id, state: found.status?.state };
        }),
        /** Removes a disk image the group holds, so one that failed can be made again under its name; one that is not there is as good as removed. */
        removeDiskImage: Effect.fn("AzureDoor.removeDiskImage")(function* (
            request: OnOwnResource & { readonly groupId: string; readonly id: string },
        ) {
            yield* inOwnGroup(request.groupId, request.belongsTo);
            yield* guardRails.checkResource({ ...request, kind: "sandbox group", id: request.groupId });
            const base = yield* dataPlaneOf(request.groupId);
            yield* call(() =>
                clients.dataPlane({
                    method: "DELETE",
                    url: `${base}/diskimages/${request.id}?api-version=${sandboxDiskImageVersion}`,
                }),
            ).pipe(
                Effect.catchIf(
                    (failure) => failure.status === 404,
                    () => Effect.void,
                ),
            );
        }),
        /**
         * Makes the disk image in the group from the image in the registry, pulled with the token, and waits until it is
         * ready, giving up after `wait`. Nothing the call is made with is kept: the token's password goes into the one
         * request and no further.
         * @returns the new image's id, or `GuardRailRefused` (before any call), `AzureCallFailed` or `DiskImageTimedOut`
         */
        createDiskImage: Effect.fn("AzureDoor.createDiskImage")(function* (
            request: OnOwnResource & {
                readonly groupId: string;
                readonly name: string;
                readonly server: string;
                readonly repository: string;
                readonly digest: string;
                readonly token: { readonly username: string; readonly password: Redacted.Redacted };
                /** How long to wait for the image to be ready. */
                readonly wait: Duration.Input;
            },
        ) {
            yield* inOwnGroup(request.groupId, request.belongsTo);
            yield* guardRails.checkResource({ ...request, kind: "sandbox group", id: request.groupId });
            const base = yield* dataPlaneOf(request.groupId);
            const answer = yield* call(() =>
                clients.dataPlane({
                    method: "PUT",
                    url: `${base}/diskimages?api-version=${sandboxDiskImageVersion}`,
                    body: diskImageBody({
                        name: request.name,
                        server: request.server,
                        repository: request.repository,
                        digest: request.digest,
                        username: request.token.username,
                        password: Redacted.value(request.token.password),
                    }),
                }),
            );
            const made = yield* Schema.decodeUnknownEffect(DiskImageAnswer)(answer).pipe(
                Effect.mapError(unexpectedAnswer),
            );
            return yield* untilReady(base, made.id).pipe(withinWait(request.wait));
        }),
        /** Waits until a disk image the group already holds is ready, giving up after `wait`; one that failed is a refusal as misconfigured. */
        waitForDiskImage: Effect.fn("AzureDoor.waitForDiskImage")(function* (
            request: OnOwnResource & { readonly groupId: string; readonly id: string; readonly wait: Duration.Input },
        ) {
            yield* inOwnGroup(request.groupId, request.belongsTo);
            yield* guardRails.checkResource({ ...request, kind: "sandbox group", id: request.groupId });
            const base = yield* dataPlaneOf(request.groupId);
            return yield* untilReady(base, request.id).pipe(withinWait(request.wait));
        }),
        /**
         * Grants a role to an identity; it names the identity's type (a workload's `ServicePrincipal` unless told it is a
         * person's `User`), so Azure looks nothing up in a directory.
         */
        /** Gives the role to the principal at the scope; the principal's type is required, as Azure refuses a grant whose type does not match. */
        grantRole: Effect.fn("AzureDoor.grantRole")(function* (
            request: GrantRequest & { readonly principal: Principal },
        ) {
            yield* guardRails.checkGrant(request);
            const roleId = request.roleDefinitionId.slice(-36);
            return yield* call(() =>
                clients.roleAssignments.create(
                    request.scope,
                    assignmentNameOf(request.scope, request.principal.id, roleId),
                    {
                        roleDefinitionId: request.roleDefinitionId,
                        principalId: request.principal.id,
                        principalType: request.principal.type,
                    },
                ),
            );
        }),
        /**
         * The actions a role definition grants at the scope, or undefined when there is no such definition: a 404 is the
         * answer none, and any other failure is Azure's.
         */
        roleDefinitionActions: Effect.fn("AzureDoor.roleDefinitionActions")(function* (request: {
            readonly scope: string;
            readonly roleDefinitionId: string;
        }) {
            return yield* call(() => clients.roleDefinitions.get(request.scope, request.roleDefinitionId)).pipe(
                Effect.map((definition): readonly string[] | undefined =>
                    (definition.permissions ?? []).flatMap((permission) => permission.actions ?? []),
                ),
                Effect.catchIf(
                    (failure) => failure.status === 404,
                    () => Effect.succeed<readonly string[] | undefined>(undefined),
                ),
            );
        }),
        /**
         * Deletes an audit workspace permanently, so its name is free and nothing of it can be recovered; a workspace that is
         * not there is as good as deleted. Removing the resource group afterwards leaves no soft-deleted workspace behind.
         */
        deleteAuditWorkspace: Effect.fn("AzureDoor.deleteAuditWorkspace")(function* (
            request: OfItsKind<ResourceRequest> & { readonly id: string; readonly apiVersion: string },
        ) {
            yield* guardRails.checkResource({ ...request, kind: "audit workspace" });
            return yield* call(() => clients.workspaces.forceDeleteById(request.id, request.apiVersion)).pipe(
                Effect.catchIf(
                    (failure) => failure.status === 404,
                    () => Effect.void,
                ),
            );
        }),
        /**
         * Reads where the resource group stands: `absent` when Azure has none (a 404), `deleting` while Azure is removing it,
         * and `present` otherwise. Azure's own words for its state go no further than this.
         */
        resourceGroupState: Effect.fn("AzureDoor.resourceGroupState")(function* (
            request: OfItsKind<ResourceRequest> & { readonly name: string },
        ) {
            yield* guardRails.checkResource({ ...request, kind: "resource group" });
            return yield* call(() => clients.resourceGroups.get(request.name)).pipe(
                Effect.map((group): "present" | "deleting" =>
                    group.properties?.provisioningState?.toLowerCase() === "deleting" ? "deleting" : "present",
                ),
                Effect.catchIf(
                    (failure) => failure.status === 404,
                    () => Effect.succeed<"absent">("absent"),
                ),
            );
        }),
        /**
         * Asks Azure to delete the resource group and everything in it, and returns as soon as Azure has taken the request:
         * it does not wait for the deletion, which the state read shows. A group that is not there is as good as deleted.
         */
        requestResourceGroupDeletion: Effect.fn("AzureDoor.requestResourceGroupDeletion")(function* (
            request: OfItsKind<ResourceRequest> & { readonly name: string },
        ) {
            yield* guardRails.checkResource({ ...request, kind: "resource group" });
            // The poller is Azure's handle on the long-running deletion and is a promise of its end: only its submission is
            // awaited, and the poller itself is never, so nothing polls and nothing waits.
            return yield* call(() => clients.resourceGroups.delete(request.name).submitted()).pipe(
                Effect.catchIf(
                    (failure) => failure.status === 404,
                    () => Effect.void,
                ),
            );
        }),
    };
};

/** The door to Azure's management service. */
export type AzureDoor = ReturnType<typeof makeAzureDoor>;
