import { AuthorizationManagementClient } from "@azure/arm-authorization";
import { ManagedServiceIdentityClient } from "@azure/arm-msi";
import { ResourceManagementClient } from "@azure/arm-resources";
import type { TokenCredential } from "@azure/identity";

/** The few calls the installer makes of Azure's management clients; the libraries' own clients satisfy them, and a test stubs them. */
export type InstallerClients = {
    readonly providers: Pick<ResourceManagementClient["providers"], "get" | "register">;
    readonly resourceGroups: Pick<ResourceManagementClient["resourceGroups"], "checkExistence" | "createOrUpdate">;
    readonly resources: Pick<ResourceManagementClient["resources"], "getById" | "createOrUpdateById">;
    readonly identities: Pick<ManagedServiceIdentityClient["userAssignedIdentities"], "get" | "createOrUpdate">;
    readonly federatedCredentials: Pick<
        ManagedServiceIdentityClient["federatedIdentityCredentials"],
        "get" | "createOrUpdate"
    >;
    readonly roleDefinitions: Pick<AuthorizationManagementClient["roleDefinitions"], "get" | "createOrUpdate">;
    readonly roleAssignments: Pick<AuthorizationManagementClient["roleAssignments"], "get" | "create">;
};

/**
 * Azure's management clients for one subscription. They reach Azure's management service only: no directory, so no
 * Microsoft Graph call.
 * @param credential who the installer is
 * @param subscriptionId the subscription to install in
 * @returns the clients the installer uses
 */
export const makeInstallerClients = (credential: TokenCredential, subscriptionId: string): InstallerClients => {
    const resources = new ResourceManagementClient(credential, subscriptionId);
    const identities = new ManagedServiceIdentityClient(credential, subscriptionId);
    const authorization = new AuthorizationManagementClient(credential, subscriptionId);
    return {
        providers: resources.providers,
        resourceGroups: resources.resourceGroups,
        resources: resources.resources,
        identities: identities.userAssignedIdentities,
        federatedCredentials: identities.federatedIdentityCredentials,
        roleDefinitions: authorization.roleDefinitions,
        roleAssignments: authorization.roleAssignments,
    };
};
