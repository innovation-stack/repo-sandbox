import { subnetPrefixLengths } from "@repo-sandbox/azure/organization-network";
import { parsePrincipal, principalTypesAllowedIn } from "@repo-sandbox/azure/principal";
import { ApplicationSettingInvalid } from "@repo-sandbox/domain/application-setting/errors";
import { ApplicationEnvironment } from "@repo-sandbox/domain/application-setting/model";
import { Config, Effect, Schema } from "effect";
import type { AzureProviderSettings } from "./providers/azure/azure-provider";

/**
 * The environment the provisioner runs in, from `APP_ENVIRONMENT`. A missing or malformed value stops the start with the
 * setting's name and what to do, never the value, which is not echoed.
 */
export const applicationEnvironment = Effect.gen(function* () {
    return yield* Config.schema(ApplicationEnvironment, "APP_ENVIRONMENT");
}).pipe(
    Effect.mapError(
        () =>
            new ApplicationSettingInvalid({
                setting: "APP_ENVIRONMENT",
                fix: "set it to development or production; .env.example says what it is for",
            }),
    ),
);

/** The providers the provisioner can be started with: the Azure one makes real resources, the in-memory one makes none. */
const ProvisionerProvider = Schema.Literals(["azure", "in-memory"]);

/**
 * The provider that prepares and removes organizations, from `PROVISIONER_PROVIDER`, whatever the environment: the
 * environment names the Azure settings, never the provider, so every environment runs the same code. A missing or
 * malformed value stops the start with the setting's name and what to do, never the value.
 */
export const provisionerProvider = Effect.gen(function* () {
    return yield* Config.schema(ProvisionerProvider, "PROVISIONER_PROVIDER");
}).pipe(
    Effect.mapError(
        () =>
            new ApplicationSettingInvalid({
                setting: "PROVISIONER_PROVIDER",
                fix: "set it to azure or in-memory; .env.example says what each is for",
            }),
    ),
);

/** The Azure provider needs a subscription the installer ran in, and `AZURE_SUBSCRIPTION_ID` names it; it is missing. */
export class SubscriptionNotNamed extends Schema.TaggedError<SubscriptionNotNamed>()("SubscriptionNotNamed", {}) {}

/** A setting the Azure provider needs is missing or malformed. It names the setting and what to do, never the value, which may be an identity. */
class AzureSettingInvalid extends Schema.TaggedError<AzureSettingInvalid>()("AzureSettingInvalid", {
    setting: Schema.String,
    fix: Schema.String,
}) {}

const azureSetting = <A>(setting: string, fix: string, config: Config.Config<A>) =>
    config.pipe(Effect.mapError(() => new AzureSettingInvalid({ setting, fix })));

/**
 * A role's recipient from its setting, written `ServicePrincipal:<id>`, or `User:<id>` in development only.
 * @param setting the setting's name
 * @param whom who the principal is, for the fix
 * @param environment the environment the provisioner runs in
 * @returns the principal, or `AzureSettingInvalid` naming the setting when it is missing, malformed or of a kind the environment does not allow
 */
const principalSetting = (setting: string, whom: string, environment: typeof ApplicationEnvironment.Type) =>
    Effect.gen(function* () {
        const fix = `name ${whom} as ServicePrincipal:<id>, or as User:<id> in development only`;
        const text = yield* azureSetting(setting, fix, Config.NonEmptyString(setting));
        const principal = parsePrincipal(text);
        if (principal === undefined || !principalTypesAllowedIn(environment).includes(principal.type)) {
            return yield* new AzureSettingInvalid({ setting, fix });
        }
        return principal;
    });

/**
 * What the Azure provider is started with, whatever the environment: the directory and the principals that receive the roles, the addresses the
 * broker calls from, the region's sandbox core quota and how large each organization's subnet is. The provisioner signs in as
 * itself, so the two principals are the broker's and the orchestrator's: identities the installer made, or in development the developer's own account.
 * @param subscriptionId the subscription the installer ran in
 * @param environment the environment the provisioner runs in
 * @returns the settings, or `AzureSettingInvalid` naming the first that is missing or malformed
 */
export const azureProviderSettings = Effect.fn("Settings.azureProvider")(function* (
    subscriptionId: string,
    environment: typeof ApplicationEnvironment.Type,
) {
    const tenantId = yield* azureSetting(
        "AZURE_TENANT_ID",
        "name the directory the secret stores' roles are checked in",
        Config.NonEmptyString("AZURE_TENANT_ID"),
    );
    const addresses = yield* azureSetting(
        "AZURE_BROKER_ADDRESSES",
        "list the addresses the broker calls from, separated by commas",
        Config.NonEmptyString("AZURE_BROKER_ADDRESSES"),
    );
    const brokerAddresses = addresses
        .split(",")
        .map((address) => address.trim())
        .filter((address) => address !== "");
    if (brokerAddresses.length === 0) {
        return yield* new AzureSettingInvalid({
            setting: "AZURE_BROKER_ADDRESSES",
            fix: "list the addresses the broker calls from, separated by commas",
        });
    }
    const broker = yield* principalSetting(
        "AZURE_BROKER_PRINCIPAL",
        "the broker, which receives the keys role",
        environment,
    );
    const orchestrator = yield* principalSetting(
        "AZURE_ORCHESTRATOR_PRINCIPAL",
        "the orchestrator, which receives the sandboxes role",
        environment,
    );
    const regionCoreQuota = yield* azureSetting(
        "AZURE_SANDBOX_REGION_CORE_QUOTA",
        "set the region's sandbox core quota, a whole number above zero",
        Config.Int("AZURE_SANDBOX_REGION_CORE_QUOTA"),
    );
    if (regionCoreQuota < 1) {
        return yield* new AzureSettingInvalid({
            setting: "AZURE_SANDBOX_REGION_CORE_QUOTA",
            fix: "set the region's sandbox core quota, a whole number above zero",
        });
    }
    const subnetFix = `set it to a whole number from ${String(subnetPrefixLengths.shortest)} to ${String(subnetPrefixLengths.longest)}: the leading bits of an organization's subnet, a larger number being a smaller subnet`;
    const subnetPrefixLength = yield* azureSetting(
        "AZURE_ORGANIZATION_SUBNET_PREFIX_LENGTH",
        subnetFix,
        Config.Int("AZURE_ORGANIZATION_SUBNET_PREFIX_LENGTH").pipe(Config.withDefault(subnetPrefixLengths.default)),
    );
    if (subnetPrefixLength < subnetPrefixLengths.shortest || subnetPrefixLength > subnetPrefixLengths.longest) {
        return yield* new AzureSettingInvalid({ setting: "AZURE_ORGANIZATION_SUBNET_PREFIX_LENGTH", fix: subnetFix });
    }
    return {
        subscriptionId,
        tenantId,
        environment,
        brokerAddresses,
        broker,
        orchestrator,
        regionCoreQuota,
        subnetPrefixLength,
    } satisfies AzureProviderSettings;
});
