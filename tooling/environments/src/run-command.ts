import { Effect, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { StepFailed } from "./environment-errors";

/** The repository root, where every command of an environment runs. */
export const repoRoot = new URL("../../..", import.meta.url).pathname;

/** What a step says when its command fails: its name, and what the person should run. */
export type Failure = { readonly step: string; readonly fix: string };

/** How many lines of a failed command's output to show: enough for its error, not a wall of logs. */
const tailLines = 8;

/**
 * Runs a command to completion with its output captured, so a failure shows its last lines instead of a wall of logs.
 * @param argv the program and its arguments
 * @param env variables added to this process's environment, such as those read from `.env.local`
 * @param failure the step's name and fix, used when the command can't start or exits non-zero
 * @returns the command's output; fails with `StepFailed` carrying the output's last lines
 */
export const runQuietly = Effect.fn("Environments.runQuietly")(function* (
    argv: readonly [string, ...string[]],
    env: Readonly<Record<string, string>>,
    failure: Failure,
) {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const [program, ...args] = argv;
    const command = ChildProcess.make(program, args, { cwd: repoRoot, env: { ...env }, extendEnv: true });
    const notStarted = new StepFailed({
        step: failure.step,
        problem: `\`${program}\` could not start`,
        fix: failure.fix,
    });
    const { output, exitCode } = yield* Effect.scoped(
        Effect.gen(function* () {
            const handle = yield* spawner.spawn(command);
            const [stdout, stderr, code] = yield* Effect.all(
                [
                    handle.stdout.pipe(Stream.decodeText(), Stream.mkString),
                    handle.stderr.pipe(Stream.decodeText(), Stream.mkString),
                    handle.exitCode,
                ],
                { concurrency: 3 },
            );
            return { output: `${stdout}${stderr}`, exitCode: code };
        }),
    ).pipe(Effect.mapError(() => notStarted));
    if (exitCode !== ChildProcessSpawner.ExitCode(0)) {
        const tail = output.trimEnd().split("\n").slice(-tailLines).join("\n  ");
        return yield* new StepFailed({
            step: failure.step,
            problem: `\`${argv.join(" ")}\` exited ${String(exitCode)}${tail === "" ? "" : `:\n  ${tail}\n `}`,
            fix: failure.fix,
        });
    }
    return output;
});

/**
 * Runs a long-lived command with the terminal attached, as the apps need: their logs stream, and Ctrl-C reaches them.
 * @param argv the program and its arguments
 * @param env variables added to this process's environment
 * @param failure the step's name and fix, used when the command can't start or exits non-zero
 * @returns once the command exits; fails with `StepFailed` when it exits non-zero
 */
export const runAttached = Effect.fn("DevEnvironment.runAttached")(function* (
    argv: readonly [string, ...string[]],
    env: Readonly<Record<string, string>>,
    failure: Failure,
) {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const [program, ...args] = argv;
    const command = ChildProcess.make(program, args, {
        cwd: repoRoot,
        env: { ...env },
        extendEnv: true,
        stdin: "inherit",
        stdout: "inherit",
        stderr: "inherit",
    });
    const exitCode = yield* spawner
        .exitCode(command)
        .pipe(
            Effect.mapError(
                () =>
                    new StepFailed({ step: failure.step, problem: `\`${program}\` could not start`, fix: failure.fix }),
            ),
        );
    if (exitCode !== ChildProcessSpawner.ExitCode(0)) {
        return yield* new StepFailed({
            step: failure.step,
            problem: `\`${argv.join(" ")}\` exited ${String(exitCode)}`,
            fix: failure.fix,
        });
    }
});
