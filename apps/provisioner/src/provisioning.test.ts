import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import { AuditLogRepositoryDb } from "@repo-sandbox/db/audit-log/repository";
import {
    CloudResourceRepositoryDb,
    OrganizationConfigurationsDb,
    OrganizationDirectoryDb,
} from "@repo-sandbox/db/organization/repository";
import { DbTest } from "@repo-sandbox/db/testing";
import { DiskImagesDb, LatestReleaseDb } from "@repo-sandbox/db/release/repository";
import { ProvisioningFailed } from "@repo-sandbox/domain/organization/errors";
import {
    CloudResource,
    OrganizationName,
    OrganizationSlug,
    Placement,
    type FailureReason,
} from "@repo-sandbox/domain/organization/model";
import {
    CloudResourceRepository,
    OrganizationDirectory,
    OrganizationProvisioner,
    OrganizationRepository,
} from "@repo-sandbox/domain/organization/ports";
import { SqlClient } from "effect/sql";
import { Duration, Effect, Fiber, Layer, ManagedRuntime, Schema } from "effect";
import { TestClock } from "effect/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeInMemoryProvider } from "./providers/in-memory-provider";
import { provision, type Limits } from "./provisioning";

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

const placement = new Placement({ cloud: "azure", region: "swedencentral" });

// A new organization, preparing as every one is when created; the limit is far above what this file makes.
const createPreparing = (word: string) =>
    OrganizationDirectory.use((directory) =>
        directory.create({
            name: Schema.decodeSync(OrganizationName)(word),
            slug: Schema.decodeSync(OrganizationSlug)(word.replaceAll(" ", "-")),
            placement,
        }),
    );

type Provider = OrganizationProvisioner["Service"];

/** A provider that answers the failures in turn, one per call, then lets the in-memory provider prepare. */
const failingThen = (failures: readonly (typeof FailureReason.Type)[]) => {
    const inMemory = makeInMemoryProvider();
    let calls = 0;
    const times: number[] = [];
    const provisioner: Provider = {
        ...inMemory.provisioner,
        prepare: (organization, kind) =>
            Effect.clockWith((clock) => clock.currentTimeMillis).pipe(
                Effect.flatMap((now) => {
                    times.push(now);
                    const failure = failures[calls];
                    calls += 1;
                    return failure === undefined
                        ? inMemory.provisioner.prepare(organization, kind)
                        : Effect.fail(new ProvisioningFailed({ reason: failure }));
                }),
            ),
    };
    return { provisioner, calls: () => calls, waited: () => (times.at(-1) ?? 0) - (times[0] ?? 0) };
};

/** A provider that fails with the reason on every call. */
const alwaysFailing = (reason: typeof FailureReason.Type) => {
    let calls = 0;
    const fails = Effect.suspend(() => {
        calls += 1;
        return Effect.fail(new ProvisioningFailed({ reason }));
    });
    const provisioner: Provider = {
        prepare: () => fails,
        copyRelease: () => fails,
        createDiskImage: () => fails,
        remove: () => fails,
    };
    return { provisioner, calls: () => calls };
};

/**
 * One pass of the provisioner on a clock the test moves a second at a time, so the waits between attempts cost no
 * time; answers how many seconds it took the pass to end, and how it ended.
 */
const runPass = (provisioner: Provider, step = Duration.seconds(1), limits?: Limits) =>
    Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(provision(limits));
        let seconds = 0;
        while (fiber.pollUnsafe() === undefined) {
            yield* TestClock.adjust(step);
            seconds += Duration.toSeconds(step);
            yield* Effect.promise(() => Bun.sleep(2));
        }
        return { seconds, exit: yield* Fiber.await(fiber) };
    }).pipe(Effect.provide(TestClock.layer()), Effect.provideService(OrganizationProvisioner, provisioner));

