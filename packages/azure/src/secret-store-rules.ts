/** How many days a deleted secret store, or a secret in it, stays recoverable and cannot be purged, its name reserved. */
export const secretStoreRetentionDays = 7;

/** The properties of an Azure Key Vault resource, as a request to Azure carries them. */
export type SecretStoreProperties = Readonly<Record<string, unknown>>;

/** What a customer's secret store is made from. */
export type SecretStoreInput = {
    /** The directory the vault's roles are checked in. */
    readonly tenantId: string;
    /** The addresses the broker calls from, as IPv4 addresses or ranges; the vault answers no other. */
    readonly brokerAddresses: readonly string[];
    /** Brings back a vault deleted within the retention days instead of making a new one. */
    readonly recovering: boolean;
};

/**
 * The properties of a customer's secret store, the same every time: access by role only and no access policy, deletion
 * recoverable for 7 days and never purgeable, and every address refused but the broker's. Nothing else is set, so no
 * Azure service is let in beside it.
 * @param input the directory, the broker's addresses and whether it is a recovery
 * @returns the properties to send to Azure; `secretStoreBreaches` finds none in them
 */
export const hardenedSecretStore = (input: SecretStoreInput) =>
    ({
        tenantId: input.tenantId,
        sku: { family: "A", name: "standard" },
        enableRbacAuthorization: true,
        enableSoftDelete: true,
        softDeleteRetentionInDays: secretStoreRetentionDays,
        enablePurgeProtection: true,
        publicNetworkAccess: "Enabled",
        networkAcls: {
            defaultAction: "Deny",
            bypass: "None",
            ipRules: input.brokerAddresses.map((value) => ({ value })),
            virtualNetworkRules: [],
        },
        createMode: input.recovering ? "recover" : "default",
    }) satisfies SecretStoreProperties;

/** The properties the rules look at; anything else a request holds is not read. */
type Looked = {
    readonly enableRbacAuthorization?: unknown;
    readonly accessPolicies?: unknown;
    readonly enableSoftDelete?: unknown;
    readonly softDeleteRetentionInDays?: unknown;
    readonly enablePurgeProtection?: unknown;
    readonly publicNetworkAccess?: unknown;
    readonly networkAcls?: unknown;
    readonly enabledForDeployment?: unknown;
    readonly enabledForDiskEncryption?: unknown;
    readonly enabledForTemplateDeployment?: unknown;
    readonly createMode?: unknown;
};

type LookedAcls = {
    readonly defaultAction?: unknown;
    readonly bypass?: unknown;
    readonly ipRules?: unknown;
    readonly virtualNetworkRules?: unknown;
};

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const address = /^(?<octets>(?:\d{1,3}\.){3}\d{1,3})(?:\/(?<prefix>\d{1,2}))?$/;

/** An address or range the broker may call from: a valid IPv4, and no range wider than 65,536 addresses. */
const isBrokerAddress = (value: unknown) => {
    const groups = typeof value === "string" ? address.exec(value)?.groups : undefined;
    if (groups?.octets === undefined) {
        return false;
    }
    const prefix = groups.prefix === undefined ? 32 : Number(groups.prefix);
    return groups.octets.split(".").every((octet) => Number(octet) <= 255) && prefix >= 16 && prefix <= 32;
};

const isOff = (value: unknown) => value === undefined || value === false;
const isNone = (value: unknown) => value === undefined || (Array.isArray(value) && value.length === 0);

/**
 * The ways a secret store request breaks the lock-down, by the name of each property at fault.
 * @param properties what the request holds, none when it holds nothing
 * @returns the names of the properties that break it; none when the request is whole
 */
export const secretStoreBreaches = (properties: SecretStoreProperties | undefined): readonly string[] => {
    const held: Looked = properties ?? {};
    const acls: LookedAcls = isRecord(held.networkAcls) ? held.networkAcls : {};
    const rules: readonly unknown[] = Array.isArray(acls.ipRules) ? acls.ipRules : [];
    const holds = [
        ["enableRbacAuthorization", held.enableRbacAuthorization === true],
        ["accessPolicies", isNone(held.accessPolicies)],
        ["enableSoftDelete", held.enableSoftDelete === true],
        ["softDeleteRetentionInDays", held.softDeleteRetentionInDays === secretStoreRetentionDays],
        ["enablePurgeProtection", held.enablePurgeProtection === true],
        ["publicNetworkAccess", held.publicNetworkAccess === "Enabled"],
        ["networkAcls.defaultAction", acls.defaultAction === "Deny"],
        ["networkAcls.bypass", acls.bypass === "None"],
        [
            "networkAcls.ipRules",
            rules.length > 0 && rules.every((rule) => isRecord(rule) && isBrokerAddress(rule.value)),
        ],
        ["networkAcls.virtualNetworkRules", isNone(acls.virtualNetworkRules)],
        ["enabledForDeployment", isOff(held.enabledForDeployment)],
        ["enabledForDiskEncryption", isOff(held.enabledForDiskEncryption)],
        ["enabledForTemplateDeployment", isOff(held.enabledForTemplateDeployment)],
        ["createMode", held.createMode === undefined || held.createMode === "default" || held.createMode === "recover"],
    ] as const;
    return holds.filter(([, ok]) => !ok).map(([name]) => name);
};
