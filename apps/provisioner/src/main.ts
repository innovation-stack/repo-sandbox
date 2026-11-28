import { BunFileSystem, BunRuntime } from "@effect/platform-bun";
import { AuditLogRepositoryDb } from "@repo-sandbox/db/audit-log/repository";
import { Db } from "@repo-sandbox/db/client";
import {
    CloudResourceRepositoryDb,
    OrganizationConfigurationsDb,
    OrganizationDirectoryDb,
} from "@repo-sandbox/db/organization/repository";
import { ProvisionerLockDb } from "@repo-sandbox/db/provisioner-lock";
import { DiskImagesDb, LatestReleaseDb } from "@repo-sandbox/db/release/repository";
import { OrganizationProvisioner, ProvisionerLock } from "@repo-sandbox/domain/organization/ports";
import { Config, Console, Duration, Effect, Layer, Schedule } from "effect";
import { FetchHttpClient } from "effect/http";
import { Otlp, OtlpSerialization } from "effect/observability";
import { AzureProvisioner } from "./azure-provisioning";
import { FileLog } from "./file-log";
import { makeInMemoryProvider } from "./providers/in-memory-provider";
import { makeProvisioning } from "./provisioning";
import { applicationEnvironment, provisionerProvider } from "./settings";
import { nameOnly, QueryTextOff } from "./tracer-filter";

// The composition root: the only place live layers are provided. Configuration comes from the environment through Effect
// Config (APP_ENVIRONMENT, PROVISIONER_PROVIDER, DATABASE_URL, PROVISIONER_POLL_INTERVAL, PROVISIONER_CONCURRENCY, OTEL_*, LOG_TO_CONSOLE, LOG_DIR; with
// the Azure provider also AZURE_SUBSCRIPTION_ID, AZURE_TENANT_ID, AZURE_BROKER_ADDRESSES,
// AZURE_BROKER_PRINCIPAL, AZURE_ORCHESTRATOR_PRINCIPAL, AZURE_SANDBOX_REGION_CORE_QUOTA, and optionally
// AZURE_ORGANIZATION_SUBNET_PREFIX_LENGTH); Bun runs with --no-env-file, so nothing loads by accident. The process
// opens no port, so nothing outside can connect to it.

// The setting PROVISIONER_PROVIDER names the provider, in every environment, so no environment runs other code than
// another. The in-memory provider touches no Azure, and its addresses cannot be taken for a real one: the tests and the
// acceptance run name it. The Azure provider makes real resources from the Azure settings the environment names, and the
// service roles check runs here, before anything starts, and again before each preparation and each request to remove: the provisioner never
// installs the roles itself, so a subscription the installer has not run in stops the start, and an organization fails
// as misconfigured.
const Provider = Layer.unwrap(
    Effect.gen(function* () {
        const provider = yield* provisionerProvider;
        return provider === "in-memory"
            ? Layer.succeed(OrganizationProvisioner, makeInMemoryProvider().provisioner)
            : AzureProvisioner;
    }),
);

const Storage = Layer.unwrap(
    Effect.gen(function* () {
        const url = yield* Config.Redacted("DATABASE_URL");
        // The organization store records its entries through the audit log, so one layer feeds both.
        return Layer.mergeAll(
            OrganizationDirectoryDb,
            CloudResourceRepositoryDb,
            OrganizationConfigurationsDb,
            ProvisionerLockDb,
            LatestReleaseDb,
            DiskImagesDb,
        ).pipe(Layer.provideMerge(AuditLogRepositoryDb), Layer.provide(Db.layerFrom({ url })));
    }),
);

// Traces, logs and metrics over OTLP/HTTP from the standard OTEL_* environment; a signal exports only when its endpoint is
// set, so tests and CI export nothing. `LOG_TO_CONSOLE=false` keeps logs off stdout where the platform also collects it.
// The database driver writes each statement's SQL text on its span, so `QueryTextOff` drops it and reduces a failed span to
// the failure's name: a span carries ids and counts, never a command or output.
const Observability = Layer.unwrap(
    Effect.gen(function* () {
        const environment = yield* applicationEnvironment;
        const toConsole = yield* Config.Boolean("LOG_TO_CONSOLE").pipe(Config.withDefault(true));
        return QueryTextOff.pipe(
            Layer.provideMerge(
                Otlp.layerFromConfig({
                    resource: {
                        serviceName: "repo-sandbox-provisioner",
                        attributes: { "deployment.environment.name": environment },
                    },
                    loggerMergeWithExisting: toConsole,
                }),
            ),
        );
    }),
).pipe(Layer.provide([OtlpSerialization.layerProtobuf, FetchHttpClient.layer]));

