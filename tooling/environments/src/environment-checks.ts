import { Console, Effect } from "effect";
import { prepareEnvFile } from "./env-file";
import type { Environment } from "./environments";
import { checkPrerequisites } from "./prerequisite-checks";

/**
 * Prints one step's line: its name, a mark, and what it found.
 * @param name the step, as the person reads it
 * @param detail what the step found or started
 * @returns once printed
 */
export const done = (name: string, detail: string) => Console.log(`▸ ${name.padEnd(15)} ok   ${detail}`);

/**
 * The checks `start` runs first, and all `doctor` runs: prerequisites, then the env file.
 * @param environment the environment
 * @returns the configuration the apps start with
 */
export const checks = Effect.fn("Environments.checks")(function* (environment: Environment) {
    yield* done("Prerequisites", yield* checkPrerequisites(environment));
    const local = yield* prepareEnvFile(environment);
    yield* done(environment.envFile, local.created ? `created from ${environment.exampleFile}` : "every key set");
    return local.env;
});
