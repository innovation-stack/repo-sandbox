import { OrganizationConfigurationMissing } from "@repo-sandbox/domain/organization/errors";
import { configurationCeilings, OrganizationName, OrganizationSlug } from "@repo-sandbox/domain/organization/model";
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
    Layer.mergeAll(
        OrganizationDirectoryDb.pipe(Layer.provideMerge(AuditLogRepositoryDb)),
        OrganizationConfigurationsDb,
    ).pipe(Layer.provideMerge(DbTest)),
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

describe("an organization's configuration", () => {
    it("is created with the organization, holds explicit numbers and goes with it", async () => {
        const { configuration, kept, columns } = await runtime.runPromise(
            Effect.gen(function* () {
                const sql = yield* SqlClient.SqlClient;
                const directory = yield* OrganizationDirectory;
                const created = yield* create("Configured");
                const configuration = yield* OrganizationConfigurations.use((reader) => reader.current).pipe(
                    Effect.provideService(OrganizationRepository, { id: created.id }),
                );
                yield* directory
                    .move({ status: "ready" })
                    .pipe(Effect.provideService(OrganizationRepository, { id: created.id }));
                yield* directory.startRemoval(created.slug);
                yield* directory
                    .finishRemoval(1)
                    .pipe(Effect.provideService(OrganizationRepository, { id: created.id }));
                const kept = yield* sql<{
                    count: string;
                }>`select count(*) as count from organization_configurations where organization_id = ${created.id}`;
                const columns = yield* sql<{
                    column_name: string;
                }>`select column_name from information_schema.columns where table_name = 'organization_configurations'`;
                return { configuration, kept: kept[0]?.count, columns: columns.length };
            }).pipe(Effect.orDie),
        );

        expect(configuration).toMatchObject({
            sandboxCpuCores: 2,
            sandboxMemoryGib: 4,
            sandboxDiskGib: 20,
        });
        // No mode, no named size and no override: only the organization and the three numbers.
        expect(columns).toBe(4);
        expect(Number(kept)).toBe(0);
    });

    it("refuses a number that is zero, negative or above its ceiling, and a missing configuration is named", async () => {
        const { refused, missing } = await runtime.runPromise(
            Effect.gen(function* () {
                const sql = yield* SqlClient.SqlClient;
                const created = yield* create("Limited");
                const refuse = (value: number) =>
                    sql`update organization_configurations set sandbox_cpu_cores = ${value} where organization_id = ${created.id}`.pipe(
                        Effect.flip,
                        Effect.map((error) => error._tag),
                    );
                const refused = [
                    yield* refuse(0),
                    yield* refuse(-1),
                    yield* refuse(configurationCeilings.sandboxCpuCores + 1),
                ];
                yield* sql`delete from organization_configurations where organization_id = ${created.id}`;
                const missing = yield* OrganizationConfigurations.use((reader) => reader.current).pipe(
                    Effect.provideService(OrganizationRepository, { id: created.id }),
                    Effect.flip,
                );
                return { refused, missing };
            }).pipe(Effect.orDie),
        );

        expect(refused).toEqual(["SqlError", "SqlError", "SqlError"]);
        expect(missing).toBeInstanceOf(OrganizationConfigurationMissing);
    });
});
