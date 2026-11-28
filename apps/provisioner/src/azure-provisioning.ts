import { OrganizationConfigurations, OrganizationProvisioner } from "@repo-sandbox/domain/organization/ports";
import { Config, Effect, Layer } from "effect";
import { makeAzureProvider } from "./providers/azure/azure-provider";
import { makeAzureClients } from "./providers/azure/clients";
import { makeAzureDoor } from "./providers/azure/door";
import {
    behindServiceRolesCheck,
    checkedAsProvisioningFailure,
    makeServiceRolesCheck,
} from "./providers/azure/service-roles-check";
import { applicationEnvironment, azureProviderSettings, SubscriptionNotNamed } from "./settings";

// What another program needs to prepare and remove organizations exactly as the provisioner does: the Azure provider,
// behind the service roles check, and the passes that prepare, give a release to and remove organizations. The Azure live
// check runs these, so no copy of how an organization is made exists anywhere else.

/**
 * The Azure provider, made from the Azure settings the environment names, behind the service roles check, which runs
 * once here and again before each preparation and each request to remove; the roles are never installed here.
 * @returns the provisioner the domain asks for; fails naming the first setting missing or the first role missing
 */
export const AzureProvisioner = Layer.effect(
    OrganizationProvisioner,
    Effect.gen(function* () {
        const environment = yield* applicationEnvironment;
        const subscription = yield* Config.String("AZURE_SUBSCRIPTION_ID").pipe(
            Effect.mapError(() => new SubscriptionNotNamed()),
        );
        const settings = yield* azureProviderSettings(subscription, environment);
        const configurations = yield* OrganizationConfigurations;
        const door = makeAzureDoor(makeAzureClients(subscription));
        const check = makeServiceRolesCheck(door, subscription);
        yield* check();
        const { provisioner } = makeAzureProvider(door, configurations, settings, checkedAsProvisioningFailure(check));
        return behindServiceRolesCheck(provisioner, check);
    }),
);

export { provision } from "./provisioning";
