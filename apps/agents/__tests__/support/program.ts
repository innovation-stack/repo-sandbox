import { Config, Effect } from "effect";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startStandInModel, type StandInBehaviour, type StandInModel } from "../../src/testing/stand-in-model";

// What the tests that run the program as a sandbox does share: the program started and stopped as its own process,
// its `ask` and `status` commands run as a caller would, and the stand-in model it asks.

// What the program needs of this machine's environment to find Bun; every other setting is given.
const inherited = Effect.runSync(
    Config.all({
        path: Config.String("PATH").pipe(Config.withDefault("")),
        home: Config.String("HOME").pipe(Config.withDefault("/tmp")),
    }),
);

const layerFolder = new URL("../..", import.meta.url).pathname;

/** The status line the `ask` and `status` commands print. */
export type PrintedStatus = {
    readonly status: "running" | "done" | "failed";
    readonly attempt: number;
    readonly answer?: string;
    readonly stopReason?: string;
    readonly usage?: { readonly input: number; readonly output: number; readonly totalTokens: number };
    readonly reason?: string;
    readonly text?: string;
};

/** A program started for a test, in a folder of its own, asking the stand-in model. */
export type ProgramWorld = {
    readonly model: StandInModel;
    /** Starts the program, as a command run in the sandbox would, and returns once it answers on its address. */
    readonly start: () => Promise<void>;
    /** Stops the program without letting it finish anything, as a kill in the sandbox does. */
    readonly kill: () => void;
    /** Runs the `ask` command and returns what it printed. It ends when the request does, or when the program is gone. */
    readonly ask: (requestKey: string, prompt: string) => Promise<PrintedStatus | undefined>;
    /** Runs the `status` command and returns what it printed. */
    readonly status: (requestKey: string) => Promise<PrintedStatus | undefined>;
    /** Runs `serve` until it ends by itself, and returns its exit code and what it printed as an error. */
    readonly startToTheEnd: () => Promise<{ readonly exitCode: number; readonly printed: string }>;
    /** Stops the program and the stand-in and removes the folder. */
    readonly dispose: () => void;
};

const freePort = () => {
    const probe = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
    const port = probe.port;
    void probe.stop(true);
    return String(port);
};

/**
 * Sets up a program and the model it asks, none started yet.
 * @param behaviour what the stand-in model does with every call
 * @param waits the waits, in seconds and separated by commas, before the program asks again after a failure another try can mend
 * @param named the provider and the model the program is given by its setting; Azure's `a-deployment` unless named; and
 * `environment`, the model's settings as the application gives them for the stand-in's address, which replace the rest
 * @returns the world
 */
export const programWorld = (
    behaviour: StandInBehaviour,
    waits = "0.05,0.05",
    named: {
        readonly provider?: string;
        readonly model?: string;
        readonly environment?: (baseUrl: string) => Readonly<Record<string, string>>;
    } = {},
): ProgramWorld => {
    const folder = mkdtempSync(join(tmpdir(), "agents-program-"));
    const model = startStandInModel(behaviour);
    const port = freePort();
    const environment = {
        PATH: inherited.path,
        HOME: inherited.home,
        AGENTS_STORAGE_FILE: join(folder, "agents.sqlite"),
        AGENTS_PORT: port,
        MODEL_PROVIDER: named.provider ?? "azure",
        MODEL_ID: named.model ?? "a-deployment",
        MODEL_ENDPOINT: model.baseUrl,
        MODEL_PATH: "/responses",
        MODEL_KEY_HEADER: "api-key",
        AGENTS_RETRY_WAITS: waits,
        ...named.environment?.(model.baseUrl),
    };
    let serving: Bun.Subprocess | undefined;

    const command = async (...args: string[]) => {
        const done = Bun.spawn(["bun", "--no-env-file", "src/main.ts", ...args], {
            cwd: layerFolder,
            env: environment,
            stdout: "pipe",
            stderr: "pipe",
        });
        const printed = await new Response(done.stdout).text();
        await done.exited;
        const line = printed.trim().split("\n").at(-1) ?? "";
        return line.startsWith("{") ? (JSON.parse(line) as PrintedStatus) : undefined;
    };

    return {
        model,
        start: async () => {
            serving = Bun.spawn(["bun", "--no-env-file", "src/main.ts", "serve"], {
                cwd: layerFolder,
                env: environment,
                stdout: "ignore",
                stderr: "ignore",
            });
            for (let tries = 0; tries < 200; tries += 1) {
                const answered = await fetch(`http://127.0.0.1:${port}/requests/not-asked`).then(
                    () => true,
                    () => false,
                );
                if (answered) {
                    return;
                }
                await Bun.sleep(100);
            }
            throw new Error("The program did not start.");
        },
        startToTheEnd: async () => {
            const done = Bun.spawn(["bun", "--no-env-file", "src/main.ts", "serve"], {
                cwd: layerFolder,
                env: environment,
                stdout: "ignore",
                stderr: "pipe",
            });
            const printed = await new Response(done.stderr).text();
            return { exitCode: await done.exited, printed };
        },
        kill: () => {
            serving?.kill("SIGKILL");
            serving = undefined;
        },
        ask: (requestKey, prompt) => {
            const file = join(folder, `${requestKey}.prompt`);
            writeFileSync(file, prompt);
            return command("ask", requestKey, file, folder);
        },
        status: (requestKey) => command("status", requestKey),
        dispose: () => {
            serving?.kill("SIGKILL");
            model.stop();
            rmSync(folder, { recursive: true, force: true });
        },
    };
};
