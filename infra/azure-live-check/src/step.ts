import { retry } from "@repo-sandbox/retry/retry-policy";
import { Console, Data, Effect, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

// How every step of the live check reports and how it runs a program. A step prints one line when it is done, and a step
// that fails prints one line naming what failed and what to do. A program's answer is read from its standard output
// alone, so progress it writes to standard error never stands between the reader and the answer.

/** A step of the live check failed: what failed, in a few words, and what to do about it. Never a secret or a value. */
export class StepFailed extends Data.TaggedError("StepFailed")<{
    readonly step: string;
    readonly problem: string;
    readonly fix: string;
}> {
    override get message() {
        return `${this.step}: ${this.problem}. Fix: ${this.fix}`;
    }
}

/**
 * Prints that a step is done, as one aligned line.
 * @param step the step's name
 * @param line what it found or made, never a secret
 */
export const done = (step: string, line: string) => Console.log(`▸ ${step.padEnd(16)} ok   ${line}`);

/**
 * Prints that a step failed, as one line with its fix.
 * @param failed the failure
 */
export const failed = (failed: StepFailed) => Console.error(`✖ ${failed.message}`);

/** The lines a failure shows of what a program wrote to standard error, which is where its reason is. */
const tailLines = 6;

/**
 * Runs a program to its end from the repository root, with the environment given added to this process's.
 * @param argv the program and its arguments, never holding a secret, which goes through a file instead
 * @param env variables added to the environment; an empty value clears one
 * @returns what it printed on each stream and its exit code
 */
const ran = (argv: readonly string[], env: Readonly<Record<string, string>>) =>
    Effect.scoped(
        Effect.gen(function* () {
            const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
            const [program = "", ...args] = argv;
            const handle = yield* spawner.spawn(
                ChildProcess.make(program, args, { cwd: repositoryRoot, env: { ...env }, extendEnv: true }),
            );
            const [stdout, stderr, exitCode] = yield* Effect.all(
                [
                    handle.stdout.pipe(Stream.decodeText(), Stream.mkString),
                    handle.stderr.pipe(Stream.decodeText(), Stream.mkString),
                    handle.exitCode,
                ],
                { concurrency: 3 },
            );
            return { stdout, stderr, exitCode: Number(exitCode) };
        }),
    ).pipe(
        Effect.mapError(
            () =>
                new StepFailed({
                    step: argv[0] ?? "Command",
                    problem: "it could not start",
                    fix: "install it, then rerun",
                }),
        ),
    );

/** The repository's root, two folders above this layer's. */
export const repositoryRoot = new URL("../../..", import.meta.url).pathname;

/** What a program's failure said that means it may pass by itself: a network that dropped, a throttle or an outage. */
const passing =
    /timed? ?out|ConnectTimeout|Connection (reset|refused|aborted)|ECONNRESET|429|503|TooManyRequests|ServiceUnavailable|temporarily/i;

/** A program failed with a reason that may pass by itself, kept apart so only it is tried again. */
class PassingFailure extends Data.TaggedError("PassingFailure")<{ readonly failure: StepFailed }> {}

/**
 * Runs a program and answers its standard output, trimmed. A failure the network or the service may mend is tried again
 * with the repository's retry policy; any other fails at once, naming the step and its fix with the last lines the program
 * wrote to standard error.
 * @param argv the program and its arguments
 * @param options the step's name and fix, and the environment to add
 * @returns the standard output; or `StepFailed`
 */
export const command = (
    argv: readonly string[],
    options: {
        readonly step: string;
        readonly fix: string;
        readonly env?: Readonly<Record<string, string>>;
        readonly retried?: boolean;
    },
) => {
    const once: Effect.Effect<string, StepFailed | PassingFailure, ChildProcessSpawner.ChildProcessSpawner> = ran(
        argv,
        options.env ?? {},
    ).pipe(
        Effect.flatMap((result): Effect.Effect<string, StepFailed | PassingFailure> => {
            if (result.exitCode === 0) {
                return Effect.succeed(result.stdout.trim());
            }
            const tail = result.stderr.trimEnd().split("\n").slice(-tailLines).join("\n  ");
            const failure = new StepFailed({
                step: options.step,
                problem: `\`${argv.slice(0, 3).join(" ")}\` exited ${String(result.exitCode)}${tail === "" ? "" : `:\n  ${tail}\n `}`,
                fix: options.fix,
            });
            return passing.test(result.stderr) ? Effect.fail(new PassingFailure({ failure })) : Effect.fail(failure);
        }),
    );
    return (
        options.retried === false
            ? once
            : retry(once, { preset: "interactive", worthRetrying: (error) => error._tag === "PassingFailure" })
    ).pipe(
        Effect.catchTags({
            PassingFailure: (passing) => Effect.fail(passing.failure),
            RetryGaveUp: (gaveUp) =>
                Effect.fail(
                    gaveUp.last instanceof PassingFailure
                        ? gaveUp.last.failure
                        : new StepFailed({ step: options.step, problem: "it kept failing", fix: options.fix }),
                ),
        }),
    );
};

/**
 * Runs the Azure CLI, without its warnings, which would share the output with the answer.
 * @param args the Azure CLI's arguments
 * @param step the step's name
 * @returns what it answered, trimmed
 */
export const az = (args: readonly string[], step = "Azure") =>
    command(["az", ...args, "--only-show-errors"], {
        step,
        fix: "sign in with `az login` to the subscription .env.local names, then rerun",
    });

/**
 * Asks again until the check answers, or the time is spent; a check that answers a final failure ends the wait at once.
 * @param step the step's name
 * @param what what is being waited for, for the failure's line
 * @param within how long to wait, in milliseconds
 * @param every how long between two checks, in milliseconds
 * @param check answers the value once it is there, or `undefined` to ask again
 * @returns the value; or `StepFailed` naming what did not happen in time
 */
export const until = <A, E, R>(
    step: string,
    what: string,
    within: number,
    every: number,
    check: () => Effect.Effect<A | undefined, E, R>,
) =>
    Effect.gen(function* () {
        const deadline = Date.now() + within;
        while (Date.now() < deadline) {
            const found = yield* check();
            if (found !== undefined) {
                return found;
            }
            yield* Effect.sleep(every);
        }
        return yield* new StepFailed({
            step,
            problem: `${what} did not happen within ${String(Math.round(within / 60_000))} minutes`,
            fix: "read what the cloud holds with `az`, then rerun: the next run removes what this one left",
        });
    });
