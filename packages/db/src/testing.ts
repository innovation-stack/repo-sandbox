import { OrganizationId } from "@repo-sandbox/domain/organization/model";
import { PgClient } from "@effect/sql-pg";
import { migrate } from "drizzle-orm/effect-postgres/migrator";
import { Config, Context, Effect, Layer, Redacted, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { join } from "node:path";
import { Db } from "./client/db";

class TestDatabaseUrl extends Context.Service<TestDatabaseUrl, Redacted.Redacted>()(
    "repo-sandbox/db/testing/TestDatabaseUrl",
) {}

const asAdmin = <A, E>(url: Redacted.Redacted, use: (sql: SqlClient.SqlClient) => Effect.Effect<A, E>) =>
    Effect.scoped(Effect.flatMap(SqlClient.SqlClient, use).pipe(Effect.provide(PgClient.layer({ url }))));

/**
 * A database of its own on the Postgres at `DATABASE_URL`, created when the layer builds and dropped when it closes, so
 * test files run side by side without sharing a row. `with-postgres` provides `DATABASE_URL`.
 */
const TestDatabase = Layer.effect(
    TestDatabaseUrl,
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
);

const Migrated = Layer.effectDiscard(
    Effect.gen(function* () {
        const db = yield* Db;
        yield* migrate(db, { migrationsFolder: join(import.meta.dirname, "..", "drizzle") });
    }).pipe(Effect.orDie),
);

/**
 * `Db` and `SqlClient` on a fresh database of a real Postgres, migrated by the same migrations a deployment runs. Tests
 * provide it; production code never imports this file (`knip --production`). Build one per test file (`beforeAll` or
 * `layer(...)` from `@effect/vitest`), never per test: creating and migrating a database takes a moment.
 */
export const DbTest = Layer.unwrap(
    Effect.gen(function* () {
        const url = yield* TestDatabaseUrl;
        return Migrated.pipe(Layer.provideMerge(Db.layerFrom({ url })));
    }),
).pipe(Layer.provide(TestDatabase));

/**
 * An organization of its own, so a test starts with no project or user in it; the value is what `OrganizationRepository`
 * holds.
 */
export const newOrganization = Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const id = yield* Schema.decodeEffect(OrganizationId)(Bun.randomUUIDv7());
    // The last characters of a version 7 id are random, so each organization's name and address name are its own.
    const suffix = id.slice(-8);
    yield* sql`insert into organizations (id, name, slug, created_at) values (${id}, ${`Customer ${suffix}`}, ${`customer-${suffix}`}, now())`;
    yield* sql`insert into organization_configurations (organization_id) values (${id})`;
    return { id };
}).pipe(Effect.orDie);