const read = (slug: string) =>
    Effect.gen(function* () {
        const organization = yield* OrganizationDirectory.use((directory) =>
            directory.getBySlug(Schema.decodeSync(OrganizationSlug)(slug.replaceAll(" ", "-"))),
        );
        const scoped = Effect.provideService(OrganizationRepository, { id: organization.id });
        const entries = yield* AuditLogRepository.use((log) =>
            log.list({ project: undefined, before: undefined, limit: 50 }),
        ).pipe(scoped);
        const resources = yield* CloudResourceRepository.use((repository) => repository.list).pipe(scoped);
        return {
            id: organization.id,
            status: organization.status,
            failureReason: organization.failureReason,
            // Oldest first, as they happened.
            audit: entries.map((entry) => [entry.kind, entry.attempt, entry.reason] as const).reverse(),
            resources,
        };
    });

describe("preparing the organizations that are preparing", () => {
    it("ends an organization failed with its own reason, and asks the provider for nothing, when its configuration is missing", async () => {
        const { provisioner, calls } = alwaysFailing("unknown");

        const result = await runtime.runPromise(
            Effect.gen(function* () {
                const created = yield* createPreparing("no configuration");
                const sql = yield* SqlClient.SqlClient;
                yield* sql`delete from organization_configurations where organization_id = ${created.id}`;
                yield* runPass(provisioner);
                return yield* read("no configuration");
            }).pipe(Effect.orDie),
        );

        expect(result.status).toBe("failed");
        expect(result.failureReason).toBe("configuration missing");
        expect(calls()).toBe(0);
        expect(result.audit.map(([kind]) => kind)).toEqual([
            "organization created",
            "preparation started",
            "preparation failed",
        ]);
    });

    it("ends an organization ready when the provider succeeds", async () => {
        const { provisioner } = makeInMemoryProvider();

        const result = await runtime.runPromise(
            Effect.gen(function* () {
                yield* createPreparing("succeeds");
                yield* runPass(provisioner);
                return yield* read("succeeds");
            }),
        );

        expect(result.status).toBe("ready");
        expect(result.failureReason).toBeNull();
    });

    it("ends an organization ready after the waits when the provider is unreachable twice and then succeeds", async () => {
        const flaky = failingThen(["unreachable", "unreachable"]);

        const result = await runtime.runPromise(
            Effect.gen(function* () {
                yield* createPreparing("heals");
                yield* runPass(flaky.provisioner);
                return yield* read("heals");
            }),
        );

        expect(result.status).toBe("ready");
        // The two failures of the first step, then one call for each of the four kinds.
        expect(flaky.calls()).toBe(2 + CloudResource.fields.kind.literals.length);
        // The waits are 5 and 10 seconds, each varying by 20 percent either side.
        expect(flaky.waited()).toBeGreaterThanOrEqual(12_000);
    });

    it("ends an organization failed at once with the reason, and never retries, when the provider fails with a reason that needs a person", async () => {
        const reasons = ["unauthorized", "forbidden", "misconfigured", "unknown"] as const;

        const results = await runtime.runPromise(
            Effect.gen(function* () {
                const found = [];
                for (const reason of reasons) {
                    const refusing = alwaysFailing(reason);
                    yield* createPreparing(reason);
                    yield* runPass(refusing.provisioner);
                    found.push({
                        reason,
                        calls: refusing.calls(),
                        organization: yield* read(reason),
                    });
                }
                return found;
            }),
        );

        expect(results.map((r) => [r.organization.status, r.organization.failureReason, r.calls])).toEqual(
            reasons.map((reason) => ["failed", reason, 1]),
        );
    });

    it("ends an organization failed with quota exceeded when the provider keeps failing with it until the retries run out", async () => {
        const throttled = alwaysFailing("quota exceeded");

        const result = await runtime.runPromise(
            Effect.gen(function* () {
                yield* createPreparing("throttled");
                yield* runPass(throttled.provisioner, Duration.seconds(10));
                return yield* read("throttled");
            }),
        );

        expect(result.status).toBe("failed");
        expect(result.failureReason).toBe("quota exceeded");
        expect(throttled.calls()).toBeGreaterThan(1);
    });

    it("keeps each resource as it is made, one of each kind, and asks the provider only for the kinds not kept after a kill", async () => {
        const provider = makeInMemoryProvider();
        const calls: string[] = [];
        const counted: Provider = {
            ...provider.provisioner,
            prepare: (organization, kind) => {
                calls.push(kind);
                return provider.provisioner.prepare(organization, kind);
            },
        };
        const kinds = CloudResource.fields.kind.literals;
        // The first provisioner is stopped, as a kill would, while it makes the third kind, before its address was kept.
        const stoppedAt = kinds[2];

        const { killed, afterKill, restarted, id, held } = await runtime.runPromise(
            Effect.gen(function* () {
                const created = yield* createPreparing("killed");
                yield* runPass({
                    ...counted,
                    prepare: (organization, kind) => {
                        if (kind === stoppedAt) {
                            provider.steer.stopMidway();
                        }
                        return counted.prepare(organization, kind);
                    },
                });
                const afterKill = yield* read("killed");
                const callsBefore = calls.length;
                const killed = calls.slice();
                yield* runPass(counted);
                return {
                    killed,
                    afterKill,
                    restarted: { ...(yield* read("killed")), calls: calls.slice(callsBefore) },
                    id: created.id,
                    held: provider.resourcesOf(created.id),
                };
            }),
        );

        expect(killed).toEqual(kinds.slice(0, 3));
        expect(afterKill.status).toBe("preparing");
        expect(afterKill.resources.map((resource) => resource.kind).sort()).toEqual(kinds.slice(0, 2).sort());
        expect(restarted.calls).toEqual(kinds.slice(2));
        expect(restarted.status).toBe("ready");
        expect(restarted.resources.map((resource) => resource.kind).sort()).toEqual([...kinds].sort());
        expect(Object.fromEntries(restarted.resources.map((resource) => [resource.kind, resource.address]))).toEqual(
            Object.fromEntries(kinds.map((kind) => [kind, held.get(kind)?.address])),
        );
        expect([...held.values()].every((resource) => resource.addressGiven)).toBe(true);
        expect(id).toBe(restarted.id);
        // The restart is the second attempt, which the audit log keeps apart from the first.
        expect(
            restarted.audit.filter(([kind]) => kind === "preparation started").map(([, attempt]) => attempt),
        ).toEqual([1, 2]);
        expect(
            restarted.audit.filter(([kind]) => kind === "preparation succeeded").map(([, attempt]) => attempt),
        ).toEqual([2]);
    });

    it("ends an organization failed with the reason timeout, and stops asking the provider, when its preparation outlasts its limit", async () => {
        const provider = makeInMemoryProvider();
        provider.steer.slow(Duration.minutes(10));

        const result = await runtime.runPromise(
            Effect.gen(function* () {
                yield* createPreparing("too slow");
                yield* runPass(provider.provisioner, Duration.seconds(30), {
                    preparation: Duration.minutes(1),
                    removal: Duration.minutes(1),
                });
                return yield* read("too slow");
            }),
        );

        expect(result.status).toBe("failed");
        expect(result.failureReason).toBe("timeout");
        expect(result.audit.map(([kind, , reason]) => [kind, reason]).at(-1)).toEqual([
            "preparation failed",
            "timeout",
        ]);
    });

    it("keeps an audit log entry for the start, and for the success or the failure, with the attempt and the failure's reason", async () => {
        const { provisioner } = makeInMemoryProvider();
        const refusing = alwaysFailing("forbidden");

        const { succeeded, failed } = await runtime.runPromise(
            Effect.gen(function* () {
                yield* createPreparing("audited ok");
                yield* runPass(provisioner);
                yield* createPreparing("audited failed");
                yield* runPass(refusing.provisioner);
                return { succeeded: yield* read("audited ok"), failed: yield* read("audited failed") };
            }),
        );

        expect(succeeded.audit.map(([kind, , reason]) => [kind, reason])).toEqual([
            ["organization created", null],
            ["preparation started", null],
            ["preparation succeeded", null],
        ]);
        expect(failed.audit.map(([kind, , reason]) => [kind, reason])).toEqual([
            ["organization created", null],
            ["preparation started", null],
            ["preparation failed", "forbidden"],
        ]);
        // The start and its end are the first attempt.
        const attempts = (audit: typeof failed.audit) =>
            audit.filter(([kind]) => kind.startsWith("preparation")).map(([, attempt]) => attempt);
        expect(attempts(succeeded.audit)).toEqual([1, 1]);
        expect(attempts(failed.audit)).toEqual([1, 1]);
    });
});

