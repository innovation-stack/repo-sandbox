import { BunFileSystem, BunHttpServer, BunRuntime } from "@effect/platform-bun";
import { AuditLogRepositoryDb } from "@repo-sandbox/db/audit-log/repository";
import { Db } from "@repo-sandbox/db/client";
import { OrganizationDirectoryDb } from "@repo-sandbox/db/organization/repository";
import { ChosenRepositoryRepositoryDb } from "@repo-sandbox/db/project/chosen-repository-repository";
import { ExclusionRepositoryDb } from "@repo-sandbox/db/project/exclusion-repository";
import { ProjectRepositoryDb } from "@repo-sandbox/db/project/repository";
import { Config, Console, Effect, Layer } from "effect";
import { FetchHttpClient, HttpRouter } from "effect/http";
import { CodeHostBrokerHttp } from "./code-host-broker";
import { FileLog } from "./file-log";
import { resumeDeletions } from "./shared/deletion";
import { ApiRoutes, Observability, requestRecord } from "./server";
import { applicationEnvironment } from "./settings";

// The composition root: the only place live layers are provided. Configuration comes from the environment through
// Effect Config (APP_ENVIRONMENT, PORT, DATABASE_URL, BROKER_URL, OTEL_*, LOG_TO_CONSOLE, LOG_DIR); Bun runs with --no-env-file, so nothing loads by accident.

const Storage = Layer.unwrap(
    Effect.gen(function* () {
        const url = yield* Config.Redacted("DATABASE_URL");
        // The project, organization, exclusion and chosen repository stores record their entries through the audit log, so one layer feeds all of them.
        return Layer.mergeAll(
            ProjectRepositoryDb,
            OrganizationDirectoryDb,
            ExclusionRepositoryDb,
            ChosenRepositoryRepositoryDb,
        ).pipe(Layer.provideMerge(AuditLogRepositoryDb), Layer.provide(Db.layerFrom({ url })));
    }),
);

// The broker, the only reader of project secrets: where it listens, read once here.
const Broker = Layer.unwrap(
    Effect.gen(function* () {
        const url = yield* Config.String("BROKER_URL").pipe(Config.withDefault("http://localhost:4100"));
        return CodeHostBrokerHttp(url);
    }),
).pipe(Layer.provide(FetchHttpClient.layer));

const Logging = FileLog("http-server").pipe(Layer.provide(BunFileSystem.layer), Layer.provideMerge(Observability));

// `requestRecord` replaces the framework's request log, which writes the address a person sent.
const HttpLive = HttpRouter.serve(ApiRoutes, {
    disableLogger: true,
    middleware: requestRecord,
}).pipe(
    Layer.provide([Storage, Broker]),
    Layer.provide(BunHttpServer.layerConfig({ port: Config.Port("PORT").pipe(Config.withDefault(4000)) })),
    Layer.provide(Logging),
);

// A deletion under way when the server last stopped is carried on once this server is up, so no project stays deleting
// for ever because of a restart. It runs beside the server and ends by itself.
const ResumedDeletions = Layer.effectDiscard(Effect.forkScoped(resumeDeletions)).pipe(
    Layer.provide([Storage, Broker]),
    Layer.provide(Logging),
);

// The settings are read before anything is built, so a missing or malformed one stops the start with its name and what
// to do, and nothing else: no port is opened and no deletion is resumed.
const Running = Layer.unwrap(
    Effect.gen(function* () {
        const environment = yield* applicationEnvironment;
        yield* Effect.log("Starting").pipe(Effect.annotateLogs({ "app.environment": environment }));
        return Layer.merge(HttpLive, ResumedDeletions);
    }),
);

Layer.launch(Running).pipe(
    Effect.catchTag("ApplicationSettingInvalid", (invalid) =>
        Console.error(`Cannot start: ${invalid.setting} is missing or malformed: ${invalid.fix}`).pipe(
            Effect.andThen(Effect.sync(() => (process.exitCode = 1))),
        ),
    ),
    BunRuntime.runMain,
);
