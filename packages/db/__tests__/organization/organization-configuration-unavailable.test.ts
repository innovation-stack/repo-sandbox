import {
    OrganizationConfigurationMissing,
    OrganizationConfigurationUnreadable,
} from "@repo-sandbox/domain/organization/errors";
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

const readFor = (id: string) =>
    OrganizationConfigurations.use((reader) => reader.current).pipe(
        Effect.provideService(OrganizationRepository, { id: id as never }),
        Effect.flip,
    );

describe("reading an organization's configuration that is not usable", () => {
    it("fails with a named error when the organization has no configuration", async () => {
        const failure = await runtime.runPromise(
            Effect.gen(function* () {
                const sql = yield* SqlClient.SqlClient;
                const created = yield* create("Without");
                yield* sql`delete from organization_configurations where organization_id = ${created.id}`;
                return yield* readFor(created.id);
            }).pipe(Effect.orDie),
        );

        expect(failure).toBeInstanceOf(OrganizationConfigurationMissing);
    });

    it("fails with a named error when the stored configuration holds a value a configuration may not", async () => {
        const failure = await runtime.runPromise(
            Effect.gen(function* () {
                const sql = yield* SqlClient.SqlClient;
                const created = yield* create("Broken");
                // A row the database's own checks would refuse, as a hand-made or older row could be.
                yield* sql`alter table organization_configurations drop constraint organization_configurations_sandbox_cpu_cores_valid`;
                yield* sql`update organization_configurations set sandbox_cpu_cores = 0 where organization_id = ${created.id}`;
                return yield* readFor(created.id);
            }).pipe(Effect.orDie),
        );

        expect(failure).toBeInstanceOf(OrganizationConfigurationUnreadable);
    });
});
