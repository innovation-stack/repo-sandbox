import { Effect } from "effect";
import { join } from "node:path";
import { StepFailed } from "./environment-errors";
import type { Environment } from "./environments";
import { repoRoot } from "./run-command";

/**
 * Reads an env file the way the apps will: Bun loads it with `--env-file` into an empty environment and prints what
 * it set. Quotes, `export`, comments, multi-line values and `${OTHER}` then mean exactly what they mean to the apps.
 * @param path the env file to load
 * @returns every key the file sets, with the value Bun gives it
 */
const readEnvFile = async (path: string): Promise<Readonly<Record<string, string>>> => {
    const bun = Bun.spawn(
        [
            process.execPath,
            "--no-env-file",
            `--env-file=${path}`,
            "-e",
            "process.stdout.write(JSON.stringify(process.env))",
        ],
        { env: {}, stdout: "pipe", stderr: "inherit" },
    );
    const printed = await new Response(bun.stdout).text();
    await bun.exited;
    return JSON.parse(printed) as Record<string, string>;
};

/**
 * The keys the example sets more than once, so it does not document them once. A key only the local file sets is not
 * refused: a person may add a setting the example leaves out, such as a vault address.
 * @param exampleText the example file's text
 * @returns the keys the example sets twice
 */
export const keysSetTwice = (exampleText: string) => {
    const seen = new Set<string>();
    const twice = new Set<string>();
    for (const line of exampleText.split("\n")) {
        const key = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line)?.[1];
        if (key !== undefined) {
            (seen.has(key) ? twice : seen).add(key);
        }
    }
    return [...twice];
};

/**
 * Creates an environment's env file from its example when it is missing, then checks it keeps every key the example
 * gives a value. A key the example leaves empty is filled by a later step or by the person, and the app that reads it
 * names it at startup if it is still missing.
 * @param environment the environment
 * @returns the configuration it holds and whether this call created the file; fails with `StepFailed` naming every key
 *     that lost its value
 */
export const prepareEnvFile = Effect.fn("Environments.prepareEnvFile")(function* (environment: Environment) {
    const step = environment.envFile;
    const examplePath = join(repoRoot, environment.exampleFile);
    const localPath = join(repoRoot, environment.envFile);
    const created = !(yield* Effect.promise(() => Bun.file(localPath).exists()));
    if (created) {
        yield* Effect.promise(() => Bun.write(localPath, Bun.file(examplePath)));
    }
    const [example, local] = yield* Effect.promise(() =>
        Promise.all([readEnvFile(examplePath), readEnvFile(localPath)]),
    );
    const twice = keysSetTwice(yield* Effect.promise(() => Bun.file(examplePath).text()));
    if (twice.length > 0) {
        return yield* new StepFailed({
            step,
            problem: `${environment.exampleFile} sets ${twice.join(", ")} more than once`,
            fix: `document each setting once in ${environment.exampleFile}`,
        });
    }
    const unset = Object.entries(example)
        .filter(([key, value]) => value !== "" && (local[key] ?? "") === "")
        .map(([key]) => key);
    if (unset.length > 0) {
        return yield* new StepFailed({
            step,
            problem: `${unset.join(", ")} ${unset.length === 1 ? "is" : "are"} not set`,
            fix: `set each in ${environment.envFile}; ${environment.exampleFile} says what it is for`,
        });
    }
    return { env: local, created };
});
