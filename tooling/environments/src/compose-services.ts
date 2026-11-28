import { Effect } from "effect";
import type { Environment } from "./environments";
import { runQuietly } from "./run-command";

/**
 * The compose command for an environment: its project when it has one, its file, then the action.
 * @param environment the environment
 * @param action what compose is asked to do
 * @returns the command line
 */
const composeCommand = (environment: Environment, action: readonly string[]) =>
    [
        "docker",
        "compose",
        ...(environment.project === undefined ? [] : ["--project-name", environment.project]),
        "--file",
        environment.composeFile,
        ...action,
    ] as const;

/**
 * Starts an environment's compose services and waits until each reports healthy.
 * @param environment the environment
 * @returns what is now running; fails with `StepFailed` when compose can't start them
 */
export const startCompose = Effect.fn("Environments.startCompose")(function* (environment: Environment) {
    yield* runQuietly(
        composeCommand(environment, ["up", "--detach", "--wait"]),
        {},
        {
            step: "Compose",
            fix: "read the lines above; a port in use means another instance of the same service is running",
        },
    );
    return environment.services;
});

/**
 * Stops an environment's compose services and keeps their data volumes, so the next start picks up where this one left off.
 * @param environment the environment
 * @returns once they are stopped; fails with `StepFailed` when compose can't stop them
 */
export const stopCompose = Effect.fn("Environments.stopCompose")(function* (environment: Environment) {
    yield* runQuietly(composeCommand(environment, ["stop"]), {}, { step: "Compose", fix: "check Docker is running" });
    return "stopped; data kept";
});
