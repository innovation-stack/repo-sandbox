import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Console, Effect } from "effect";
import { Argument, Command } from "effect/cli";
import { runApps } from "./app-processes";
import { startCompose, stopCompose } from "./compose-services";
import { migrateDatabase } from "./database-migrations";
import { checks, done } from "./environment-checks";
import type { StepFailed } from "./environment-errors";
import { environmentNamed } from "./environments";
import { installAzureIdentitiesAndRoles } from "./azure-identities-and-roles";

// The composition root of `bun run env <start|doctor|stop> [environment]`, with `dev` as the environment left out:
// `bun run dev`, `dev:doctor` and `dev:stop` are its aliases. Each step prints one line; the first that fails prints its
// fix and stops the rest. `--watch`, not `--hot`, runs the apps: `--hot` keeps the Effect runtime and Postgres `LISTEN`
// connections alive across reloads.

/**
 * Prints a failed step's line and sets a failing exit code, without a stack trace: the line is the whole story.
 * @param error the step that failed
 * @returns once printed
 */
const failed = (error: StepFailed) =>
    Console.error(`✖ ${error.message}`).pipe(Effect.andThen(Effect.sync(() => (process.exitCode = 1))));

const environment = Argument.String("environment").pipe(
    Argument.withDescription("The environment to act on: dev, or another one defined in environments.ts."),
    Argument.withDefault("dev"),
);

const start = Command.make(
    "start",
    { environment },
    Effect.fn("Environments.start")(
        function* (input: { readonly environment: string }) {
            const target = yield* environmentNamed(input.environment);
            const env = yield* checks(target);
            yield* done("Azure identities and roles", yield* installAzureIdentitiesAndRoles(target, env));
            yield* done("Compose", yield* startCompose(target));
            yield* done("Migrations", yield* migrateDatabase(target, env));
            yield* Console.log(`▸ ${"Apps".padEnd(15)} …    ${target.apps}`);
            yield* runApps(target);
        },
        Effect.catchTag("StepFailed", failed),
    ),
).pipe(
    Command.withDescription(
        "Check the setup, install the Azure identities and roles if a subscription is named, start compose, migrate, then run every app until Ctrl-C.",
    ),
);

const check = Command.make(
    "doctor",
    { environment },
    Effect.fn("Environments.doctor")(
        function* (input: { readonly environment: string }) {
            yield* checks(yield* environmentNamed(input.environment));
        },
        Effect.catchTag("StepFailed", failed),
    ),
).pipe(Command.withDescription("Only check the setup, each problem with its fix."));

const stop = Command.make(
    "stop",
    { environment },
    Effect.fn("Environments.stop")(
        function* (input: { readonly environment: string }) {
            yield* done("Compose", yield* stopCompose(yield* environmentNamed(input.environment)));
        },
        Effect.catchTag("StepFailed", failed),
    ),
).pipe(Command.withDescription("Stop compose's services; their data is kept."));

Command.make("environments").pipe(
    Command.withDescription("Runs an environment on this machine: `bun run env <start|doctor|stop> [environment]`."),
    Command.withSubcommands([start, check, stop]),
    Command.run({ version: "0.0.0" }),
    Effect.provide(BunServices.layer),
    BunRuntime.runMain,
);
