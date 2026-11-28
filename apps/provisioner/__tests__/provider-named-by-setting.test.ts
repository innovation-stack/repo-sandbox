import { AuditLogRepositoryDb } from "@repo-sandbox/db/audit-log/repository";
import { OrganizationDirectoryDb } from "@repo-sandbox/db/organization/repository";
import { DbTest } from "@repo-sandbox/db/testing";
import { OrganizationName, OrganizationSlug, Placement } from "@repo-sandbox/domain/organization/model";
import { OrganizationDirectory } from "@repo-sandbox/domain/organization/ports";
import { Effect, Layer, ManagedRuntime, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// The provisioner started the way `bun run start` does, with exactly the settings a test gives it.

const folder = new URL("..", import.meta.url).pathname;

const runtime = ManagedRuntime.make(
    OrganizationDirectoryDb.pipe(Layer.provideMerge(AuditLogRepositoryDb), Layer.provideMerge(DbTest)),
);
let running: Bun.Subprocess | undefined;

beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(async () => {
    running?.kill("SIGTERM");
    await running?.exited;
    await runtime.dispose();
});

/** The url of the database this run's tests use, which the provisioner is given as its own. */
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

describe("the provisioner's provider", () => {
    it("is the Azure provider in the development environment too, taking the Azure settings the environment names", async () => {
        const DATABASE_URL = await databaseUrl();
        const start = (settings: Readonly<Record<string, string>>) => {
            const run = Bun.spawnSync(["bun", "--no-env-file", "src/main.ts"], {
                cwd: folder,
                env: environmentOf({
                    DATABASE_URL,
                    APP_ENVIRONMENT: "development",
                    PROVISIONER_PROVIDER: "azure",
                    ...settings,
                }),
                timeout: 60_000,
            });
            return { exitCode: run.exitCode, output: `${run.stdout.toString()}${run.stderr.toString()}` };
        };

        const withoutSubscription = start({});
        const withoutTenant = start({ AZURE_SUBSCRIPTION_ID: "00000000-0000-0000-0000-000000000000" });

        // Each stops at the Azure setting it lacks, which only the Azure provider asks for: none prepares in memory.
        expect(withoutSubscription.exitCode).not.toBe(0);
        expect(withoutSubscription.output).toContain("AZURE_SUBSCRIPTION_ID");
        expect(withoutTenant.exitCode).not.toBe(0);
        expect(withoutTenant.output).toContain("AZURE_TENANT_ID");
    }, 120_000);

    it("prepares in memory and makes no Azure call when the in-memory provider is named, whatever Azure setting is missing", async () => {
        const DATABASE_URL = await databaseUrl();
        running = Bun.spawn(["bun", "--no-env-file", "src/main.ts"], {
            cwd: folder,
            env: environmentOf({
                DATABASE_URL,
                APP_ENVIRONMENT: "development",
                PROVISIONER_PROVIDER: "in-memory",
                PROVISIONER_POLL_INTERVAL: "200 millis",
            }),
            stdout: "ignore",
            stderr: "ignore",
        });

        await runtime.runPromise(
            OrganizationDirectory.use((directory) =>
                directory.create({
                    name: Schema.decodeSync(OrganizationName)("Offline"),
                    slug: Schema.decodeSync(OrganizationSlug)("offline"),
                    placement: new Placement({ cloud: "azure", region: "swedencentral" }),
                }),
            ).pipe(Effect.orDie),
        );
        const read = () =>
            runtime.runPromise(
                SqlClient.SqlClient.use(
                    (sql) =>
                        sql<{ status: string; address: string | null }>`
                            select o.status, r.address
                            from organizations o left join cloud_resources r on r.organization_id = o.id
                            where o.slug = 'offline'`,
                ).pipe(Effect.orDie),
            );
        const deadline = Date.now() + 30_000;
        let rows = await read();
        while (rows[0]?.status !== "ready") {
            expect(Date.now(), "the provisioner to prepare the organization").toBeLessThan(deadline);
            expect(running.exitCode, "the provisioner is still running").toBeNull();
            await Bun.sleep(100);
            rows = await read();
        }

        // No Azure setting or sign-in was given, so any Azure call would have failed the preparation.
        expect(rows).toHaveLength(6);
        for (const { address } of rows) {
            expect(address).toMatch(/^in-memory:\/\//);
        }
    }, 60_000);
});
