import { CodeHosts } from "@repo-sandbox/code-host/code-hosts";
import { AuditLogRepositoryDb } from "@repo-sandbox/db/audit-log/repository";
import { Db } from "@repo-sandbox/db/client";
import {
    CloudResourceRepositoryDb,
    OrganizationConfigurationsDb,
    OrganizationDirectoryDb,
} from "@repo-sandbox/db/organization/repository";
import { ChosenRepositoryRepositoryDb } from "@repo-sandbox/db/project/chosen-repository-repository";
import { ExclusionRepositoryDb } from "@repo-sandbox/db/project/exclusion-repository";
import { ProjectRepositoryDb } from "@repo-sandbox/db/project/repository";
import { DiskImagesDb } from "@repo-sandbox/db/release/repository";
import { RunRepositoryDb } from "@repo-sandbox/db/run/repository";
import { azureSandboxes } from "@repo-sandbox/sandbox/azure-sandboxes";
import { azureVaults } from "@repo-sandbox/vault/azure-vaults";
import { BunFileSystem, BunHttpServer, BunRuntime } from "@effect/platform-bun";
import { Config, Console, Duration, Effect, Layer } from "effect";
import { HttpMiddleware, HttpRouter } from "effect/http";
import { checkModelIsReachable } from "./features/broker/operations";
import { prepareRunsEvery } from "./features/broker/prepare-runs";
import { runActionsEvery } from "./features/broker/run-actions";
import { FileLog } from "./file-log";
import { BrokerRoutes } from "./server";
import { sandboxProvider, secretStoreProvider } from "./settings";

// The composition root: the only place live layers are provided. Configuration comes from the environment through
// Effect Config (BROKER_PORT, DATABASE_URL, SANDBOX_PROVIDER, SECRET_STORE_PROVIDER, LOG_DIR, APPLICATION_VAULT_ADDRESS, the
// MODEL_* settings, and the settings of the providers named: AZURE_CLIENT_ID and ORCHESTRATOR_CLIENT_ID for Azure's); Bun
// runs with --no-env-file, so nothing loads by accident.

const Storage = Layer.unwrap(
    Effect.gen(function* () {
        const url = yield* Config.Redacted("DATABASE_URL");
        // The project stores record their entries through the audit log, so one layer feeds them all.
        return Layer.mergeAll(
            ProjectRepositoryDb,
            ChosenRepositoryRepositoryDb,
            ExclusionRepositoryDb,
            RunRepositoryDb,
            CloudResourceRepositoryDb,
            OrganizationConfigurationsDb,
            OrganizationDirectoryDb,
            DiskImagesDb,
        ).pipe(Layer.provideMerge(AuditLogRepositoryDb), Layer.provide(Db.layerFrom({ url })));
    }),
);

// The providers' own settings are read only by the one named. Azure's sandboxes are reached as the Run orchestrator, whose
// identity holds the Sandboxes role; the broker's own identity holds the keys role.
// A provider added to the settings without a layer here fails to compile.
const secretStores = { azure: azureVaults };
const sandboxes = { azure: azureSandboxes };

// How long a pass of the loop that prepares the waiting runs waits for the next. The runs table is the queue and the poll is
// how the broker learns of work, and the first pass after a start takes up the runs a stopped broker left half prepared.
// The broker runs as one copy, so no two passes take the same run.
const prepareInterval = Duration.seconds(5);

// How long a pass of the loop that starts ready runs and checks running ones waits for the next. A check is one short
// command in the sandbox, and six unanswered ones in a row call a program dead, so a dead program shows as failed after
// about a minute. The broker runs as one copy, so the count of unanswered checks kept in memory is the only one.
const runInterval = Duration.seconds(10);

// Both providers are named and built, reading their own settings, before the model is checked through the secret store
// named; so a missing or unknown provider, a malformed setting of one, a broker without its model setting or without the
// model's key in the application vault stops at the start, naming the setting or the secret and never a value, and opens
// no port.
// The framework's request log and span record the address, which holds a repository's name and a search's text.
const Running = Layer.unwrap(
    Effect.gen(function* () {
        const secretStore = yield* secretStoreProvider;
        const sandbox = yield* sandboxProvider;
        yield* checkModelIsReachable.pipe(Effect.provide([secretStores[secretStore], sandboxes[sandbox]]));
        const PreparingRuns = Layer.effectDiscard(prepareRunsEvery(prepareInterval).pipe(Effect.forkScoped));
        const RunningActions = Layer.effectDiscard(runActionsEvery(runInterval).pipe(Effect.forkScoped));
        return Layer.mergeAll(
            HttpRouter.serve(BrokerRoutes, { disableLogger: true }),
            PreparingRuns,
            RunningActions,
        ).pipe(
            Layer.provide([Storage, secretStores[secretStore], sandboxes[sandbox], CodeHosts.layer]),
            Layer.provide(
                BunHttpServer.layerConfig({ port: Config.Port("BROKER_PORT").pipe(Config.withDefault(4100)) }),
            ),
            Layer.provide(Layer.succeed(HttpMiddleware.TracerDisabledWhen)(() => true)),
            Layer.provide(FileLog("broker").pipe(Layer.provide(BunFileSystem.layer))),
        );
    }),
);

const stopped = (reason: string) =>
    Console.error(`Cannot start: ${reason}`).pipe(Effect.andThen(Effect.sync(() => (process.exitCode = 1))));

// The value given is never printed: a setting stops the start with its name and what to do, a secret with its name.
Layer.launch(Running).pipe(
    Effect.catchTag("ApplicationSettingInvalid", (invalid) =>
        stopped(`${invalid.setting} is missing or malformed: ${invalid.fix}`),
    ),
    Effect.catchTag("SecretNotFound", (missing) => stopped(missing.message)),
    Effect.catchTag("VaultUnavailable", (unavailable) => stopped(unavailable.message)),
    BunRuntime.runMain,
);
