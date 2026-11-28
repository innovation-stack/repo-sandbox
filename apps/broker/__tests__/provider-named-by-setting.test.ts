import { DbTest } from "@repo-sandbox/db/testing";
import { Effect, ManagedRuntime } from "effect";
import { SqlClient } from "effect/sql";
import { createServer } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// The broker started the way `bun run start` does, with exactly the settings a test gives it.

const folder = new URL("..", import.meta.url).pathname;
const unknownProvider = "no-such-cloud-provider";

const runtime = ManagedRuntime.make(DbTest);
let running: Bun.Subprocess | undefined;

beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(async () => {
    running?.kill("SIGTERM");
    await running?.exited;
    await runtime.dispose();
});

/** The url of the database this run's tests use, which the broker is given as its own. */
const databaseUrl = () =>
    runtime.runPromise(
        SqlClient.SqlClient.use((sql) => sql`select current_database() as name`).pipe(
            Effect.map((rows) => {
                const url = new URL(globalThis.process.env.DATABASE_URL ?? "");
                url.pathname = `/${String((rows[0] as { name: unknown }).name)}`;
                return url.toString();
            }),
        ),
    );

const environmentOf = (settings: Readonly<Record<string, string>>) => ({
    PATH: globalThis.process.env.PATH ?? "",
    HOME: globalThis.process.env.HOME ?? "",
    ...settings,
});

/** A port nothing listens on, for the broker to take. */
const freePort = () =>
    new Promise<number>((resolve) => {
        const probe = createServer();
        probe.listen(0, "127.0.0.1", () => {
            const { port } = probe.address() as { port: number };
            probe.close(() => {
                resolve(port);
            });
        });
    });

const listensOn = (port: number) =>
    fetch(`http://127.0.0.1:${String(port)}/`).then(
        () => true,
        () => false,
    );

/** Starts the broker and waits for it to serve or to end, whichever comes first. */
const start = async (settings: Readonly<Record<string, string>>) => {
    const port = await freePort();
    const process = Bun.spawn(["bun", "--no-env-file", "src/main.ts"], {
        cwd: folder,
        env: environmentOf({ DATABASE_URL: await databaseUrl(), BROKER_PORT: String(port), ...settings }),
        stdout: "pipe",
        stderr: "pipe",
    });
    running = process;
    const output = Promise.all([new Response(process.stdout).text(), new Response(process.stderr).text()]).then(
        ([out, err]) => `${out}${err}`,
    );
    const deadline = Date.now() + 30_000;
    let serving = false;
    while (process.exitCode === null && !serving && Date.now() < deadline) {
        serving = await listensOn(port);
        await Bun.sleep(100);
    }
    const stoppedBeforeServing = process.exitCode !== null && !serving;
    process.kill("SIGTERM");
    await process.exited;
    return { serving, stoppedBeforeServing, exitCode: process.exitCode, output: await output };
};

const azure = { SANDBOX_PROVIDER: "azure", SECRET_STORE_PROVIDER: "azure" };

// The model's key is read from the application vault before the broker serves, and no test holds a real one; an address
// off Azure's Key Vault host is refused by the Azure secret store alone, so naming it shows the start reached that store.
const model = {
    MODEL_PROVIDER: "azure",
    MODEL_ID: "a-deployment",
    MODEL_ENDPOINT: "https://models.example.com/openai/v1",
    MODEL_PATH: "/responses",
    MODEL_KEY_HEADER: "api-key",
    APPLICATION_VAULT_ADDRESS: "https://vault.example.com/",
};

describe("the broker's providers", () => {
    it("are used when the settings name the Azure sandbox provider and the Azure secret-store provider: the model's key is asked of the Azure secret store", async () => {
        const started = await start({ ...azure, ...model });

        expect(started.stoppedBeforeServing).toBe(true);
        expect(started.output).not.toContain("SANDBOX_PROVIDER");
        expect(started.output).not.toContain("SECRET_STORE_PROVIDER");
        expect(started.output).toContain("APPLICATION_VAULT_ADDRESS");
        expect(started.output).toContain("*.vault.azure.net");
    }, 60_000);

    it("read their own settings when named: a malformed Azure client id stops the start and names its setting", async () => {
        const orchestrator = await start({ ...azure, ORCHESTRATOR_CLIENT_ID: "not-a-client-id" });
        const keys = await start({ ...azure, AZURE_CLIENT_ID: "not-a-client-id" });

        expect(orchestrator.serving).toBe(false);
        expect(orchestrator.output).toContain("ORCHESTRATOR_CLIENT_ID");
        expect(keys.serving).toBe(false);
        expect(keys.output).toContain("AZURE_CLIENT_ID");
    }, 120_000);

    it("stop the start before serving when a provider setting is missing, naming the setting and the value it accepts", async () => {
        const noSandbox = await start({ SECRET_STORE_PROVIDER: "azure" });
        const noSecretStore = await start({ SANDBOX_PROVIDER: "azure" });

        expect(noSandbox.stoppedBeforeServing).toBe(true);
        expect(noSandbox.exitCode).not.toBe(0);
        expect(noSandbox.output).toContain("SANDBOX_PROVIDER");
        expect(noSandbox.output).toContain("azure");
        expect(noSecretStore.stoppedBeforeServing).toBe(true);
        expect(noSecretStore.exitCode).not.toBe(0);
        expect(noSecretStore.output).toContain("SECRET_STORE_PROVIDER");
        expect(noSecretStore.output).toContain("azure");
    }, 120_000);

    it("stop the start before serving when a provider setting names a provider that does not exist, never printing the value given", async () => {
        const sandbox = await start({ ...azure, SANDBOX_PROVIDER: unknownProvider });
        const secretStore = await start({ ...azure, SECRET_STORE_PROVIDER: unknownProvider });

        for (const [started, setting] of [
            [sandbox, "SANDBOX_PROVIDER"],
            [secretStore, "SECRET_STORE_PROVIDER"],
        ] as const) {
            expect(started.stoppedBeforeServing).toBe(true);
            expect(started.exitCode).not.toBe(0);
            expect(started.output).toContain(setting);
            expect(started.output).toContain("azure");
            expect(started.output).not.toContain(unknownProvider);
        }
    }, 120_000);
});