// The Azure provider reads an organization's limits through the storage, so the storage is provided to it.
const Live = Provider.pipe(
    Layer.provideMerge(Storage),
    Layer.provideMerge(
        FileLog("provisioner").pipe(Layer.provide(BunFileSystem.layer), Layer.provideMerge(Observability)),
    ),
);

// How long a pass waits for the next: an organization created while it runs is taken up within this time. The table is the
// queue and the poll is how the provisioner learns of work: a notification (Redis, LISTEN/NOTIFY, a bus) could only hasten
// the pickup, which the poll would still be needed to repair after a missed one. If Azure's read limits ever bind for
// removals, its resource group deletion event delivered to a queue is the way to hear a removal ended sooner.
const pollInterval = Config.Duration("PROVISIONER_POLL_INTERVAL").pipe(Config.withDefault(Duration.seconds(5)));

// How many organizations are prepared at once. One keeps the order of arrival; more needs the sandbox core quota of the
// region to allow that many sandbox groups being made together.
const preparationConcurrency = Config.Int("PROVISIONER_CONCURRENCY").pipe(Config.withDefault(1));

const run = Effect.gen(function* () {
    const lock = yield* ProvisionerLock;
    // Held until the process ends, which lets it go; a second provisioner is refused here, before it prepares anything.
    yield* lock.acquire;
    const every = yield* pollInterval;
    const { pass } = yield* makeProvisioning(undefined, yield* preparationConcurrency);
    // Starting again after a crash is the first pass: every organization still preparing is prepared and every one still
    // deleting is asked about again, each from the first step not yet kept. A pass waits for no preparation and no
    // removal, so it ends within seconds and the next starts after the interval.
    yield* pass.pipe(Effect.repeat(Schedule.spaced(every)));
}).pipe(
    Effect.catchTag("ProvisionerAlreadyRunning", () => Effect.log("Another provisioner is running: stopping")),
    Effect.scoped,
);

// A setting that is missing or malformed stops the start with its name and what to do, and nothing else.
const settingInvalid = (setting: { readonly setting: string; readonly fix: string }) =>
    Console.error(`Cannot start: ${setting.setting} is missing or malformed: ${setting.fix}`).pipe(
        Effect.andThen(Effect.sync(() => (process.exitCode = 1))),
    );

// The installer has not run, or the subscription is not named: the start stops with one plain line and nothing else.
const identitiesAndRolesNotReady = (message: string) =>
    Console.error(`Cannot start: ${message}`).pipe(Effect.andThen(Effect.sync(() => (process.exitCode = 1))));

// `runMain` prints the cause of a failed run: only the failure's name may reach it.
run.pipe(
    Effect.provide(Live),
    Effect.catchTag("ApplicationSettingInvalid", settingInvalid),
    Effect.catchTag("ServiceRolesNotInstalled", () =>
        identitiesAndRolesNotReady(
            "the Azure identities and roles are not installed: the installer has not run in this subscription",
        ),
    ),
    Effect.catchTag("ServiceRolePermissionMissing", (missing) =>
        identitiesAndRolesNotReady(
            `the provisioner's role lacks the permission ${missing.permission}: run the installer again in this subscription`,
        ),
    ),
    Effect.catchTag("AzureCallFailed", () =>
        identitiesAndRolesNotReady(
            "the Azure identities and roles could not be checked: Azure did not allow or answer the check",
        ),
    ),
    Effect.catchTag("AzureSettingInvalid", settingInvalid),
    Effect.catchTag("SubscriptionNotNamed", () =>
        identitiesAndRolesNotReady("AZURE_SUBSCRIPTION_ID is missing: name the subscription the installer ran in"),
    ),
    Effect.catchCause((cause) => Effect.failCause(nameOnly(cause))),
    BunRuntime.runMain,
);
