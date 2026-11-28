import { namesOf } from "@repo-sandbox/azure/resource-names";
import type { Principal } from "@repo-sandbox/azure/principal";
import { serviceRoles } from "@repo-sandbox/azure/role-ids";
import { hardenedSecretStore } from "@repo-sandbox/azure/secret-store-rules";
import { Effect } from "effect";
import type { makeAzureDoor } from "./door";

// A customer's secret store and the audit workspace it logs to, made the same way every time. Every request goes through
// the door, so the guard rails refuse one that breaks the lock-down before it reaches Azure.

const vaultApiVersion = "2024-11-01";
export const workspaceApiVersion = "2023-09-01";
const diagnosticSettingApiVersion = "2021-05-01-preview";
const auditRetentionDays = 30;

/** What one organization's secret store is made from. */
export type SecretStoreRequest = {
    readonly organizationId: string;
    readonly subscriptionId: string;
    /** The directory the secret store's roles are checked in. */
    readonly tenantId: string;
    readonly location: string;
    /** The labels every resource of the organization carries, by the one rule of `tag-rules`. */
    readonly tags: Readonly<Record<string, string>>;
    /** Where the broker calls from; the secret store answers no other address, so an empty list is refused. */
    readonly brokerAddresses: readonly string[];
    /**
     * The one principal given the keys role on the secret store, again after a recovery, which restores no role. It is
     * the broker's; on a developer's machine it is the developer's own account, a `User`.
     */
    readonly broker: Principal;
    /** Recovers a secret store deleted within the last 7 days instead of making a new one. */
    readonly recovering: boolean;
};

/** The names and ids an organization's workspace and secret store are made at, from the organization's id. */
const placesOf = Effect.fnUntraced(function* (request: SecretStoreRequest) {
    const names = yield* namesOf(request.organizationId);
    const belongsTo = { kind: "organization", id: request.organizationId } as const;
    const group = `/subscriptions/${request.subscriptionId}/resourceGroups/${names.resourceGroup}`;
    return {
        names,
        group,
        workspaceId: `${group}/providers/Microsoft.OperationalInsights/workspaces/${names.auditWorkspace}`,
        secretStoreId: `${group}/providers/Microsoft.KeyVault/vaults/${names.secretStore}`,
        made: { location: request.location, tags: request.tags, belongsTo },
    };
});

/**
 * Makes an organization's audit workspace inside its resource group, which the secret store logs to. Doing it again
 * changes nothing, as the name is fixed.
 * @param door the door to Azure's management service
 * @param request what the workspace is made from
 * @returns where the workspace is, as Azure names it, or `OrganizationIdInvalid`, `GuardRailRefused` or `AzureCallFailed`
 */
export const prepareAuditWorkspace = Effect.fn("SecretStore.prepareAuditWorkspace")(function* (
    door: ReturnType<typeof makeAzureDoor>,
    request: SecretStoreRequest,
) {
    const { workspaceId, made } = yield* placesOf(request);
    yield* door.createResource({
        ...made,
        kind: "audit workspace",
        id: workspaceId,
        apiVersion: workspaceApiVersion,
        properties: { sku: { name: "PerGB2018" }, retentionInDays: auditRetentionDays },
    });
    return { workspaceId };
});

/**
 * Makes, or recovers, an organization's secret store inside its resource group, which already holds its audit
 * workspace: the secret store, then the setting that sends its reads and writes to the workspace, then the keys role of
 * the broker, the only role assignment the secret store carries. Doing it again changes nothing, as every name and grant is fixed.
 * @param door the door to Azure's management service
 * @param request what the secret store is made from
 * @returns where the secret store is reached, or `OrganizationIdInvalid`, `GuardRailRefused` or `AzureCallFailed`
 */
export const prepareVault = Effect.fn("SecretStore.prepareVault")(function* (
    door: ReturnType<typeof makeAzureDoor>,
    request: SecretStoreRequest,
) {
    const { names, workspaceId, secretStoreId, made } = yield* placesOf(request);
    yield* door.createResource({
        ...made,
        kind: "secret store",
        id: secretStoreId,
        apiVersion: vaultApiVersion,
        properties: hardenedSecretStore({
            tenantId: request.tenantId,
            brokerAddresses: request.brokerAddresses,
            recovering: request.recovering,
        }),
    });
    yield* door.createResource({
        ...made,
        kind: "diagnostic setting",
        id: `${secretStoreId}/providers/Microsoft.Insights/diagnosticSettings/audit`,
        apiVersion: diagnosticSettingApiVersion,
        properties: { workspaceId, logs: [{ category: "AuditEvent", enabled: true }] },
    });
    yield* door.grantRole({
        roleDefinitionId: `/subscriptions/${request.subscriptionId}/providers/Microsoft.Authorization/roleDefinitions/${serviceRoles.keys.id}`,
        scope: secretStoreId,
        principal: request.broker,
    });
    return { secretStoreId, address: `https://${names.secretStore}.vault.azure.net/` };
});
