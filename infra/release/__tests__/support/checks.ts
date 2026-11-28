import { BunServices } from "@effect/platform-bun";
import { Effect } from "effect";
import { makeReleaseTools } from "../../src/tools";

// What the release's command checks share. Each check is a script that exits 0 when its criterion holds, 1 when it does
// not, and 69 when this machine cannot run it (no Docker, no Azure sign-in, no amd64), saying what is missing.

const repositoryRoot = new URL("../../../..", import.meta.url).pathname;

const dockerfile = await Bun.file(new URL("../../Dockerfile", import.meta.url)).text();

/** The image the run image builds on, as its Dockerfile pins it. */
export const base = /^ARG BASE=(\S+)$/m.exec(dockerfile)?.[1] ?? "";

/**
 * Runs a program to its end, its errors shown to whoever runs the check.
 * @param command the program and its arguments
 * @param cwd where it runs; the repository root when absent
 * @returns its exit code and what it printed
 */
export const shell = (command: readonly string[], cwd = repositoryRoot) => {
    const done = Bun.spawnSync([...command], { cwd, stdout: "pipe", stderr: "inherit" });
    return { exitCode: done.exitCode, stdout: done.stdout.toString() };
};

/**
 * Ends the check as one this machine cannot run.
 * @param what what is missing, and how to get it
 * @returns never
 */
export const unavailable = (what: string): never => {
    console.error(`Cannot check here: ${what}.`);
    process.exit(69);
};

/**
 * Ends the check with its verdict.
 * @param failures what does not hold, empty when the criterion holds
 * @param holds what the check showed, when it holds
 * @returns never
 */
export const verdict = (failures: readonly string[], holds: string): never => {
    if (failures.length > 0) {
        for (const failure of failures) {
            console.error(failure);
        }
        process.exit(1);
    }
    console.log(holds);
    process.exit(0);
};

/**
 * The release's own steps, run for real.
 * @param subscriptionId the subscription whose application registry a publish would reach
 * @returns the tools
 */
export const releaseTools = (subscriptionId: string) =>
    Effect.runPromise(makeReleaseTools(subscriptionId).pipe(Effect.provide(BunServices.layer)));
