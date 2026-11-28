import { OrganizationName, OrganizationSlug } from "@repo-sandbox/domain/organization/model";
import {
    OrganizationConfigurations,
    OrganizationDirectory,
    OrganizationRepository,
} from "@repo-sandbox/domain/organization/ports";
import { PgClient } from "@effect/sql-pg";
import { migrate } from "drizzle-orm/effect-postgres/migrator";
import { Config, Context, Effect, Layer, ManagedRuntime, Redacted, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLogRepositoryDb } from "../../src/audit-log/repository";
import { Db } from "../../src/client/db";
import { OrganizationConfigurationsDb, OrganizationDirectoryDb } from "../../src/organization/repository";

const removedSettings = ["max_concurrent_sandboxes", "sandbox_lifetime_minutes", "run_duration_minutes"];

const drizzleFolder = join(import.meta.dirname, "..", "..", "drizzle");
const scratch = mkdtempSync(join(tmpdir(), "settings-removal-"));

/** The migrations that come before the first one that drops a removed setting, copied to their own folder. */
const migrationsBeforeRemoval = () => {
    const all = readdirSync(drizzleFolder).toSorted();
    const first = all.findIndex((name) =>
        /drop column "max_concurrent_sandboxes"/i.test(
            readFileSync(join(drizzleFolder, name, "migration.sql"), "utf8"),
        ),
    );
    expect(first, "a migration drops the removed settings").toBeGreaterThan(0);
    const before = join(scratch, "before");
    for (const name of all.slice(0, first)) {
        cpSync(join(drizzleFolder, name), join(before, name), { recursive: true });
    }
    return before;
};

class OwnDatabaseUrl extends Context.Service<OwnDatabaseUrl, Redacted.Redacted>()(
    "repo-sandbox/db/tests/settings-removal/OwnDatabaseUrl",
) {}

const asAdmin = <A, E>(url: Redacted.Redacted, use: (sql: SqlClient.SqlClient) => Effect.Effect<A, E>) =>
    Effect.scoped(Effect.flatMap(SqlClient.SqlClient, use).pipe(Effect.provide(PgClient.layer({ url }))));

/** A database of its own, left unmigrated, so the test decides how far the migrations go. */
const OwnDatabase = Layer.unwrap(
    Effect.gen(function* () {
        return Db.layerFrom({ url: yield* OwnDatabaseUrl });
    }),
).pipe(
    Layer.provide(
        Layer.effect(
            OwnDatabaseUrl,
            Effect.gen(function* () {
                const server = new URL(Redacted.value(yield* Config.Redacted("DATABASE_URL")));
                const name = `test_${Bun.randomUUIDv7().replaceAll("-", "")}`;
                const own = new URL(server);
                own.pathname = `/${name}`;
                yield* Effect.acquireRelease(
                    asAdmin(Redacted.make(server.toString()), (sql) => sql`create database ${sql(name)}`),
                    () =>
                        asAdmin(
                            Redacted.make(server.toString()),
                            (sql) => sql`drop database if exists ${sql(name)} with (force)`,
                        ).pipe(Effect.orDie),
                );
                return Redacted.make(own.toString());
            }).pipe(Effect.orDie),
        ),
    ),
);

const runtime = ManagedRuntime.make(
    Layer.mergeAll(
        OrganizationDirectoryDb.pipe(Layer.provideMerge(AuditLogRepositoryDb)),
        OrganizationConfigurationsDb,
    ).pipe(Layer.provideMerge(OwnDatabase)),
);

const slug = Schema.decodeSync(OrganizationSlug)("stored");

/** What the database holds once every migration has run over an organization that kept the old settings. */
let after: {
    readonly id: string;
    readonly rows: readonly Record<string, unknown>[];
    readonly columns: readonly string[];
};

beforeAll(async () => {
    after = await runtime.runPromise(
        Effect.gen(function* () {
            const db = yield* Db;
            const sql = yield* SqlClient.SqlClient;
            yield* migrate(db, { migrationsFolder: migrationsBeforeRemoval() });
            const created = yield* OrganizationDirectory.use((directory) =>
                directory.create({
                    name: Schema.decodeSync(OrganizationName)("Stored"),
                    slug,
                    placement: { cloud: "azure", region: "swedencentral" },
                }),
            );
            // Values of its own in every column, the removed settings among them, so a kept number is not a default.
            yield* sql`update organization_configurations set max_concurrent_sandboxes = 7, sandbox_lifetime_minutes = 600, run_duration_minutes = 90, sandbox_cpu_cores = 4, sandbox_memory_gib = 16, sandbox_disk_gib = 100 where organization_id = ${created.id}`;
            yield* migrate(db, { migrationsFolder: drizzleFolder });
            const rows = yield* sql<Record<string, unknown>>`select * from organization_configurations`;
            const columns = yield* sql<{
                name: string;
            }>`select column_name as name from information_schema.columns where table_name = 'organization_configurations'`;
            return { id: created.id, rows, columns: columns.map((column) => column.name) };
        }).pipe(Effect.orDie),
    );
}, 60_000);

afterAll(async () => {
    await runtime.dispose();
    rmSync(scratch, { recursive: true, force: true });
});

describe("removing the assumed sandbox settings from a database that holds them", () => {
    it("leaves an organization that stored the settings openable and working, with the settings gone", async () => {
        const { found, configuration, moved } = await runtime.runPromise(
            Effect.gen(function* () {
                const directory = yield* OrganizationDirectory;
                const reader = yield* OrganizationConfigurations;
                const found = yield* directory.findByAddressName(slug);
                const configuration = yield* reader.current.pipe(
                    Effect.provideService(OrganizationRepository, { id: found.id }),
                );
                const moved = yield* directory
                    .move({ status: "ready" })
                    .pipe(Effect.provideService(OrganizationRepository, { id: found.id }));
                return { found, configuration, moved };
            }).pipe(Effect.orDie),
        );

        expect(found.id).toBe(after.id);
        expect(configuration.organizationId).toBe(after.id);
        expect(moved.status).toBe("ready");
        expect(after.columns.filter((column) => removedSettings.includes(column))).toEqual([]);
        for (const row of after.rows) {
            expect(Object.keys(row).filter((column) => removedSettings.includes(column))).toEqual([]);
        }
    });

    it("keeps every other column and value of the configuration and drops only the removed settings", () => {
        expect(after.columns.toSorted()).toEqual([
            "organization_id",
            "sandbox_cpu_cores",
            "sandbox_disk_gib",
            "sandbox_memory_gib",
        ]);
        expect(after.rows).toEqual([
            { organization_id: after.id, sandbox_cpu_cores: 4, sandbox_memory_gib: 16, sandbox_disk_gib: 100 },
        ]);
    });
});
