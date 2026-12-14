import { createHash } from "node:crypto";
import { Effect, Schema } from "effect";

/** The id is not an organization id, which is a lowercase UUID, so no name is made from it. */
export class OrganizationIdInvalid extends Schema.TaggedError<OrganizationIdInvalid>()("OrganizationIdInvalid", {}) {}

/** What an organization's Azure resources are called. */
export type OrganizationNames = {
    /** The resource group that holds everything of the organization, so it is removed whole. */
    readonly resourceGroup: string;
    /** The secret store: at most 24 characters, Key Vault's limit. */
    readonly secretStore: string;
    readonly sandboxGroup: string;
    /** The organization's registry: lowercase letters and digits only, at most 50 characters, and unique across all of Azure. */
    readonly registry: string;
    /** The organization's own audit workspace, where its secret store logs each read and write: at most 63 characters. */
    readonly auditWorkspace: string;
    /** The organization's own virtual network, which holds its one subnet. */
    readonly virtualNetwork: string;
    /** The organization's one subnet, delegated to the sandbox service: the same name in every network, since each is the organization's alone. */
    readonly subnet: string;
    /** The sandbox group's connection to the subnet: letters, digits and dashes only, as a sandbox's create names it. */
    readonly networkConnection: string;
    /** The file store's storage account: lowercase letters and digits only, at most 24 characters, unique across all of Azure. */
    readonly fileStore: string;
    /** The sandbox group's volume of the file store's container: letters, digits and dashes only, as a sandbox's create names it. */
    readonly fileStoreVolume: string;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * The names of an organization's resources, made from its id alone. The resource group's name holds the whole id, so no
 * two organizations share it; the others hold 84 bits of the id's hash (21 hexadecimal digits), as Key Vault's length limit leaves no room for
 * more, except the file store's account, which holds 88 bits (22 digits) within its 24 characters.
 * @param organizationId the organization's id
 * @returns each resource's name, or `OrganizationIdInvalid` when the text is not an id
 */
export const namesOf = Effect.fn("ResourceNames.namesOf")(function* (organizationId: string) {
    if (!uuid.test(organizationId)) {
        return yield* new OrganizationIdInvalid();
    }
    const digest = createHash("sha256").update(organizationId).digest("hex");
    return {
        resourceGroup: `rg-repo-sandbox-${organizationId}`,
        secretStore: `kv-${digest.slice(0, 21)}`,
        sandboxGroup: `sg-${digest.slice(0, 21)}`,
        registry: `cr${digest.slice(0, 21)}`,
        auditWorkspace: `log-${digest.slice(0, 21)}`,
        virtualNetwork: `vnet-${digest.slice(0, 21)}`,
        subnet: "snet-sandboxes",
        networkConnection: `nc-${digest.slice(0, 21)}`,
        fileStore: `st${digest.slice(0, 22)}`,
        fileStoreVolume: `vol-${digest.slice(0, 21)}`,
    } satisfies OrganizationNames;
});
