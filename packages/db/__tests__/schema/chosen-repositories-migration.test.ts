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
const scratch = mkdtempSync(join(tmpdir(), "chosen-repositories-migration-"));
afterAll(() => {
    rmSync(scratch, { recursive: true, force: true });
});

/** The migrations that come before the first one that mentions the chosen repositories, copied to their own folder. */
const migrationsBeforeChosenRepositories = () => {
    const all = readdirSync(drizzleFolder).toSorted();
    const first = all.findIndex((name) =>
        readFileSync(join(drizzleFolder, name, "migration.sql"), "utf8").includes("chosen_repositories"),
    );
    expect(first, "a migration creates chosen_repositories").toBeGreaterThan(0);
    const before = join(scratch, "before");
    for (const name of all.slice(0, first)) {
        cpSync(join(drizzleFolder, name), join(before, name), { recursive: true });
    }
    return before;
};

describe("the migrations that give projects their chosen repositories", () => {
    it("put each repository of the exclusions kept before into its project's chosen set and lose no exclusion", async () => {
        const before = migrationsBeforeChosenRepositories();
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
                // Exclusions kept before this ships, made the way the earlier schema makes them: two repositories in
                // one project, one in another, and a project that has none. None of these projects has a code host connection,
                // so they are projects disconnected before this ships: their excluded repositories join their set all the same.
                const organization = Bun.randomUUIDv7();
                yield* sql`insert into organizations (id, name, slug, created_at) values (${organization}, ${"alpha"}, ${"alpha"}, now())`;
                const projectIds: Record<string, string> = {};
                for (const word of ["first", "second", "third"]) {
                    projectIds[word] = Bun.randomUUIDv7();
                    yield* sql`insert into projects (id, organization_id, name, slug, created_at)
                        values (${projectIds[word] ?? ""}, ${organization}, ${word}, ${word}, now())`;
                }
                const kept: readonly [string, string, string][] = [
                    ["first", "acme/shop", "src/vendor"],
                    ["first", "acme/shop", "dist"],
                    ["first", "acme/web", "build"],
                    ["second", "acme/shop", "dist"],
                ];
                for (const [project, repository, path] of kept) {
                    yield* sql`insert into exclusions (organization_id, project_id, repository, path, created_at)
                        values (${organization}, ${projectIds[project] ?? ""}, ${repository}, ${path}, now())`;
                }
                yield* migrate(db, { migrationsFolder: drizzleFolder });
                const chosen = yield* sql<{ project: string; repository: string }>`
                    select project_id as project, repository from chosen_repositories`;
                const exclusions = yield* sql`select 1 from exclusions`;
                return { projectIds, chosen, exclusions: exclusions.length, kept: kept.length };
            }).pipe(Effect.provide(layer));
        }).pipe(Effect.scoped, Effect.runPromise);

        const setOf = (word: string) =>
            result.chosen
                .filter((row) => row.project === result.projectIds[word])
                .map((row) => row.repository)
                .toSorted();
        expect(setOf("first")).toEqual(["acme/shop", "acme/web"]);
        expect(setOf("second")).toEqual(["acme/shop"]);
        expect(setOf("third")).toEqual([]);
        expect(result.exclusions).toBe(result.kept);
    }, 60_000);
});
