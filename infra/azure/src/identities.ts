/** The resource group that holds the product's service identities, apart from every organization's. */
export const serviceIdentitiesResourceGroup = "rg-repo-sandbox-service-identities";

/** The identity of each of the product's services. */
export const identityNames = {
    provisioner: "id-repo-sandbox-provisioner",
    broker: "id-repo-sandbox-broker",
    orchestrator: "id-repo-sandbox-orchestrator",
    /** Who publishes a release: it may push to the application registry and nothing else in Azure. */
    release: "id-repo-sandbox-release",
} as const;

/** The environments the installer runs for. */
export const applicationEnvironments = ["development", "production"] as const;
export type ApplicationEnvironment = (typeof applicationEnvironments)[number];

/**
 * The tags every resource the platform owns carries, as the guard rails require of any resource.
 * @param environment the application environment the identities and roles are installed for
 * @returns the tags
 */
export const platformTagsOf = (environment: ApplicationEnvironment) => ({
    environment,
    application: "repo-sandbox",
    owner: "platform",
    "managed-by": "repo-sandbox-installer",
});
