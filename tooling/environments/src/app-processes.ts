import { Effect } from "effect";
import type { Environment } from "./environments";
import { runAttached } from "./run-command";

/**
 * Runs every app's `dev` script through turbo, attached to the terminal, until Ctrl-C. The apps read the
 * environment's env file through `ENV_FILE`.
 * @param environment the environment
 * @returns once the apps stop; fails with `StepFailed` when one exits with an error
 */
export const runApps = Effect.fn("Environments.runApps")(function* (environment: Environment) {
    yield* runAttached(
        ["bunx", "--no-install", "turbo", "run", "dev"],
        { ENV_FILE: environment.envFile },
        {
            step: "Apps",
            fix: `read the app's error above; \`bun run env doctor ${environment.name}\` rechecks the setup`,
        },
    );
});
