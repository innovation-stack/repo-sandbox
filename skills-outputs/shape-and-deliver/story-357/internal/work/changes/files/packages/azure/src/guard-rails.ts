import { Effect, Schema } from "effect";
import { fileStoreBreaches } from "./organization-file-store";
import { serviceRoles, refusedRoles, storageBlobDataContributor } from "./role-ids";
import { namesOf } from "./resource-names";
import { coreCapOf, type SandboxGroupLimits } from "./sandbox-service";
import { secretStoreBreaches, type SecretStoreProperties } from "./secret-store-rules";
import { labelBreaches, type Labels, type Owner, type ResourceKind } from "./tag-rules";

/**
 * The request was refused before it reached Azure. `detail` holds a label name or a role name, never a value a person
 * typed.
 */
export class GuardRailRefused extends Schema.TaggedError<GuardRailRefused>()("GuardRailRefused", {
    rule: Schema.Literals([
        "missing-tags",
        "label-not-allowed",
        "label-not-an-id",
        "dangerous-role",
        "role-not-recognised",
        "scope-too-wide",
        "identity-not-allowed",
        "limits-missing",
        "core-quota-exceeded",
        "secret-store-not-hardened",
        "file-store-not-hardened",
        "role-not-allowed",
        "token-too-wide",
    ]),
    detail: Schema.String,
}) {}

/** A resource a caller asks Azure to create. */
export type ResourceRequest = {
    /** What it is; its kind says which labels it requires. */
    readonly kind: ResourceKind;
    /** Its labels, which Azure calls tags on a resource it manages. */
    readonly tags: Labels | undefined;
    /** Whom it belongs to: the platform, or an organization by its id. */
    readonly belongsTo: Owner;
    /** Where it lives in Azure; a secret store's id is what makes its properties checked. */
    readonly id?: string;
    /** What the request sets on it. */
    readonly properties?: SecretStoreProperties;
};

/** A sandbox group a caller asks Azure to create. */
export type SandboxGroupRequest = ResourceRequest & {
    /** The identity the group would hold; only its own system-assigned one is allowed. */
    readonly identity?: unknown;
    /** What the group may use; every limit must be a whole number above zero. */
    readonly limits: { readonly [K in keyof SandboxGroupLimits]?: number } | undefined;
    /** The cores the other customers' groups are already capped at. */
    readonly otherCoreCaps: number;
    /** The cores the region allows in all. */
    readonly regionCoreQuota: number;
};

/** A pull token a caller asks a registry to make, as the actions of the scope map that limits it. */
export type PullTokenRequest = {
    /** What the token may do, as a registry's scope map spells it. */
    readonly actions: readonly string[];
};

/** A service of an organization that a caller binds to a subnet, such as a sandbox group's connection. */
export type NetworkBindingRequest = {
    /** The subnet's resource id. */
    readonly subnetId: string;
    /** The organization the service belongs to. */
    readonly organizationId: string;
};

/** A role a caller asks Azure to grant to a workload. */
export type GrantRequest = {
    /** The role's id, or the whole path of its definition. */
    readonly roleDefinitionId: string;
    /** Where the role applies. */
    readonly scope: string;
};

/** Whether the identity is the group's own system-assigned one and nothing wider: no user-assigned identity rides along. */
const isOwnIdentity = (identity: unknown) =>
    typeof identity === "object" &&
    identity !== null &&
    Object.keys(identity).length === 1 &&
    (identity as { readonly type?: unknown }).type === "SystemAssigned";

