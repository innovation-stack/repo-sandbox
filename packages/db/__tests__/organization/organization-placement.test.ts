import {
    OrganizationFailureReasonRefused,
    OrganizationStatusMoveRefused,
} from "@repo-sandbox/domain/organization/errors";
import { OrganizationName, OrganizationSlug, Placement } from "@repo-sandbox/domain/organization/model";
import { OrganizationDirectory, OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { Effect, Exit, Layer, ManagedRuntime, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLogRepositoryDb } from "../../src/audit-log/repository";
import { CloudResourceRepositoryDb, OrganizationDirectoryDb } from "../../src/organization/repository";
import { DbTest } from "../../src/testing";

const runtime = ManagedRuntime.make(
    Layer.provideMerge(
        Layer.mergeAll(
            OrganizationDirectoryDb.pipe(Layer.provideMerge(AuditLogRepositoryDb)),
            CloudResourceRepositoryDb,
        ),
        DbTest,
    ),
);
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

const name = Schema.decodeSync(OrganizationName);
const slug = Schema.decodeSync(OrganizationSlug);

const placementOf = ({ placement }: { placement: Placement }) => ({
    cloud: placement.cloud,
    region: placement.region,
});

// An organization placed in Sweden Central, the default before Central India. The default is the domain operation's
// to choose, and this layer never calls it.
const createOrganization = (organization: { name: typeof OrganizationName.Type; slug: typeof OrganizationSlug.Type }) =>
    OrganizationDirectory.use((directory) =>
        directory.create({
            ...organization,
            placement: new Placement({ cloud: "azure", region: "swedencentral" }),
        }),
    );

describe("an organization's placement and status", () => {
    it("start as preparing, and the organization keeps the placement it was given", async () => {
        const { created, reread, otherReread } = await runtime.runPromise(
            Effect.gen(function* () {
                const directory = yield* OrganizationDirectory;
                const created = yield* createOrganization({ name: name("Keeper"), slug: slug("keeper") });
                // Another organization given a different placement does not change the first one's.
                const other = yield* directory.create({
                    name: name("Mover"),
                    slug: slug("mover"),
                    placement: new Placement({ cloud: "azure", region: "uksouth" }),
                });
                const reread = yield* directory.current.pipe(Effect.provideService(OrganizationRepository, created));
                const otherReread = yield* directory.current.pipe(Effect.provideService(OrganizationRepository, other));
                return { created, reread, otherReread };
            }),
        );

        expect(created.status).toBe("preparing");
        expect(placementOf(created)).toEqual({ cloud: "azure", region: "swedencentral" });
        expect(placementOf(reread)).toEqual({ cloud: "azure", region: "swedencentral" });
        expect(otherReread.status).toBe("preparing");
        expect(placementOf(otherReread)).toEqual({ cloud: "azure", region: "uksouth" });
    });

    it("refuse a placement naming an unknown cloud, and take any region the cloud may accept", async () => {
        const refused = await runtime.runPromise(
            Effect.gen(function* () {
                const sql = yield* SqlClient.SqlClient;
                const insert = (cloud: string, region: string, suffix: string) =>
                    sql`insert into organizations (id, name, slug, placement_cloud, placement_region, created_at) values (${Bun.randomUUIDv7()}, ${`Bad ${suffix}`}, ${`bad-${suffix}`}, ${cloud}, ${region}, now())`.pipe(
                        Effect.flip,
                    );
                return { cloud: yield* insert("mars", "swedencentral", "a") };
            }).pipe(Effect.orDie),
        );

        expect(refused.cloud._tag).toBe("SqlError");
        expect(() => Schema.decodeUnknownSync(Placement)({ cloud: "mars", region: "swedencentral" })).toThrow();
        expect(() => Schema.decodeUnknownSync(Placement)({ cloud: "azure", region: "atlantis" })).not.toThrow();
    });

    it("leave neither a placement nor a status when creating the organization fails part way", async () => {
        const { exit, rows } = await runtime.runPromise(
            Effect.gen(function* () {
                const sql = yield* SqlClient.SqlClient;
                yield* createOrganization({ name: name("Original"), slug: slug("original") });
                // The address name is taken, so the single write of the new organization fails.
                const exit = yield* Effect.exit(createOrganization({ name: name("Copycat"), slug: slug("original") }));
                const rows = yield* sql<{ name: string }>`select name from organizations where name = 'Copycat'`;
                return { exit, rows };
            }).pipe(Effect.orDie),
        );

        expect(Exit.isFailure(exit)).toBe(true);
        expect(rows).toEqual([]);
    });

    it("refuse moving a ready organization back to preparing and a failure reason outside the eight", async () => {
        const { backToPreparing, afterBack, afterUnreachable, badReason, afterBad } = await runtime.runPromise(
            Effect.gen(function* () {
                const directory = yield* OrganizationDirectory;
                const readyOne = yield* createOrganization({ name: name("Readied"), slug: slug("readied") });
                const asReady = Effect.provideService(OrganizationRepository, readyOne);
                yield* directory.move({ status: "ready" }).pipe(asReady);
                const backToPreparing = yield* directory.move({ status: "preparing" }).pipe(asReady, Effect.flip);
                const afterBack = yield* directory.current.pipe(asReady);

                const failedOne = yield* createOrganization({ name: name("Broken"), slug: slug("broken") });
                const asFailed = Effect.provideService(OrganizationRepository, failedOne);
                yield* directory.move({ status: "failed", reason: "unreachable" }).pipe(asFailed);
                const afterUnreachable = yield* directory.current.pipe(asFailed);
                const badReason = yield* directory
                    .move({ status: "failed", reason: "cosmic rays" })
                    .pipe(asFailed, Effect.flip);
                const afterBad = yield* directory.current.pipe(asFailed);
                return { backToPreparing, afterBack, afterUnreachable, badReason, afterBad };
            }),
        );

        expect(backToPreparing).toBeInstanceOf(OrganizationStatusMoveRefused);
        expect(afterBack.status).toBe("ready");
        expect(afterUnreachable.status).toBe("failed");
        expect(afterUnreachable.failureReason).toBe("unreachable");
        expect(badReason).toBeInstanceOf(OrganizationFailureReasonRefused);
        expect(afterBad.status).toBe("failed");
        expect(afterBad.failureReason).toBe("unreachable");
    });
});
