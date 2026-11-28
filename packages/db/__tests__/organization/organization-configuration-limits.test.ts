import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import { OrganizationName, OrganizationSlug } from "@repo-sandbox/domain/organization/model";
import {
    OrganizationConfigurations,
    OrganizationDirectory,
    OrganizationRepository,
} from "@repo-sandbox/domain/organization/ports";
import { Effect, Layer, ManagedRuntime, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLogRepositoryDb } from "../../src/audit-log/repository";
import { OrganizationConfigurationsDb, OrganizationDirectoryDb } from "../../src/organization/repository";
import { DbTest } from "../../src/testing";

const runtime = ManagedRuntime.make(
    Layer.mergeAll(OrganizationDirectoryDb, OrganizationConfigurationsDb).pipe(
        Layer.provideMerge(AuditLogRepositoryDb),
        Layer.provideMerge(DbTest),
    ),
);
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

const create = (word: string) =>
    OrganizationDirectory.use((directory) =>
        directory.create({
            name: Schema.decodeSync(OrganizationName)(word),
            slug: Schema.decodeSync(OrganizationSlug)(word.toLowerCase()),
            placement: { cloud: "azure", region: "swedencentral" },
        }),
    );

const columnsOf = (table: string) =>
    SqlClient.SqlClient.use(
        (sql) =>
            sql<{
                name: string;
            }>`select column_name as name from information_schema.columns where table_name = ${table}`,
    ).pipe(Effect.map((rows) => rows.map((row) => row.name).toSorted()));

describe("an organization's configuration in the database", () => {
    it("is created with the organization, in the same transaction, with the defaults, and no organization is left without one", async () => {
        const { rows, withoutOne, orphans, failedCreation } = await runtime.runPromise(
            Effect.gen(function* () {
                const sql = yield* SqlClient.SqlClient;
                const created = yield* create("Fresh");
                const rows =
                    yield* sql`select * from organization_configurations where organization_id = ${created.id}`;
                // The address name is taken, so the creation fails whole: neither an organization nor a configuration remains.
                const failedCreation = yield* Effect.exit(create("Fresh"));
                const orphans = yield* sql<{
                    count: string;
                }>`select count(*) as count from organization_configurations where organization_id not in (select id from organizations)`;
                const withoutOne = yield* sql<{
                    count: string;
                }>`select count(*) as count from organizations where id not in (select organization_id from organization_configurations)`;
                return { rows, withoutOne: withoutOne[0]?.count, orphans: orphans[0]?.count, failedCreation };
            }).pipe(Effect.orDie),
        );

        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            sandbox_cpu_cores: 2,
            sandbox_memory_gib: 4,
            sandbox_disk_gib: 20,
        });
        expect(failedCreation._tag).toBe("Failure");
        expect(Number(orphans)).toBe(0);
        expect(Number(withoutOne)).toBe(0);
    });

    it("holds explicit numbers with their units and no mode, no named size and no override", async () => {
        const { configuration, columns } = await runtime.runPromise(
            Effect.gen(function* () {
                const created = yield* create("Numbers");
                const configuration = yield* OrganizationConfigurations.use((reader) => reader.current).pipe(
                    Effect.provideService(OrganizationRepository, { id: created.id }),
                );
                return { configuration, columns: yield* columnsOf("organization_configurations") };
            }).pipe(Effect.orDie),
        );

        expect(configuration).toMatchObject({
            sandboxCpuCores: 2,
            sandboxMemoryGib: 4,
            sandboxDiskGib: 20,
        });
        expect(columns).toEqual(
            ["organization_id", "sandbox_cpu_cores", "sandbox_memory_gib", "sandbox_disk_gib"].toSorted(),
        );
    });

    it("refuses a value that is zero, negative or beyond what the platform allows, whichever number it is", async () => {
        const refusals = await runtime.runPromise(
            Effect.gen(function* () {
                const sql = yield* SqlClient.SqlClient;
                const created = yield* create("Strict");
                const columns = ["sandbox_cpu_cores", "sandbox_memory_gib", "sandbox_disk_gib"];
                const refused = [];
                for (const column of columns) {
                    for (const value of [0, -1, 1_000_000]) {
                        const failure =
                            yield* sql`update organization_configurations set ${sql(column)} = ${value} where organization_id = ${created.id}`.pipe(
                                Effect.flip,
                            );
                        refused.push(failure._tag);
                    }
                }
                const [still] = yield* sql<{
                    max: number;
                }>`select sandbox_cpu_cores as max from organization_configurations where organization_id = ${created.id}`;
                return { refused, still: still?.max };
            }).pipe(Effect.orDie),
        );

        expect(refusals.refused).toEqual(Array.from({ length: 9 }, () => "SqlError"));
        expect(refusals.still).toBe(2);
    });

    it("keeps the cloud and the region of an organization's placement and no size", async () => {
        const { placement, columns } = await runtime.runPromise(
            Effect.gen(function* () {
                const created = yield* create("Placed");
                const read = yield* OrganizationDirectory.use((directory) => directory.current).pipe(
                    Effect.provideService(OrganizationRepository, { id: created.id }),
                );
                return { placement: read.placement, columns: yield* columnsOf("organizations") };
            }).pipe(Effect.orDie),
        );

        expect({ cloud: placement.cloud, region: placement.region }).toEqual({
            cloud: "azure",
            region: "swedencentral",
        });
        expect(columns).toContain("placement_cloud");
        expect(columns).toContain("placement_region");
        expect(columns.filter((column) => column.includes("size"))).toEqual([]);
    });

    it("is removed with its organization, and the audit log still records the removal", async () => {
        const { kept, kinds, other } = await runtime.runPromise(
            Effect.gen(function* () {
                const sql = yield* SqlClient.SqlClient;
                const directory = yield* OrganizationDirectory;
                const log = yield* AuditLogRepository;
                const doomed = yield* create("Doomed");
                const survivor = yield* create("Survivor");
                yield* directory
                    .finishPreparation({ status: "ready" }, 1)
                    .pipe(Effect.provideService(OrganizationRepository, { id: doomed.id }));
                yield* directory.startRemoval(doomed.slug);
                yield* directory
                    .finishRemoval(1)
                    .pipe(Effect.provideService(OrganizationRepository, { id: doomed.id }));
                const count = (id: string) =>
                    sql<{
                        count: string;
                    }>`select count(*) as count from organization_configurations where organization_id = ${id}`.pipe(
                        Effect.map((rows) => rows[0]?.count),
                    );
                const kinds = yield* log.list({ project: undefined, before: undefined, limit: 50 }).pipe(
                    Effect.provideService(OrganizationRepository, { id: doomed.id }),
                    Effect.map((entries) => entries.map((entry) => entry.kind)),
                );
                return { kept: yield* count(doomed.id), kinds, other: yield* count(survivor.id) };
            }).pipe(Effect.orDie),
        );

        expect(Number(kept)).toBe(0);
        expect(kinds).toContain("deletion finished");
        expect(Number(other)).toBe(1);
    });

    it("offers no way in to change a value: the reader only reads and the directory has no change of it", async () => {
        const { reader, directory } = await runtime.runPromise(
            Effect.gen(function* () {
                return { reader: yield* OrganizationConfigurations, directory: yield* OrganizationDirectory };
            }),
        );

        expect(Object.keys(reader)).toEqual(["current"]);
        expect(Object.keys(directory).filter((name) => /configuration|limit/i.test(name))).toEqual([]);
    });
});