const readsOneRepository = /^repositories\/([^/*]+)\/content\/read$/;
const idAtEnd = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const aSecretStoreId = /\/providers\/Microsoft\.KeyVault\/vaults\/[^/]+\/?$/i;
const onASecretStore = /\/providers\/Microsoft\.KeyVault\/vaults\/[^/]+(\/|$)/i;
const underASecretStore = /\/providers\/Microsoft\.KeyVault\/vaults\/[^/]+\/(.+)$/i;
const itsDiagnosticSetting = /^(providers\/[^/]+\/)?diagnosticSettings\/[^/]+$/i;
const aFileStoreAccountId = /\/providers\/Microsoft\.Storage\/storageAccounts\/[^/]+\/?$/i;
const aFileStoreContainer =
    /\/providers\/Microsoft\.Storage\/storageAccounts\/[^/]+\/blobServices\/default\/containers\/[^/]+\/?$/i;
const aSandboxGroup = /\/providers\/Microsoft\.App\/sandboxGroups\/[^/]+\/?$/i;
const aResourceGroup = /^\/subscriptions\/[^/]+\/resourcegroups\/[^/]+\/?$/i;
const insideAResourceGroup = /^\/subscriptions\/[^/]+\/resourcegroups\/[^/]+(\/|$)/i;

/**
 * @definition Guard rails are the rules every Azure resource request passes through before it reaches Azure, such as required tags and refused grants; they are the product's own checks, not an Azure policy.
 */
export const guardRails = {
    /**
     * Lets a resource request of any kind through only when it carries every label its kind requires, with, for a
     * customer's resource, the organization label naming its own organization; no label but the product's own tags and
     * those that point at something, each of which holds an id. A secret store must also be locked down as
     * `secretStoreBreaches` says, and nothing under it is let through but its diagnostic setting, so an access policy or
     * a private endpoint never reaches Azure. A file store's storage account must be locked down as `fileStoreBreaches`
     * says: no key, no public access, every address refused, and one subnet rule.
     * @param request the resource
     * @returns nothing, or `GuardRailRefused`: missing-tags naming the lacking labels, label-not-allowed or label-not-an-id naming the labels at fault, secret-store-not-hardened naming the properties at fault or the sub-resource refused, or file-store-not-hardened naming the properties at fault
     */
    checkResource: Effect.fn("GuardRails.checkResource")(function* (request: ResourceRequest) {
        const breaches = labelBreaches(request.kind, request.tags, request.belongsTo);
        if (breaches.missing.length > 0) {
            return yield* new GuardRailRefused({ rule: "missing-tags", detail: breaches.missing.join(", ") });
        }
        if (breaches.notAllowed.length > 0) {
            return yield* new GuardRailRefused({ rule: "label-not-allowed", detail: breaches.notAllowed.join(", ") });
        }
        if (breaches.notAnId.length > 0) {
            return yield* new GuardRailRefused({ rule: "label-not-an-id", detail: breaches.notAnId.join(", ") });
        }
        const under = request.id === undefined ? undefined : underASecretStore.exec(request.id)?.[1];
        if (under !== undefined && !itsDiagnosticSetting.test(under)) {
            const kind = under.replace(/^providers\/[^/]+\//i, "").split("/")[0] ?? under;
            return yield* new GuardRailRefused({ rule: "secret-store-not-hardened", detail: kind });
        }
        if (request.id !== undefined && aSecretStoreId.test(request.id)) {
            const breaches = secretStoreBreaches(request.properties);
            if (breaches.length > 0) {
                return yield* new GuardRailRefused({ rule: "secret-store-not-hardened", detail: breaches.join(", ") });
            }
        }
        if (request.id !== undefined && aFileStoreAccountId.test(request.id)) {
            const breaches = fileStoreBreaches(request.properties);
            if (breaches.length > 0) {
                return yield* new GuardRailRefused({ rule: "file-store-not-hardened", detail: breaches.join(", ") });
            }
        }
    }),
    /**
     * Lets a sandbox group through only when it holds no identity but its own system-assigned one, every limit is set, and
     * its cores added to the other customers' caps stay within the region's core quota. Its resource rules apply as well,
     * at the door.
     * @param request the group
     * @returns its limits whole, or `GuardRailRefused`: identity-not-allowed, limits-missing or core-quota-exceeded
     */
    checkSandboxGroup: Effect.fn("GuardRails.checkSandboxGroup")(function* (request: SandboxGroupRequest) {
        if (request.identity !== undefined && request.identity !== null && !isOwnIdentity(request.identity)) {
            return yield* new GuardRailRefused({ rule: "identity-not-allowed", detail: "the group holds an identity" });
        }
        const { cpuCores, memoryGib, diskGib } = request.limits ?? {};
        const limits = { cpuCores, memoryGib, diskGib };
        const lacking = Object.entries(limits)
            .filter(([, value]) => !Number.isInteger(value) || (value ?? 0) < 1)
            .map(([name]) => name);
        if (lacking.length > 0) {
            return yield* new GuardRailRefused({ rule: "limits-missing", detail: lacking.join(", ") });
        }
        const whole = limits as SandboxGroupLimits;
        if (coreCapOf(whole) + request.otherCoreCaps > request.regionCoreQuota) {
            return yield* new GuardRailRefused({ rule: "core-quota-exceeded", detail: "over the region's core quota" });
        }
        return whole;
    }),
    /**
     * Lets a pull token through only when it may do one thing: read the content of one repository. A token that writes,
     * deletes, reads metadata, names a wildcard or reaches a second repository is refused, so what a copy of a release is
     * pulled with can reach nothing else in the registry.
     * @param request what the token may do
     * @returns the one repository it reads, or `GuardRailRefused`: token-too-wide
     */
    checkPullToken: Effect.fn("GuardRails.checkPullToken")(function* (request: PullTokenRequest) {
        const repositories = new Set<string>();
        for (const action of request.actions) {
            const repository = readsOneRepository.exec(action)?.[1];
            if (repository === undefined) {
                return yield* new GuardRailRefused({
                    rule: "token-too-wide",
                    detail: "only the content of one repository may be read",
                });
            }
            repositories.add(repository);
        }
        const [repository, ...others] = repositories;
        if (repository === undefined || others.length > 0) {
            return yield* new GuardRailRefused({ rule: "token-too-wide", detail: "exactly one repository" });
        }
        return repository;
    }),
    /**
     * Lets a grant through only when its role is none of the refused ones and it applies inside one resource group, so
     * a role over a whole subscription, a management group or the tenant is refused; on a secret store, or on anything
     * inside it, only the keys role is let through, and the keys role is let through nowhere else; at a resource group,
     * where a role would apply to the secret store too, only the provisioning role is let through, so no sandbox,
     * administrator or developer is given a role on it; on a sandbox group only the sandboxes role is let through, and
     * the sandboxes role is let through nowhere else, so a group's one assignment is the orchestrator's; on a file store's
     * container only the blob data role is let through, and the blob data role is let through nowhere else, so the
     * container's role reaches that container and nothing wider.
     * @param request the role and where it applies
     * @returns nothing, or `GuardRailRefused`: dangerous-role, role-not-recognised, scope-too-wide or role-not-allowed
     */
    checkGrant: Effect.fn("GuardRails.checkGrant")(function* (request: GrantRequest) {
        const id = idAtEnd.exec(request.roleDefinitionId)?.[1]?.toLowerCase();
        if (id === undefined) {
            return yield* new GuardRailRefused({ rule: "role-not-recognised", detail: "the role has no id" });
        }
        const refused = Object.entries(refusedRoles).find(([, refusedId]) => refusedId === id);
        if (refused !== undefined) {
            return yield* new GuardRailRefused({ rule: "dangerous-role", detail: refused[0] });
        }
        if (!insideAResourceGroup.test(request.scope)) {
            return yield* new GuardRailRefused({ rule: "scope-too-wide", detail: "not inside a resource group" });
        }
        const onSecretStore = onASecretStore.test(request.scope);
        if (onSecretStore && id !== serviceRoles.keys.id) {
            return yield* new GuardRailRefused({
                rule: "role-not-allowed",
                detail: "only the keys role on a secret store",
            });
        }
        if (!onSecretStore && aResourceGroup.test(request.scope) && id !== serviceRoles.provisioning.id) {
            return yield* new GuardRailRefused({
                rule: "role-not-allowed",
                detail: "only the provisioning role at a resource group",
            });
        }
        const onSandboxGroup = aSandboxGroup.test(request.scope);
        if (onSandboxGroup && id !== serviceRoles.sandboxes.id) {
            return yield* new GuardRailRefused({
                rule: "role-not-allowed",
                detail: "only the sandboxes role on a sandbox group",
            });
        }
        if (!onSandboxGroup && id === serviceRoles.sandboxes.id) {
            return yield* new GuardRailRefused({
                rule: "role-not-allowed",
                detail: "the sandboxes role only on a sandbox group",
            });
        }
        const onFileStoreContainer = aFileStoreContainer.test(request.scope);
        if (onFileStoreContainer && id !== storageBlobDataContributor.id) {
            return yield* new GuardRailRefused({
                rule: "role-not-allowed",
                detail: "only the blob data role on a file store container",
            });
        }
        if (!onFileStoreContainer && id === storageBlobDataContributor.id) {
            return yield* new GuardRailRefused({
                rule: "role-not-allowed",
                detail: "the blob data role only on a file store container",
            });
        }
        if (!onSecretStore && id === serviceRoles.keys.id) {
            return yield* new GuardRailRefused({
                rule: "role-not-allowed",
                detail: "the keys role only on a secret store",
            });
        }
    }),
    /**
     * Lets a service be bound to a subnet only when the subnet is the organization's own: its id lies in the
     * organization's own resource group, in a network and a subnet of the names made from its id, so no service of an
     * organization is ever bound to another organization's subnet, whatever a caller asks.
     * @param request the subnet and the organization
     * @returns nothing, or `GuardRailRefused`: scope-too-wide
     */
    checkNetworkBinding: Effect.fn("GuardRails.checkNetworkBinding")(function* (request: NetworkBindingRequest) {
        const names = yield* namesOf(request.organizationId).pipe(
            Effect.mapError(() => new GuardRailRefused({ rule: "scope-too-wide", detail: "not an organization" })),
        );
        const own = new RegExp(
            `^/subscriptions/[^/]+/resourcegroups/${names.resourceGroup}/providers/microsoft\\.network/virtualnetworks/${names.virtualNetwork}/subnets/${names.subnet}$`,
            "i",
        );
        if (!own.test(request.subnetId)) {
            return yield* new GuardRailRefused({ rule: "scope-too-wide", detail: "not the organization's own subnet" });
        }
    }),
};
