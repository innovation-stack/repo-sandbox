import type { OrganizationNames } from "./resource-names";

// An organization's file store: one storage account of its own with one container, which its sandbox group mounts as a
// volume. Every setting is the product's own constant, the same for every organization, so a read back from Azure shows
// the same everywhere. The account admits the organization's own subnet and nothing else, and only its own sandbox group's
// identity holds a role on the container, so no other organization's sandbox can reach it at the network or by role. Every
// account lies in one resource group of its own, `organizationFileStore.resourceGroup`: the only place Azure lets the
// provisioner give the blob data role, so that role cannot reach a vault, a registry or any other resource.

/** How many days a deleted blob or container stays recoverable. */
export const fileStoreRetentionDays = 7;

/**
 * The longest the volume may take to read back as ready: a wrong role leaves it waiting instead of failing. The sandbox
 * layer's own limit for a mount, held here because the provisioner does not depend on that layer.
 */
export const readyWithinSeconds = 90;

/** What an organization's file store is, as Azure names it. */
export const organizationFileStore = {
    /** The kind of Azure resource its account is, as Azure's own list of where each kind is offered names it. */
    resourceType: "Microsoft.Storage/storageAccounts",
    /**
     * The resource group every file store account lies in, made by the installer, not by an organization's preparation:
     * the scope of the provisioner's narrow grant role, so Azure refuses the blob data role at any other scope. An
     * organization's own resource group is made with the organization, so no role the installer assigns can name it.
     */
    resourceGroup: "rg-repo-sandbox-file-stores",
    /** The resource provider that must be registered in the subscription before an account is made. */
    provider: "Microsoft.Storage",
    apiVersion: "2023-05-01",
    kind: "StorageV2",
    sku: { name: "Standard_LRS" },
    /** The one container of the account, where its runs keep their files. */
    container: "run-files",
    /** The label a test sandbox carries, so a sweep can find and delete the ones a failed run left. */
    testLabel: { name: "purpose", value: "repo-sandbox-file-store-test" },
} as const;

/**
 * What the file store's account is made with, the same every time: no key, no public blob access, a current TLS, every
 * address refused, and one subnet rule for the organization's own subnet. Nothing else is set, so no Azure service is
 * let in beside it.
 * @param subnetId the organization's own subnet
 * @returns the properties to send to Azure; `fileStoreBreaches` finds none in them
 */
export const fileStoreProperties = (subnetId: string) =>
    ({
        allowSharedKeyAccess: false,
        allowBlobPublicAccess: false,
        minimumTlsVersion: "TLS1_2",
        supportsHttpsTrafficOnly: true,
        defaultToOAuthAuthentication: true,
        publicNetworkAccess: "Enabled",
        networkAcls: {
            defaultAction: "Deny",
            bypass: "None",
            ipRules: [],
            virtualNetworkRules: [{ id: subnetId, action: "Allow" }],
        },
    }) satisfies Readonly<Record<string, unknown>>;

/** What the account's blob service is made with: versioning, and deleted blobs and containers kept for the retention days. */
export const blobServiceProperties = {
    isVersioningEnabled: true,
    deleteRetentionPolicy: { enabled: true, days: fileStoreRetentionDays },
    containerDeleteRetentionPolicy: { enabled: true, days: fileStoreRetentionDays },
} as const;

/** What the container is made with: no public access. */
export const containerProperties = { publicAccess: "None" } as const;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The ways a file store account request breaks the lock-down, by the name of each property at fault.
 * @param properties what the request holds, none when it holds nothing
 * @returns the names of the properties that break it; none when the request is whole
 */
export const fileStoreBreaches = (properties: Readonly<Record<string, unknown>> | undefined): readonly string[] => {
    const held = properties ?? {};
    const acls = isRecord(held.networkAcls) ? held.networkAcls : {};
    const rules: readonly unknown[] = Array.isArray(acls.virtualNetworkRules) ? acls.virtualNetworkRules : [];
    const noAddresses = acls.ipRules === undefined || (Array.isArray(acls.ipRules) && acls.ipRules.length === 0);
    const holds = [
        ["allowSharedKeyAccess", held.allowSharedKeyAccess === false],
        ["allowBlobPublicAccess", held.allowBlobPublicAccess === false],
        ["minimumTlsVersion", held.minimumTlsVersion === "TLS1_2"],
        ["publicNetworkAccess", held.publicNetworkAccess === "Enabled"],
        ["networkAcls.defaultAction", acls.defaultAction === "Deny"],
        ["networkAcls.bypass", acls.bypass === "None"],
        ["networkAcls.ipRules", noAddresses],
        [
            "networkAcls.virtualNetworkRules",
            rules.length === 1 && isRecord(rules[0]) && rules[0].action === "Allow" && typeof rules[0].id === "string",
        ],
    ] as const;
    return holds.filter(([, ok]) => !ok).map(([name]) => name);
};

