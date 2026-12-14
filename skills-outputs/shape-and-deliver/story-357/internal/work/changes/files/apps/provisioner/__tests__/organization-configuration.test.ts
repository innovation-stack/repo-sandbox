import { AuditLogRepositoryDb } from "@repo-sandbox/db/audit-log/repository";
import {
    CloudResourceRepositoryDb,
    OrganizationConfigurationsDb,
    OrganizationDirectoryDb,
} from "@repo-sandbox/db/organization/repository";
import { DbTest } from "@repo-sandbox/db/testing";
import { ProvisioningFailed } from "@repo-sandbox/domain/organization/errors";
import { OrganizationName, OrganizationSlug } from "@repo-sandbox/domain/organization/model";
import { OrganizationDirectory, OrganizationProvisioner } from "@repo-sandbox/domain/organization/ports";
import { Effect, Layer, Logger, ManagedRuntime, References, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DiskImagesDb, LatestReleaseDb } from "@repo-sandbox/db/release/repository";
import { makeInMemoryProvider } from "../src/providers/in-memory-provider";
import { provision } from "../src/provisioning";

const runtime = ManagedRuntime.make(
    Layer.mergeAll(
        OrganizationDirectoryDb,
        CloudResourceRepositoryDb,
        OrganizationConfigurationsDb,
        LatestReleaseDb,
        DiskImagesDb,
    ).pipe(Layer.provideMerge(AuditLogRepositoryDb), Layer.provideMerge(DbTest)),
);
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

const createPreparing = (word: string) =>
    OrganizationDirectory.use((directory) =>
        directory.create({
            name: Schema.decodeSync(OrganizationName)(word),
            slug: Schema.decodeSync(OrganizationSlug)(word),
            placement: { cloud: "azure", region: "swedencentral" },
        }),
    );

/** A provider that counts its calls and prepares nothing: a preparation without a configuration must never reach it. */
const counting = () => {
    let calls = 0;
    const fails = Effect.suspend(() => {
        calls += 1;
        return Effect.fail(new ProvisioningFailed({ reason: "unknown" }));
    });
    const provisioner: OrganizationProvisioner["Service"] = {
        prepare: () => fails,
        copyRelease: () => fails,
        createDiskImage: () => fails,
        remove: () => fails,
    };
    return { provisioner, calls: () => calls };
};

const pass = (provisioner: OrganizationProvisioner["Service"]) =>
    provision().pipe(Effect.provideService(OrganizationProvisioner, provisioner));

const outcomeOf = (slug: string) =>
    Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const [row] = yield* sql<{
            id: string;
            status: string;
            failure_reason: string | null;
        }>`select id, status, failure_reason from organizations where slug = ${slug}`;
        const resources = yield* sql<{
            count: string;
        }>`select count(*) as count from cloud_resources where organization_id = ${row?.id}`;
        return { status: row?.status, reason: row?.failure_reason, resources: Number(resources[0]?.count) };
    });

describe("preparing an organization needs its configuration", () => {
    it("ends the preparation failed with the reason that its configuration is missing, asks the provider for nothing and leaves no resource", async () => {
        const { provisioner, calls } = counting();
        const outcome = await runtime.runPromise(
            Effect.gen(function* () {
                const sql = yield* SqlClient.SqlClient;
                const created = yield* createPreparing("lacking");
                yield* sql`delete from organization_configurations where organization_id = ${created.id}`;
                yield* pass(provisioner);
                return yield* outcomeOf("lacking");
            }).pipe(Effect.orDie),
        );

        expect(outcome).toEqual({ status: "failed", reason: "configuration missing", resources: 0 });
        expect(calls()).toBe(0);
    });

    it("ends the preparation failed with the reason that its configuration cannot be read, asks the provider for nothing and leaves no resource", async () => {
        const { provisioner, calls } = counting();
        const outcome = await runtime.runPromise(
            Effect.gen(function* () {
                const sql = yield* SqlClient.SqlClient;
                const created = yield* createPreparing("garbled");
                yield* sql`alter table organization_configurations drop constraint organization_configurations_sandbox_disk_gib_valid`;
                yield* sql`update organization_configurations set sandbox_disk_gib = -5 where organization_id = ${created.id}`;
                yield* pass(provisioner);
                return yield* outcomeOf("garbled");
            }).pipe(Effect.orDie),
        );

        expect(outcome).toEqual({ status: "failed", reason: "configuration unreadable", resources: 0 });
        expect(calls()).toBe(0);
    });

    it("prepares an organization that has its configuration, ending it ready with its seven cloud resources", async () => {
        const provider = makeInMemoryProvider();
        const outcome = await runtime.runPromise(
            Effect.gen(function* () {
                yield* createPreparing("supplied");
                yield* pass(provider.provisioner);
                return yield* outcomeOf("supplied");
            }).pipe(Effect.orDie),
        );

        expect(outcome).toEqual({ status: "ready", reason: null, resources: 7 });
    });

    it("writes logs that hold only ids and counts while it prepares an organization", async () => {
        const provider = makeInMemoryProvider();
        const lines: { message: unknown; annotations: Record<string, unknown> }[] = [];
        const collector = Logger.make((options) => {
            lines.push({
                message: options.message,
                annotations: { ...options.fiber.getRef(References.CurrentLogAnnotations) },
            });
        });

        const outcome = await runtime.runPromise(
            Effect.gen(function* () {
                yield* createPreparing("equipped");
                yield* pass(provider.provisioner).pipe(Effect.provide(Logger.layer([collector])));
                return yield* outcomeOf("equipped");
            }).pipe(Effect.orDie),
        );

        expect(outcome).toEqual({ status: "ready", reason: null, resources: 7 });
        expect(lines.length).toBeGreaterThan(0);
        const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
        for (const line of lines) {
            for (const value of Object.values(line.annotations)) {
                expect(typeof value === "number" || (typeof value === "string" && uuid.test(value))).toBe(true);
            }
        }
        expect(JSON.stringify(lines)).not.toMatch(/https?:|azure|swedencentral|secret|token|password/i);
    });
});
