import { applicationRegistry } from "./application-registry";
import type { OrganizationNames } from "./resource-names";

/**
 * What an organization's registry is, made the same way every time: Basic tier, with neither its admin account nor
 * anonymous pull, as the application registry is, since a token scoped to one repository needs nothing more. It holds
 * the one repository the application registry holds, so a release is the same name in both.
 */
export const organizationRegistry = {
    /** The kind of Azure resource it is, as Azure's own list of where each kind is offered names it. */
    resourceType: "Microsoft.ContainerRegistry/registries",
    apiVersion: applicationRegistry.apiVersion,
    sku: { name: "Basic" },
    properties: { adminUserEnabled: false, anonymousPullEnabled: false },
    repository: applicationRegistry.repository,
    /** The name of the pull token and of the scope map that limits it; fixed, so a token a crash left is the next attempt's to replace and remove. */
    pullTokenName: "repo-sandbox-pull",
    /** How long a pull token's password lives at most, in minutes: a margin over the disk image's creation, for a token that outlives a crash. */
    pullTokenLifetimeMinutes: 60,
} as const;

/**
 * Where an organization's registry is, as its resource id.
 * @param subscriptionId the subscription the provisioner works in
 * @param names the organization's names
 * @returns the registry's resource id
 */
export const organizationRegistryIdOf = (
    subscriptionId: string,
    names: Pick<OrganizationNames, "resourceGroup" | "registry">,
) =>
    `/subscriptions/${subscriptionId}/resourceGroups/${names.resourceGroup}/providers/${organizationRegistry.resourceType}/${names.registry}`;

/**
 * Where an image in an organization's registry is pulled from.
 * @param names the organization's names
 * @returns the registry's login server
 */
export const organizationRegistryServerOf = (names: Pick<OrganizationNames, "registry">) =>
    `${names.registry}.azurecr.io`;

/**
 * What a pull token may do, as a scope map spells it: read the content of the one repository, and nothing else.
 * @param repository the repository
 * @returns the scope map's actions
 */
export const pullActionsOf = (repository: string) => [`repositories/${repository}/content/read`];