type Places = Pick<OrganizationNames, "fileStore">;

/**
 * Where an organization's file store account is, as its resource id: in the file stores' resource group, under the
 * name made from the organization's id.
 * @param subscriptionId the subscription the provisioner works in
 * @param names the organization's names
 * @returns the account's resource id, which is also the address the file store is kept at
 */
export const fileStoreIdOf = (subscriptionId: string, names: Places) =>
    `/subscriptions/${subscriptionId}/resourceGroups/${organizationFileStore.resourceGroup}/providers/${organizationFileStore.resourceType}/${names.fileStore}`;

/**
 * Where the file stores' resource group is, the scope the provisioner's grant role is assigned at.
 * @param subscriptionId the subscription the provisioner works in
 * @returns the resource group's id
 */
export const fileStoresScopeOf = (subscriptionId: string) =>
    `/subscriptions/${subscriptionId}/resourceGroups/${organizationFileStore.resourceGroup}`;

/**
 * Where the account's blob service is, which versioning and the retention are set on.
 * @param accountId the account's resource id
 * @returns the blob service's resource id
 */
export const blobServiceIdOf = (accountId: string) => `${accountId}/blobServices/default`;

/**
 * Where the file store's container is, as its resource id: the scope the data role is given at, so the role reaches this
 * container and no other.
 * @param accountId the account's resource id
 * @returns the container's resource id
 */
export const fileStoreContainerIdOf = (accountId: string) =>
    `${blobServiceIdOf(accountId)}/containers/${organizationFileStore.container}`;

/**
 * What the volume is made with: the account and the container it is of, read with the group's own identity. It holds no
 * key and no address.
 * @param request the account's name and the container's
 * @returns the body to send
 */
export const volumeBody = (request: { readonly account: string; readonly container: string }) => ({
    type: "AzureBlob",
    storageAccountName: request.account,
    containerName: request.container,
    authentication: { type: "SystemAssignedIdentity" },
});

/**
 * Whether the volume, as the group's data plane reads it back, is ready: the service has reached the storage with the
 * group's identity and finished making it. A volume the service cannot yet reach stays in another state, which is how a
 * role Azure has not applied shows without a sandbox being run.
 * @param answer what the data plane answered to a read of the volume
 * @returns true when its provisioning state is `Succeeded`
 */
export const volumeIsReady = (answer: unknown) => {
    const properties = isRecord(answer) && isRecord(answer.properties) ? answer.properties : {};
    return properties.provisioningState === "Succeeded";
};

/**
 * The actions of Azure the provisioner needs to make, read and remove an organization's file store and its volume; the
 * installer's role is made of them, and the provisioner checks at its start that the installed role holds each, so a
 * missing one is named before any organization is touched.
 */
export const fileStoreActions = [
    "Microsoft.Storage/storageAccounts/read",
    "Microsoft.Storage/storageAccounts/write",
    "Microsoft.Storage/storageAccounts/delete",
    "Microsoft.Storage/storageAccounts/blobServices/read",
    "Microsoft.Storage/storageAccounts/blobServices/write",
    "Microsoft.Storage/storageAccounts/blobServices/containers/read",
    "Microsoft.Storage/storageAccounts/blobServices/containers/write",
    "Microsoft.Storage/storageAccounts/blobServices/containers/delete",
] as const;

/**
 * The only actions of the provisioner's grant role: write and delete a role assignment. Which role it may write, and to
 * whom, is the condition on its assignment, and where, the scope of that assignment: the file stores' resource group.
 */
export const fileStoreGrantActions = [
    "Microsoft.Authorization/roleAssignments/write",
    "Microsoft.Authorization/roleAssignments/delete",
] as const;

/**
 * The data actions the provisioner needs for the sandbox group's volume of the container. It holds no sandbox action: it
 * runs no sandbox, so the sandboxes role stays the orchestrator's alone.
 */
export const fileStoreDataActions = [
    "Microsoft.App/sandboxGroups/volumes/read",
    "Microsoft.App/sandboxGroups/volumes/write",
    "Microsoft.App/sandboxGroups/volumes/delete",
] as const;
