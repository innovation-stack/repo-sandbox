import { Db } from "@repo-sandbox/db/client";
import { ReleaseRepositoryDb } from "@repo-sandbox/db/release/repository";
import type { ReleaseAlreadyRecorded } from "@repo-sandbox/domain/release/errors";
import { ReleaseRepository } from "@repo-sandbox/domain/release/ports";
import type { StorageUnavailable } from "@repo-sandbox/domain/storage/errors";
import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Config, Console, DateTime, Effect, Layer } from "effect";
import { ReleaseStepFailed, type ReleaseRefused } from "./errors";
import { release, trial } from "./release";
import { makeReleaseTools } from "./tools";

// The one build command: `bun run release` from the repository root, by the release workflow or by an engineer at a
// clean checkout. It needs Docker, git and the Azure CLI signed in as an identity that may push to the application
// registry: the release identity in the workflow, or a developer's own `az login`, which the installer lets push in
// development. Configuration comes from the environment through Effect Config (AZURE_SUBSCRIPTION_ID, which names the
// registry, and DATABASE_URL, where the release is recorded); Bun runs with --no-env-file, so nothing loads by accident.
// It prints the version and the digest, and on a failure the step and a count, never a command, a path or an output.

const setting = (name: string) => () => new ReleaseStepFailed({ step: `read ${name}`, exitCode: undefined });

// The database is reached before anything is built, so one that cannot be reached stops the build with nothing published.
const Storage = Layer.unwrap(
    Effect.gen(function* () {
        const url = yield* Config.Redacted("DATABASE_URL").pipe(Effect.mapError(setting("DATABASE_URL")));
        return ReleaseRepositoryDb.pipe(Layer.provide(Db.layerFrom({ url })));
    }),
).pipe(
    Layer.catchTag("SqlError", () =>
        Layer.effect(
            ReleaseRepository,
            Effect.fail(new ReleaseStepFailed({ step: "reach the database", exitCode: undefined })),
        ),
    ),
);

const messageOf = (failure: ReleaseRefused | ReleaseStepFailed | ReleaseAlreadyRecorded | StorageUnavailable) => {
    switch (failure._tag) {
        case "ReleaseRefused":
            return `Nothing was published: ${failure.reason} (${String(failure.count)})`;
        case "ReleaseStepFailed":
            return `Nothing was recorded: ${failure.step} failed${failure.exitCode === undefined ? "" : ` with exit code ${String(failure.exitCode)}`}`;
        case "ReleaseAlreadyRecorded":
            return "Nothing was published: this version is already recorded, and its first release is kept";
        case "StorageUnavailable":
            return `The image was published, but not recorded: ${failure.fix}`;
    }
};

const run = Effect.gen(function* () {
    const subscriptionId = yield* Config.String("AZURE_SUBSCRIPTION_ID").pipe(
        Effect.mapError(setting("AZURE_SUBSCRIPTION_ID")),
    );
    const tools = yield* makeReleaseTools(subscriptionId);
    const released = yield* release(tools, yield* DateTime.nowAsDate);
    yield* Console.log(`Released ${released.version} as ${released.digest}`);
}).pipe(
    Effect.provide(Storage),
    Effect.catch((failure) =>
        Console.error(messageOf(failure)).pipe(
            Effect.andThen(
                Effect.sync(() => {
                    process.exitCode = 1;
                }),
            ),
        ),
    ),
    Effect.provide(BunServices.layer),
);

// `bun run release --trial <tag> --json` builds and checks the image the same way, pushes it under a live check run's own
// tag and records nothing, so it needs no database. Its answer is one JSON line on standard output, the last it writes,
// while Docker's progress goes to standard error, so the Azure live check reads the answer and nothing else.
const trialRun = (tag: string) =>
    Effect.gen(function* () {
        const subscriptionId = yield* Config.String("AZURE_SUBSCRIPTION_ID").pipe(
            Effect.mapError(setting("AZURE_SUBSCRIPTION_ID")),
        );
        const tools = yield* makeReleaseTools(subscriptionId);
        const pushed = yield* trial(tools, tag, yield* DateTime.nowAsDate);
        yield* Console.log(JSON.stringify(pushed));
    }).pipe(
        Effect.catch((failure) =>
            Console.error(
                failure._tag === "ReleaseRefused"
                    ? `Nothing was pushed: ${failure.reason} (${String(failure.count)})`
                    : `Nothing was pushed: ${failure.step} failed${failure.exitCode === undefined ? "" : ` with exit code ${String(failure.exitCode)}`}`,
            ).pipe(
                Effect.andThen(
                    Effect.sync(() => {
                        process.exitCode = 1;
                    }),
                ),
            ),
        ),
        Effect.provide(BunServices.layer),
    );

const trialAt = process.argv.indexOf("--trial");
(trialAt === -1 ? run : trialRun(process.argv[trialAt + 1] ?? "")).pipe(BunRuntime.runMain);