/** Starts the deletion of an organization that is ready or failed, as the api does, with the entry it saves. */
const startDeleting = (slug: string) =>
    OrganizationDirectory.use((directory) =>
        directory.startRemoval(Schema.decodeSync(OrganizationSlug)(slug.replaceAll(" ", "-"))),
    );

describe("removing the organizations that are deleting", () => {
    it("removes the organization's resources from the cloud first, and only then its saved resources and its record, with the entry that the deletion finished", async () => {
        const provider = makeInMemoryProvider();
        const seen: boolean[] = [];

        const { before, after, audit, held } = await runtime.runPromise(
            Effect.gen(function* () {
                const directory = yield* OrganizationDirectory;
                const slug = Schema.decodeSync(OrganizationSlug)("removed");
                // Looks at the organization's record at the moment the cloud is asked to remove its resources.
                const watched: Provider = {
                    ...provider.provisioner,
                    remove: (organization) =>
                        directory.getBySlug(slug).pipe(
                            Effect.orDie,
                            Effect.tap((still) => Effect.sync(() => seen.push(still.status === "deleting"))),
                            Effect.andThen(provider.provisioner.remove(organization)),
                        ),
                };
                const created = yield* createPreparing("removed");
                yield* runPass(provider.provisioner);
                const before = yield* read("removed");
                yield* startDeleting("removed");
                yield* runPass(watched);
                const found = yield* directory.getBySlug(slug).pipe(Effect.flip);
                const entries = yield* AuditLogRepository.use((log) =>
                    log.list({ project: undefined, before: undefined, limit: 50 }),
                ).pipe(Effect.provideService(OrganizationRepository, { id: created.id }));
                const kept = yield* CloudResourceRepository.use((repository) => repository.list).pipe(
                    Effect.provideService(OrganizationRepository, { id: created.id }),
                );
                return {
                    before,
                    after: { found, kept },
                    audit: entries.map((entry) => [entry.kind, entry.attempt] as const).reverse(),
                    held: provider.resourcesOf(created.id),
                };
            }),
        );

        expect(before.resources).toHaveLength(CloudResource.fields.kind.literals.length);
        expect(seen).toEqual([true]);
        expect(after.found._tag).toBe("OrganizationNotFound");
        expect(after.kept).toEqual([]);
        expect(held.size).toBe(0);
        expect(audit.slice(-2)).toEqual([
            ["deletion started", 1],
            ["deletion finished", 1],
        ]);
    });

    it("ends an organization deletion failed with the reason, keeps its resources and record, and removes them when deleting is asked again", async () => {
        const provider = makeInMemoryProvider();

        const result = await runtime.runPromise(
            Effect.gen(function* () {
                yield* createPreparing("stuck");
                yield* runPass(provider.provisioner);
                yield* startDeleting("stuck");
                provider.steer.fail("forbidden");
                yield* runPass(provider.provisioner);
                const failed = yield* read("stuck");
                provider.steer.heal();
                yield* startDeleting("stuck");
                const retrying = yield* read("stuck");
                yield* runPass(provider.provisioner);
                const gone = yield* OrganizationDirectory.use((directory) =>
                    directory.getBySlug(Schema.decodeSync(OrganizationSlug)("stuck")),
                ).pipe(Effect.flip);
                return { failed, retrying, gone };
            }),
        );

        expect(result.failed.status).toBe("deletion failed");
        expect(result.failed.failureReason).toBe("forbidden");
        expect(result.failed.resources).toHaveLength(CloudResource.fields.kind.literals.length);
        expect(result.failed.audit.slice(-2).map(([kind, attempt, reason]) => [kind, attempt, reason])).toEqual([
            ["deletion started", 1, null],
            ["deletion failed", 1, "forbidden"],
        ]);
        expect(result.retrying.status).toBe("deleting");
        expect(result.retrying.audit.at(-1)).toEqual(["deletion started", 2, null]);
        expect(result.gone._tag).toBe("OrganizationNotFound");
    });
});
