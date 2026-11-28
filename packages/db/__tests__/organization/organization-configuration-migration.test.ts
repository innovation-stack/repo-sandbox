import { PgClient } from "@effect/sql-pg";
import { migrate } from "drizzle-orm/effect-postgres/migrator";
import { Config, Effect, Redacted } from "effect";
import { SqlClient } from "effect/sql";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { Db } from "../../src/client/db";

const drizzleFolder = join(import.meta.dirname, "..", "..", "drizzle");
const scratch = mkdtempSync(join(tmpdir(), "configuration-migration-"));
afterAll(() => {
    rmSync(scratch, { recursive: true, force: true });
});

/** The migrations that come before the first one that mentions the configuration table, copied to their own folder. */
const migrationsBeforeConfiguration = () => {
    const all = readdirSync(drizzleFolder).toSorted();
    const first = all.findIndex((name) =>
        readFileSync(join(drizzleFolder, name, "migration.sql"), "utf8").includes("organization_configurations"),
    );
    expect(first, "a migration creates organization_configurations").toBeGreaterThan(0);
    const before = join(scratch, "before");
    for (const name of all.slice(0, first)) {
        cpSync(join(drizzleFolder, name), join(before, name), { recursive: true });
    }
    return before;
};

describe("the migration that gives organizations their configuration", () => {
    it("gives each organization that exists when it runs a configuration with the defaults, and removes the size from placements", async () => {
        const before = migrationsBeforeConfiguration();
        const result = await Effect.gen(function* () {
            const server = new URL(Redacted.value(yield* Config.Redacted("DATABASE_URL")));
            const name = `test_${Bun.randomUUIDv7().replaceAll("-", "")}`;
            const admin = PgClient.layer({ url: Redacted.make(server.toString()) });
            yield* Effect.acquireRelease(
                SqlClient.SqlClient.use((sql) => sql`create database ${sql(name)}`).pipe(Effect.provide(admin)),
                () =>
                    SqlClient.SqlClient.use((sql) => sql`drop database if exists ${sql(name)} with (force)`).pipe(
                        Effect.provide(admin),
                        Effect.orDie,
                    ),
            );
            const own = new URL(server);
            own.pathname = `/${name}`;
            const layer = Db.layerFrom({ url: Redacted.make(own.toString()) });
            return yield* Effect.gen(function* () {
                const db = yield* Db;
                const sql = yield* SqlClient.SqlClient;
                yield* migrate(db, { migrationsFolder: before });
                // Organizations that exist when this ships, made the way the earlier schema makes them.
                for (const word of ["alpha", "beta", "gamma"]) {
                    yield* sql`insert into organizations (id, name, slug, created_at) values (${Bun.randomUUIDv7()}, ${word}, ${word}, now())`;
                }
                yield* migrate(db, { migrationsFolder: drizzleFolder });
                const organizations = yield* sql<{ id: string }>`select id from organizations`;
                const configurations = yield* sql`select * from organization_configurations`;
                const columns = yield* sql<{
                    name: string;
                }>`select column_name as name from information_schema.columns where table_name = 'organizations'`;
                return { organizations, configurations, columns: columns.map((column) => column.name) };
            }).pipe(Effect.provide(layer));
        }).pipe(Effect.scoped, Effect.runPromise);

        expect(result.organizations).toHaveLength(3);
        expect(result.configurations.map((row) => row.organization_id).toSorted()).toEqual(
            result.organizations.map((row) => row.id).toSorted(),
        );
        for (const row of result.configurations) {
            expect(row).toMatchObject({
                sandbox_cpu_cores: 2,
                sandbox_memory_gib: 4,
                sandbox_disk_gib: 20,
            });
        }
        expect(result.columns.filter((column) => column.includes("size"))).toEqual([]);
    }, 60_000);
});
