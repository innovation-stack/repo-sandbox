import { createHash } from "node:crypto";

/**
 * The built-in Azure roles no grant to a workload may carry, by name, with their fixed ids: they let it change who can
 * do what, or reach every secret.
 */
export const refusedRoles = {
    Owner: "8e3af657-a8ff-443c-a75c-2fe8c4bcb635",
    Contributor: "b24988ac-6180-42a0-ab88-20f7382dd24c",
    "User Access Administrator": "18d7d88d-d35e-4fb5-a5c3-7773c20a72d9",
    "Key Vault Administrator": "00482a5a-887f-4fb3-b363-3b7fe8e74483",
} as const satisfies Record<string, string>;

/**
 * Azure's own role that reads, writes and deletes the blobs of the container it is given on. It is the only role a file
 * store's container receives, and only its own sandbox group's identity holds it, at the container and nowhere wider.
 */
export const storageBlobDataContributor = {
    name: "Storage Blob Data Contributor",
    id: "ba92f5b4-2d11-453d-a403-e96b0029c9fe",
} as const;

/**
 * A UUID that is the same for the same parts every time (name-based, from SHA-1, as UUID v5 does), so a role or a
 * grant keeps its id across runs and is never made twice.
 * @param parts what identifies it
 * @returns a UUID string
 */
const stableUuid = (...parts: readonly string[]) => {
    const hex = createHash("sha1").update(parts.join("|")).digest("hex");
    const variant = ((Number.parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};

/** The roles of the services' own identities: the installer creates each, and the provisioner grants it. */
export const serviceRoles = {
    provisioning: { name: "RepoSandbox Provisioner", id: stableUuid("repo-sandbox", "role", "provisioning") },
    keys: { name: "RepoSandbox Keys", id: stableUuid("repo-sandbox", "role", "keys") },
    sandboxes: { name: "RepoSandbox Sandboxes", id: stableUuid("repo-sandbox", "role", "sandboxes") },
    /**
     * Holds only the right to write and delete a role assignment. The installer gives it to the provisioner at the file
     * stores' resource group alone, with a condition that admits only the blob data role to a workload identity, so Azure
     * itself refuses the blob data role anywhere outside that group.
     */
    fileStoreGrant: { name: "RepoSandbox File Store Grant", id: stableUuid("repo-sandbox", "role", "file-store-grant") },
} as const satisfies Record<string, { readonly name: string; readonly id: string }>;

/**
 * The name a role assignment has, the same for the same scope, principal and role, so assigning twice changes nothing.
 * @param scope where the role applies
 * @param principalId the identity that receives it
 * @param roleId the role's id
 * @returns a UUID string
 */
export const assignmentNameOf = (scope: string, principalId: string, roleId: string) =>
    stableUuid(scope.toLowerCase(), principalId.toLowerCase(), roleId.toLowerCase());

/**
 * What the keys role lets its holder do with a secret, and nothing else: read it, write it, delete it, and disable a
 * version of it, which is how a replaced secret's earlier versions stop being readable. It lists, purges and recovers
 * nothing, and holds no management action.
 */
export const keysRoleDataActions = [
    "Microsoft.KeyVault/vaults/secrets/getSecret/action",
    "Microsoft.KeyVault/vaults/secrets/setSecret/action",
    "Microsoft.KeyVault/vaults/secrets/delete",
    "Microsoft.KeyVault/vaults/secrets/update/action",
] as const;
