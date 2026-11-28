import { applicationVaultAddressOf } from "@repo-sandbox/azure/application-vault";
import { principalTypesAllowedIn } from "@repo-sandbox/azure/principal";
import { BunRuntime } from "@effect/platform-bun";
import { Config, Console, Effect } from "effect";
import { makeInstallerClients } from "./clients";
import { identityOf, objectIdOf } from "./credential";
import { applicationEnvironments } from "./identities";
import { install, InstallFailed } from "./install";

// The installer: `bun run azure:install-identities-and-roles` from the repository root. Its identity and subscription come from the
// environment (AZURE_SUBSCRIPTION_ID, AZURE_TENANT_ID, AZURE_BROKER_ADDRESSES, AZURE_CLIENT_ID, APP_ENVIRONMENT, AZURE_LOCATION, RELEASE_PUBLISHER_SUBJECT) and it never reads a line from
// anyone, so a deployment runs it unattended. On a developer's machine, with no AZURE_CLIENT_ID, it runs as their own
// `az login`, which then stands in for the broker, the orchestrator and the provisioner, and may push releases, but only when APP_ENVIRONMENT is "development". APP_ENVIRONMENT must be "development" or "production", and tags every resource. RELEASE_PUBLISHER_SUBJECT, set only where the release workflow publishes, is the subject of its GitHub token. AZURE_TENANT_ID is the directory and AZURE_BROKER_ADDRESSES the addresses, separated by commas, the application vault is made for. It prints counts, and the application vault's address, which the broker is told as APPLICATION_VAULT_ADDRESS.

const setting = (name: string) =>
    Config.String(name).pipe(
        Effect.mapError(() => new InstallFailed({ step: "settings", status: undefined, code: `${name} is missing` })),
    );

const settings = Effect.gen(function* () {
    return {
        subscriptionId: yield* setting("AZURE_SUBSCRIPTION_ID"),
        tenantId: yield* setting("AZURE_TENANT_ID"),
        brokerAddresses: (yield* setting("AZURE_BROKER_ADDRESSES"))
            .split(",")
            .map((address) => address.trim())
            .filter((address) => address !== ""),
        location: yield* Config.String("AZURE_LOCATION").pipe(Config.withDefault("swedencentral")),
        environment: yield* Config.String("APP_ENVIRONMENT").pipe(Config.option),
        clientId: yield* Config.String("AZURE_CLIENT_ID").pipe(Config.option),
        releasePublisher: yield* Config.String("RELEASE_PUBLISHER_SUBJECT").pipe(Config.option),
    };
}).pipe(
    Effect.mapError((failure) =>
        failure instanceof InstallFailed
            ? failure
            : new InstallFailed({ step: "settings", status: undefined, code: "a setting could not be read" }),
    ),
);

const run = Effect.gen(function* () {
    const {
        subscriptionId,
        tenantId,
        brokerAddresses,
        location,
        environment: named,
        clientId,
        releasePublisher,
    } = yield* settings;
    const environment = applicationEnvironments.find((each) => named._tag === "Some" && each === named.value);
    if (environment === undefined) {
        return yield* new InstallFailed({
            step: "settings",
            status: undefined,
            code: "APP_ENVIRONMENT is missing or unknown",
        });
    }
    const identity = identityOf(clientId._tag === "Some" ? clientId.value : undefined);
    const standIn =
        identity.kind === "developer" && principalTypesAllowedIn(environment).includes("User")
            ? { objectId: yield* Effect.promise(() => objectIdOf(identity.credential)) }
            : undefined;
    const changes = yield* install(makeInstallerClients(identity.credential, subscriptionId), {
        subscriptionId,
        location,
        environment,
        standIn,
        releasePublisher: releasePublisher._tag === "Some" ? releasePublisher.value : undefined,
        tenantId,
        brokerAddresses,
    });
    yield* Console.log(
        changes.length === 0
            ? "Azure identities and roles are installed: nothing changed"
            : `Azure identities and roles are installed: ${String(changes.length)} changes`,
    );
    yield* Console.log(`The application vault is at ${applicationVaultAddressOf(subscriptionId)}`);
}).pipe(
    Effect.catchTag("InstallFailed", (failure) =>
        Console.error(
            `Cannot install: ${failure.step} failed with ${String(failure.status ?? failure.code ?? "no answer")}`,
        ).pipe(Effect.andThen(Effect.sync(() => (process.exitCode = 1)))),
    ),
);

run.pipe(BunRuntime.runMain);
