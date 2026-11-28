import { createHash } from "node:crypto";

/**
 * @definition Application registry: the one container registry of a RepoSandbox deployment that holds every release; not
 * an organization's own registry.
 *
 * The installer creates it and the release build publishes to it; nothing else names it.
 */
export const applicationRegistry = {
    /** The resource group that holds it, apart from the services' identities and from every organization's. */
    resourceGroup: "rg-repo-sandbox-releases",
    /** The container registry API version the installer reads and writes it at. */
    apiVersion: "2023-07-01",
    /** The one repository in it: every release of the run image is a version of it. */
    repository: "repo-sandbox-run",
    /** Azure's built-in AcrPush role, which may push and pull an image and nothing else; the release identity holds it. */
    pushRoleId: "8311e382-0749-4cb8-b61a-304f252e45ec",
    /** Azure's built-in AcrPull role, which may pull an image and nothing else; the provisioner holds it, to copy a release out. */
    pullRoleId: "7f951dda-4ed3-4680-a7ca-43fe172d538d",
} as const;

/**
 * The application registry's name in one subscription. A registry's name is unique across all of Azure, so it holds 80
 * bits of the subscription id's hash, and only lowercase letters and digits, as Azure requires.
 * @param subscriptionId the subscription the installer ran in
 * @returns the registry's name
 */
export const applicationRegistryNameOf = (subscriptionId: string) =>
    `crreposandbox${createHash("sha256").update(subscriptionId.toLowerCase()).digest("hex").slice(0, 20)}`;

/**
 * Where an image in the registry is pushed and pulled.
 * @param subscriptionId the subscription the installer ran in
 * @returns the registry's login server
 */
export const applicationRegistryServerOf = (subscriptionId: string) =>
    `${applicationRegistryNameOf(subscriptionId)}.azurecr.io`;

/**
 * Where the application registry is in Azure, as its resource id.
 * @param subscriptionId the subscription the installer ran in
 * @returns the registry's resource id
 */
export const applicationRegistryIdOf = (subscriptionId: string) =>
    `/subscriptions/${subscriptionId}/resourceGroups/${applicationRegistry.resourceGroup}/providers/Microsoft.ContainerRegistry/registries/${applicationRegistryNameOf(subscriptionId)}`;
