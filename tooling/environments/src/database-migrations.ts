import { Effect } from "effect";
import type { Environment } from "./environments";
import { runQuietly } from "./run-command";

/**
 * Applies db's migrations to the database an environment's env file names. Already-applied migrations are skipped.
 * @param environment the environment
 * @param env the configuration from its env file, which holds `DATABASE_URL`
 * @returns once the schema is current; fails with `StepFailed` showing the migration's error
 */
export const migrateDatabase = Effect.fn("Environments.migrateDatabase")(function* (
    environment: Environment,
    env: Readonly<Record<string, string>>,
) {
    yield* runQuietly(["bun", "run", "--filter", "@repo-sandbox/db", "drizzle:migrate"], env, {
        step: "Migrations",
        fix: `check DATABASE_URL in ${environment.envFile} points at the environment's Postgres`,
    });
    return "up to date";
});
