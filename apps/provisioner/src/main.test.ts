import { AuditLogRepositoryDb } from "@repo-sandbox/db/audit-log/repository";
import { OrganizationDirectoryDb } from "@repo-sandbox/db/organization/repository";
import { DbTest } from "@repo-sandbox/db/testing";
import { OrganizationName, OrganizationSlug, Placement } from "@repo-sandbox/domain/organization/model";
import { OrganizationDirectory } from "@repo-sandbox/domain/organization/ports";
import { Effect, Layer, ManagedRuntime, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// The provisioner as its own processes, started the way `bun run start` starts it, against a database of its own.
const runtime = ManagedRuntime.make(
    OrganizationDirectoryDb.pipe(Layer.provideMerge(AuditLogRepositoryDb), Layer.provideMerge(DbTest)),
);

const placement = new Placement({ cloud: "azure", region: "swedencentral" });

const createPreparing = (word: string) =>
    OrganizationDirectory.use((directory) =>
        directory.create({
            name: Schema.decodeSync(OrganizationName)(word),
            slug: Schema.decodeSync(OrganizationSlug)(word.replaceAll(" ", "-")),
            placement,
        }),
    );

const statusOf = (word: string) =>
    OrganizationDirectory.use((directory) =>
        directory.getBySlug(Schema.decodeSync(OrganizationSlug)(word.replaceAll(" ", "-"))),
    ).pipe(Effect.map((organization) => organization.status));

const until = async (condition: () => Promise<boolean>, what: string, milliseconds = 20_000) => {
    const deadline = Date.now() + milliseconds;
    while (!(await condition())) {
        if (Date.now() > deadline) {
            expect.fail(`Timed out waiting for ${what}`);
        }
        await Bun.sleep(100);
    }
};

/** Receives what the provisioners export over OTLP/HTTP, as the raw bytes of each request. */
const collector = (() => {
    const bodies: Uint8Array[] = [];
    const server = Bun.serve({
        port: 0,
        fetch: async (request) => {
            bodies.push(new Uint8Array(await request.arrayBuffer()));
            return new Response(null, { status: 200 });
        },
    });
    return { server, bodies };
})();

const exportedText = () => collector.bodies.map((body) => new TextDecoder("latin1").decode(body)).join("\n");

let databaseUrl = "";
type Running = { readonly process: Bun.Subprocess; readonly output: Promise<string> };
const started: Running[] = [];

const startProvisioner = (): Running => {
    const process = Bun.spawn([globalThis.process.execPath, "--no-env-file", "src/main.ts"], {
        cwd: join(import.meta.dirname, ".."),
        env: {
            PATH: globalThis.process.env.PATH,
            HOME: globalThis.process.env.HOME,
            APP_ENVIRONMENT: "development",
            PROVISIONER_PROVIDER: "in-memory",
            DATABASE_URL: databaseUrl,
            PROVISIONER_POLL_INTERVAL: "200 millis",
            OTEL_EXPORTER_OTLP_ENDPOINT: `http://localhost:${collector.server.port}`,
            OTEL_TRACES_EXPORTER: "otlp",
            OTEL_LOGS_EXPORTER: "otlp",
        },
        stdout: "pipe",
        stderr: "pipe",
    });
    const output = Promise.all([new Response(process.stdout).text(), new Response(process.stderr).text()]).then(
        (parts) => parts.join("\n"),
    );
    const running = { process, output };
    started.push(running);
    return running;
};

beforeAll(async () => {
    const database = await runtime.runPromise(
        SqlClient.SqlClient.use((sql) => sql`select current_database() as name`).pipe(
            Effect.map((rows) => String((rows[0] as { name: unknown }).name)),
        ),
    );
    const url = new URL(globalThis.process.env.DATABASE_URL ?? "");
    url.pathname = `/${database}`;
    databaseUrl = url.toString();
}, 30_000);

afterAll(async () => {
    for (const running of started) {
        running.process.kill("SIGKILL");
    }
    await Promise.all(started.map((running) => running.process.exited));
    await collector.server.stop(true);
    await runtime.dispose();
});

describe("the provisioner process", () => {
    it("stops a second provisioner at once without preparing anything while the first carries on, and lets a new one run once the first has stopped", async () => {
        const ready = (word: string) => () => runtime.runPromise(statusOf(word)).then((status) => status === "ready");

        await runtime.runPromise(createPreparing("first"));
        const first = startProvisioner();
        await until(ready("first"), "the first provisioner to prepare an organization");

        const second = startProvisioner();
        const secondExit = await Promise.race([second.process.exited, Bun.sleep(10_000).then(() => "still running")]);
        const secondOutput = await second.output;

        expect(secondExit).toBe(0);
        expect(secondOutput).toContain("Another provisioner is running");
        expect(secondOutput).not.toContain("Preparation started");

        await runtime.runPromise(createPreparing("after the second"));
        await until(ready("after the second"), "the first provisioner to carry on");
        expect(first.process.exitCode).toBeNull();

        first.process.kill("SIGKILL");
        await first.process.exited;
        await runtime.runPromise(createPreparing("after the first"));
        const third = startProvisioner();
        await until(ready("after the first"), "a new provisioner to run once the first stopped");
        expect(third.process.exitCode).toBeNull();
        third.process.kill("SIGKILL");
        await third.process.exited;
    }, 60_000);

    it("exports and prints only ids and counts, never what the provider returned or a statement's text", async () => {
        await runtime.runPromise(createPreparing("observed"));
        const running = startProvisioner();
        await until(
            () => runtime.runPromise(statusOf("observed")).then((status) => status === "ready"),
            "the provisioner to prepare an organization",
        );
        // Exports leave on an interval; wait until the spans of the preparation, and those of its statements, arrived.
        await until(
            () => Promise.resolve(exportedText().includes("OrganizationDirectory.finishPreparation")),
            "the spans of the preparation to arrive",
            30_000,
        );
        running.process.kill("SIGKILL");
        await running.process.exited;
        const printed = await running.output;
        const exported = exportedText();

        expect(printed).toContain("Preparation succeeded");
        for (const forbidden of ["in-memory://", "db.query.text", "insert into", "select "]) {
            expect(printed).not.toContain(forbidden);
            expect(exported).not.toContain(forbidden);
        }
    }, 60_000);
});
