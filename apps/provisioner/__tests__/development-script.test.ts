import { AuditLogRepositoryDb } from "@repo-sandbox/db/audit-log/repository";
import { OrganizationDirectoryDb } from "@repo-sandbox/db/organization/repository";
import { DbTest } from "@repo-sandbox/db/testing";
import { OrganizationName, OrganizationSlug, Placement } from "@repo-sandbox/domain/organization/model";
import { OrganizationDirectory } from "@repo-sandbox/domain/organization/ports";
import { Effect, Layer, ManagedRuntime, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// The provisioner as the local development command starts it: the `dev` script the other apps' `dev` scripts sit beside,
// reading its configuration from the environment's env file alone.
const repoRoot = join(import.meta.dirname, "..", "..", "..");

const runtime = ManagedRuntime.make(
    OrganizationDirectoryDb.pipe(Layer.provideMerge(AuditLogRepositoryDb), Layer.provideMerge(DbTest)),
);

const placement = new Placement({ cloud: "azure", region: "swedencentral" });

const createPreparing = (word: string) =>
    OrganizationDirectory.use((directory) =>
        directory.create({
            name: Schema.decodeSync(OrganizationName)(word),
            slug: Schema.decodeSync(OrganizationSlug)(word),
            placement,
        }),
    );

const statusOf = (word: string) =>
    OrganizationDirectory.use((directory) => directory.getBySlug(Schema.decodeSync(OrganizationSlug)(word))).pipe(
        Effect.map((organization) => organization.status),
    );

let folder = "";
let running: Bun.Subprocess | undefined;

beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), "provisioner-dev-"));
});

afterAll(async () => {
    running?.kill("SIGTERM");
    await running?.exited;
    rmSync(folder, { recursive: true, force: true });
    await runtime.dispose();
});

describe("the local development command", () => {
    it("runs the provisioner beside the server and the web", () => {
        const dry = Bun.spawnSync(["bunx", "--no-install", "turbo", "run", "dev", "--dry=json"], { cwd: repoRoot });
        const { tasks } = JSON.parse(dry.stdout.toString()) as {
            tasks: readonly { taskId: string; command: string }[];
        };
        for (const app of ["provisioner", "http-server", "web"]) {
            const task = tasks.find((each) => each.taskId === `@repo-sandbox/${app}#dev`);
            expect(task?.command, `${app} has a dev script`).toBeDefined();
            expect(task?.command).not.toBe("<NONEXISTENT>");
        }
    });

    it("shows an organization created while it runs as ready, with the in-memory provider", async () => {
        const database = await runtime.runPromise(
            SqlClient.SqlClient.use((sql) => sql`select current_database() as name`).pipe(
                Effect.map((rows) => String((rows[0] as { name: unknown }).name)),
            ),
        );
        const url = new URL(globalThis.process.env.DATABASE_URL ?? "");
        url.pathname = `/${database}`;
        const envFile = join(folder, "env");
        writeFileSync(
            envFile,
            `APP_ENVIRONMENT=development\nPROVISIONER_PROVIDER=in-memory\nDATABASE_URL=${url.toString()}\nPROVISIONER_POLL_INTERVAL="200 millis"\n`,
        );

        // The script reads `../../$ENV_FILE`, with ENV_FILE from the repository root, as the apps' own `dev` scripts do.
        running = Bun.spawn(["bun", "run", "dev"], {
            cwd: join(repoRoot, "apps", "provisioner"),
            env: {
                PATH: globalThis.process.env.PATH,
                HOME: globalThis.process.env.HOME,
                ENV_FILE: relative(repoRoot, envFile),
            },
            stdout: "ignore",
            stderr: "ignore",
        });

        await runtime.runPromise(createPreparing("developed"));
        const deadline = Date.now() + 30_000;
        while ((await runtime.runPromise(statusOf("developed"))) !== "ready") {
            expect(Date.now(), "the provisioner to prepare the organization").toBeLessThan(deadline);
            expect(running.exitCode, "the provisioner is still running").toBeNull();
            await Bun.sleep(100);
        }
    }, 60_000);
});
