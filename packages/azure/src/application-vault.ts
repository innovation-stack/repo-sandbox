import { createHash } from "node:crypto";

/**
 * @definition Application vault: the secret store of the application itself, which holds secrets of RepoSandbox's and none
 * of a customer's; not an organization's secret store.
 *
 * The installer creates it and gives the broker's identity read access to its secrets and to nothing else.
 */
export const applicationVault = {
    /** The resource group that holds it, apart from the services' identities, the releases and every organization's. */
    resourceGroup: "rg-repo-sandbox-application",
    /** The Key Vault API version the installer reads and writes it at. */
    apiVersion: "2024-11-01",
    /** Azure's built-in Key Vault Secrets User role, which may read a secret's value and nothing else; the broker holds it. */
    secretsUserRoleId: "4633458b-17de-408a-b874-0445c86b69e6",
} as const;

/**
 * The application vault's name in one subscription. A vault's name is unique across all of Azure and at most 24
 * characters, so it holds 64 bits of the subscription id's hash, and only lowercase letters, digits and single dashes.
 * @param subscriptionId the subscription the installer ran in
 * @returns the vault's name
 */
export const applicationVaultNameOf = (subscriptionId: string) =>
    `kv-app-${createHash("sha256").update(subscriptionId.toLowerCase()).digest("hex").slice(0, 16)}`;

/**
 * Where the application vault is reached, as the broker is told it.
 * @param subscriptionId the subscription the installer ran in
 * @returns the vault's address
 */
export const applicationVaultAddressOf = (subscriptionId: string) =>
    `https://${applicationVaultNameOf(subscriptionId)}.vault.azure.net/`;

/**
 * Where the application vault is in Azure, as its resource id.
 * @param subscriptionId the subscription the installer ran in
 * @returns the vault's resource id
 */
export const applicationVaultIdOf = (subscriptionId: string) =>
    `/subscriptions/${subscriptionId}/resourceGroups/${applicationVault.resourceGroup}/providers/Microsoft.KeyVault/vaults/${applicationVaultNameOf(subscriptionId)}`;
