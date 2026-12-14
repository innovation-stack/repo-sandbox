import { AuditLogRepositoryDb } from "@repo-sandbox/db/audit-log/repository";
import {
    CloudResourceRepositoryDb,
    OrganizationConfigurationsDb,
    OrganizationDirectoryDb,
} from "@repo-sandbox/db/organization/repository";
import { ProjectRepositoryDb } from "@repo-sandbox/db/project/repository";
import { ProvisionerLockDb } from "@repo-sandbox/db/provisioner-lock";
import { DiskImagesDb, LatestReleaseDb } from "@repo-sandbox/db/release/repository";
import { DbTest } from "@repo-sandbox/db/testing";
import {
    OrganizationHasProjects,
    OrganizationStillPreparing,
    ProvisionerAlreadyRunning,
    ProvisioningFailed,
} from "@repo-sandbox/domain/organization/errors";
import { OrganizationName, OrganizationSlug, Placement, type Organization } from "@repo-sandbox/domain/organization/model";
import {
    CloudResourceRepository,
    OrganizationDirectory,
    OrganizationProvisioner,
    OrganizationRepository,
    ProvisionerLock,
} from "@repo-sandbox/domain/organization/ports";
import { ProjectName } from "@repo-sandbox/domain/project/model";
import { ProjectRepository } from "@repo-sandbox/domain/project/ports";
import { Duration, Effect, Fiber, Layer, Logger, ManagedRuntime, References, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeInMemoryProvider } from "../src/providers/in-memory-provider";
import { makeProvisioning, provision, type Limits } from "../src/provisioning";

// The provisioner's pass over a real database with the in-memory provider: what an organization shows and keeps while it
// is prepared and while it is removed.

const runtime = ManagedRuntime.make(
    Layer.mergeAll(
        OrganizationDirectoryDb,
        CloudResourceRepositoryDb,
        OrganizationConfigurationsDb,
        ProjectRepositoryDb,
        ProvisionerLockDb,
        LatestReleaseDb,
        DiskImagesDb,
    ).pipe(Layer.provideMerge(AuditLogRepositoryDb), Layer.provideMerge(DbTest)),
);
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

type Provider = OrganizationProvisioner["Service"];

const kindsInOrder = [
    "resource group",
    "audit workspace",
    "secret store",
    "organization network",
    "sandbox group",
    "organization registry",
    "file store",
] as const;
const placement = new Placement({ cloud: "azure", region: "swedencentral" });

const slugOf = (word: string) => Schema.decodeSync(OrganizationSlug)(word.replaceAll(" ", "-"));

const createPreparing = (word: string) =>
    OrganizationDirectory.use((directory) =>
        directory.create({ name: Schema.decodeSync(OrganizationName)(word), slug: slugOf(word), placement }),
    );

const startDeleting = (word: string) => OrganizationDirectory.use((directory) => directory.startRemoval(slugOf(word)));

type Id = Organization["id"];

const inScope = (id: Id) => Effect.provideService(OrganizationRepository, { id });

const keptOf = (id: Id) =>
    CloudResourceRepository.use((resources) => resources.list).pipe(
        inScope(id),
        Effect.map((resources) => resources.map(({ kind, address }) => ({ kind, address }))),
    );

const statusOf = (word: string) =>
    OrganizationDirectory.use((directory) => directory.getBySlug(slugOf(word))).pipe(
        Effect.map((organization) => ({ status: organization.status, reason: organization.failureReason })),
    );

const auditKinds = (id: Id) =>
    SqlClient.SqlClient.use(
        (sql) => sql<{ kind: string }>`select kind from audit_log_entries where organization_id = ${id} order by id`,
    ).pipe(Effect.map((rows) => rows.map(({ kind }) => kind)));

const countOf = (table: "organizations" | "cloud_resources", id: Id) =>
    SqlClient.SqlClient.use((sql) =>
        table === "organizations"
            ? sql<{ count: string }>`select count(*) as count from organizations where id = ${id}`
            : sql<{ count: string }>`select count(*) as count from cloud_resources where organization_id = ${id}`,
    ).pipe(Effect.map((rows) => Number(rows[0]?.count)));

/** One pass of the provisioner, to its end or to the point it is stopped at. */
const pass = (provisioner: Provider, limits?: Limits) =>
    Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(provision(limits));
        return yield* Fiber.await(fiber);
    }).pipe(Effect.provideService(OrganizationProvisioner, provisioner));

const shortLimits: Limits = { preparation: Duration.millis(300), removal: Duration.minutes(1) };

/**
 * Starts the removal of a ready organization as `startRemoval` does, but with an entry saved as if the time had passed:
 * the audit log refuses a change to an entry, so the entry is written with the older time.
 */
const startDeletingSince = (word: string, id: Id, seconds: number) =>
    SqlClient.SqlClient.use((sql) =>
        sql`update organizations set status = 'deleting' where id = ${id}`.pipe(
            Effect.andThen(
                sql`insert into audit_log_entries (id, organization_id, kind, attempt, occurred_at) values (${Bun.randomUUIDv7()}, ${id}, 'deletion started', 1, now() - make_interval(secs => ${seconds}))`,
            ),
        ),
    ).pipe(Effect.andThen(statusOf(word)));

/** A provider that tells what it was asked, and what the organization kept at the moment it was asked. */
const watching = (inner: Provider) => {
    const asked: { kind: string; keptBefore: string[] }[] = [];
    const returned = new Map<string, string>();
    const provisioner: Provider = {
        ...inner,
        prepare: (organization, kind) =>
            Effect.promise(() => runtime.runPromise(keptOf(organization.id))).pipe(
                Effect.tap((kept) =>
                    Effect.sync(() => asked.push({ kind, keptBefore: kept.map((each) => each.kind) })),
                ),
                Effect.andThen(inner.prepare(organization, kind)),
                Effect.tap((resource) => Effect.sync(() => returned.set(resource.kind, resource.address))),
            ),
    };
    return { provisioner, asked, returned };
};

describe("preparing an organization", () => {
    it("keeps each cloud resource with its kind and address as soon as it is made, one record per kind, and shows the organization ready", async () => {
        const provider = makeInMemoryProvider();
        const watched = watching(provider.provisioner);

        const outcome = await runtime.runPromise(
            Effect.gen(function* () {
                const created = yield* createPreparing("recorded");
                yield* pass(watched.provisioner);
                return { id: created.id, kept: yield* keptOf(created.id), shown: yield* statusOf("recorded") };
            }).pipe(Effect.orDie),
        );

        expect(watched.asked.map(({ kind }) => kind)).toEqual(kindsInOrder);
        // Each step starts with what the steps before it made already kept.
        expect(watched.asked.map(({ keptBefore }) => keptBefore)).toEqual([
            [],
            kindsInOrder.slice(0, 1).toSorted(),
            kindsInOrder.slice(0, 2).toSorted(),
            kindsInOrder.slice(0, 3).toSorted(),
            kindsInOrder.slice(0, 4).toSorted(),
            kindsInOrder.slice(0, 5).toSorted(),
            kindsInOrder.slice(0, 6).toSorted(),
        ]);
        expect(outcome.kept.map(({ kind }) => kind)).toEqual([...kindsInOrder].toSorted());
        for (const { kind, address } of outcome.kept) {
            expect(address).toBe(watched.returned.get(kind));
            expect(address).not.toBe("");
        }
        expect(outcome.shown).toEqual({ status: "ready", reason: null });
    });

    it("runs only the steps whose resources are not kept when it picks the organization up again, and finishes", async () => {
        const provider = makeInMemoryProvider();
        const watched = watching(provider.provisioner);

        const outcome = await runtime.runPromise(
            Effect.gen(function* () {
                const created = yield* createPreparing("picked up");
                // What an earlier run kept before it stopped: the first two steps.
                for (const kind of kindsInOrder.slice(0, 2)) {
                    const resource = yield* provider.provisioner.prepare(created, kind);
                    yield* CloudResourceRepository.use((resources) => resources.record(resource)).pipe(
                        inScope(created.id),
                    );
                }
                yield* pass(watched.provisioner);
                return { id: created.id, kept: yield* keptOf(created.id), shown: yield* statusOf("picked up") };
            }).pipe(Effect.orDie),
        );

        expect(watched.asked.map(({ kind }) => kind)).toEqual(kindsInOrder.slice(2));
        expect(outcome.kept.map(({ kind }) => kind).toSorted()).toEqual([...kindsInOrder].toSorted());
        expect(outcome.shown).toEqual({ status: "ready", reason: null });
    });

    it("repeats without error a step that succeeded in the cloud but was not kept, and keeps the same resource", async () => {
        const provider = makeInMemoryProvider();

        const outcome = await runtime.runPromise(
            Effect.gen(function* () {
                const created = yield* createPreparing("half done");
                // The provisioner stops after the cloud made the first resource and before its address was kept.
                provider.steer.stopMidway();
                yield* pass(provider.provisioner);
                const keptAtStop = yield* keptOf(created.id);
                const atStop = yield* statusOf("half done");
                const second = yield* pass(provider.provisioner);
                return {
                    id: created.id,
                    keptAtStop,
                    atStop,
                    second: second._tag,
                    kept: yield* keptOf(created.id),
                    shown: yield* statusOf("half done"),
                };
            }).pipe(Effect.orDie),
        );

        expect(outcome.keptAtStop).toEqual([]);
        expect(outcome.atStop.status).toBe("preparing");
        expect(outcome.second).toBe("Success");
        expect(outcome.shown).toEqual({ status: "ready", reason: null });
        expect(outcome.kept.map(({ kind }) => kind)).toEqual([...kindsInOrder].toSorted());
        // The cloud holds one resource of each kind, not a second one made by the repeat.
        expect(provider.resourcesOf(outcome.id).size).toBe(kindsInOrder.length);
        expect(outcome.kept.find(({ kind }) => kind === "resource group")?.address).toBe(
            provider.resourcesOf(outcome.id).get("resource group")?.address,
        );
    });

    it("shows the organization failed with the reason timeout when its preparation exceeds its set time", async () => {
        const provider = makeInMemoryProvider();
        provider.steer.slow(Duration.seconds(30));

        const shown = await runtime.runPromise(
            Effect.gen(function* () {
                yield* createPreparing("too slow");
                yield* pass(provider.provisioner, shortLimits);
                return yield* statusOf("too slow");
            }).pipe(Effect.orDie),
        );

        expect(shown).toEqual({ status: "failed", reason: "timeout" });
    });

    it("handles several organizations one at a time and loses none", async () => {
        const provider = makeInMemoryProvider();
        let running = 0;
        let mostAtOnce = 0;
        const oneAtATime = <A>(effect: Effect.Effect<A, ProvisioningFailed>) =>
            Effect.suspend(() => {
                running += 1;
                mostAtOnce = Math.max(mostAtOnce, running);
                return Effect.sleep(Duration.millis(5)).pipe(
                    Effect.andThen(effect),
                    Effect.ensuring(Effect.sync(() => (running -= 1))),
                );
            });
        const provisioner: Provider = {
            prepare: (organization, kind) => oneAtATime(provider.provisioner.prepare(organization, kind)),
            copyRelease: provider.provisioner.copyRelease,
            createDiskImage: provider.provisioner.createDiskImage,
            remove: (organization) => oneAtATime(provider.provisioner.remove(organization)),
        };
        const words = ["crowd one", "crowd two", "crowd three"];

        const shown = await runtime.runPromise(
            Effect.gen(function* () {
                for (const word of words) {
                    yield* createPreparing(word);
                }
                yield* pass(provisioner);
                const prepared = yield* Effect.forEach(words, statusOf);
                for (const word of words) {
                    yield* startDeleting(word);
                }
                yield* pass(provisioner);
                const gone = yield* Effect.forEach(words, (word) =>
                    OrganizationDirectory.use((directory) => directory.getBySlug(slugOf(word))).pipe(
                        Effect.map(() => "still there"),
                        Effect.catchTag("OrganizationNotFound", () => Effect.succeed("gone")),
                    ),
                );
                return { prepared, gone };
            }).pipe(Effect.orDie),
        );

        expect(shown.prepared.map(({ status }) => status)).toEqual(["ready", "ready", "ready"]);
        expect(shown.gone).toEqual(["gone", "gone", "gone"]);
        expect(mostAtOnce).toBe(1);
    });

    it("hands an organization created while others are being prepared a turn at the next pass, up to the concurrency, and prepares none twice", async () => {
        const inner = makeInMemoryProvider();
        inner.steer.slow(Duration.millis(100));
        let running = 0;
        let mostAtOnce = 0;
        const askedFor = new Map<string, number>();
        const provisioner: Provider = {
            ...inner.provisioner,
            prepare: (organization, kind) =>
                Effect.suspend(() => {
                    running += 1;
                    mostAtOnce = Math.max(mostAtOnce, running);
                    askedFor.set(organization.id, (askedFor.get(organization.id) ?? 0) + 1);
                    return inner.provisioner
                        .prepare(organization, kind)
                        .pipe(Effect.ensuring(Effect.sync(() => (running -= 1))));
                }),
        };

        const outcome = await runtime.runPromise(
            Effect.scoped(
                Effect.gen(function* () {
                    const provisioning = yield* makeProvisioning(undefined, 2);
                    const first = yield* createPreparing("turn one");
                    yield* provisioning.pass;
                    const second = yield* createPreparing("turn two");
                    yield* provisioning.pass;
                    const third = yield* createPreparing("turn three");
                    yield* provisioning.pass;
                    const mostWhileHandingOver = mostAtOnce;
                    yield* provisioning.settled;
                    return {
                        mostWhileHandingOver,
                        statuses: yield* Effect.forEach(["turn one", "turn two", "turn three"], statusOf),
                        asked: [first, second, third].map(({ id }) => askedFor.get(id)),
                    };
                }),
            ).pipe(Effect.provideService(OrganizationProvisioner, provisioner), Effect.orDie),
        );

        // The second was handed a turn while the first was still being prepared, and the third waited for a free one.
        expect(outcome.mostWhileHandingOver).toBe(2);
        expect(mostAtOnce).toBe(2);
        expect(outcome.statuses.map(({ status }) => status)).toEqual(["ready", "ready", "ready"]);
        expect(outcome.asked).toEqual([kindsInOrder.length, kindsInOrder.length, kindsInOrder.length]);
    });

    it("refuses a second provisioner while one is running", async () => {
        const refused = await runtime.runPromise(
            Effect.scoped(
                Effect.gen(function* () {
                    const lock = yield* ProvisionerLock;
                    yield* lock.acquire;
                    return yield* Effect.scoped(lock.acquire).pipe(Effect.flip);
                }),
            ),
        );

        expect(refused).toBeInstanceOf(ProvisionerAlreadyRunning);
    });
});

describe("deleting an organization", () => {
    it("shows a ready organization with no project as deleting and keeps its name and address name reserved", async () => {
        const provider = makeInMemoryProvider();

        const outcome = await runtime.runPromise(
            Effect.gen(function* () {
                const directory = yield* OrganizationDirectory;
                yield* createPreparing("reserved");
                yield* pass(provider.provisioner);
                yield* startDeleting("reserved");
                const shown = yield* statusOf("reserved");
                const nameFree = yield* directory.isNameFree(Schema.decodeSync(OrganizationName)("Reserved"));
                const taken = yield* directory.addressNamesFrom("reserved");
                return { shown, nameFree, taken: [...taken] };
            }).pipe(Effect.orDie),
        );

        expect(outcome.shown.status).toBe("deleting");
        expect(outcome.nameFree).toBe(false);
        expect(outcome.taken).toContain("reserved");
    });

    it("shows a failed organization with no project as deleting", async () => {
        const provider = makeInMemoryProvider();
        provider.steer.fail("forbidden");

        const shown = await runtime.runPromise(
            Effect.gen(function* () {
                yield* createPreparing("failed first");
                yield* pass(provider.provisioner);
                const failed = yield* statusOf("failed first");
                yield* startDeleting("failed first");
                return { failed, deleting: yield* statusOf("failed first") };
            }).pipe(Effect.orDie),
        );

        expect(shown.failed.status).toBe("failed");
        expect(shown.deleting.status).toBe("deleting");
    });

    it("refuses to delete an organization still preparing, and one that has a project, and leaves both as they are", async () => {
        const provider = makeInMemoryProvider();

        const outcome = await runtime.runPromise(
            Effect.gen(function* () {
                const withProject = yield* createPreparing("with project");
                yield* pass(provider.provisioner);
                yield* createPreparing("still preparing");
                const preparing = yield* startDeleting("still preparing").pipe(Effect.flip);
                yield* ProjectRepository.use((projects) =>
                    projects.create(Schema.decodeSync(ProjectName)("Shop")),
                ).pipe(inScope(withProject.id));
                const refused = yield* startDeleting("with project").pipe(Effect.flip);
                return {
                    preparing,
                    refused,
                    afterPreparing: yield* statusOf("still preparing"),
                    afterProject: yield* statusOf("with project"),
                };
            }).pipe(Effect.orDie),
        );

        expect(outcome.preparing).toBeInstanceOf(OrganizationStillPreparing);
        expect(outcome.refused).toBeInstanceOf(OrganizationHasProjects);
        expect(outcome.afterPreparing.status).toBe("preparing");
        expect(outcome.afterProject.status).toBe("ready");
    });

    it("removes the audit workspace and the resource group from the cloud first, and only then the saved resources and the record, and writes that the deletion finished", async () => {
        const provider = makeInMemoryProvider();
        const seen: { status: string; kept: number; cloudHolds: number }[] = [];

        const outcome = await runtime.runPromise(
            Effect.gen(function* () {
                const created = yield* createPreparing("removed");
                yield* pass(provider.provisioner);
                yield* startDeleting("removed");
                const watched: Provider = {
                    ...provider.provisioner,
                    remove: (organization) =>
                        Effect.promise(() =>
                            runtime.runPromise(
                                Effect.gen(function* () {
                                    const { status } = yield* statusOf("removed");
                                    return {
                                        status,
                                        kept: (yield* keptOf(organization.id)).length,
                                        cloudHolds: provider.resourcesOf(organization.id).size,
                                    };
                                }).pipe(Effect.orDie),
                            ),
                        ).pipe(
                            Effect.tap((at) =>
                                Effect.sync(() => {
                                    // Another organization left deleting by an earlier test is removed in the same pass.
                                    if (organization.id === created.id) {
                                        seen.push(at);
                                    }
                                }),
                            ),
                            Effect.andThen(provider.provisioner.remove(organization)),
                        ),
                };
                yield* pass(watched);
                return {
                    records: yield* countOf("organizations", created.id),
                    resources: yield* countOf("cloud_resources", created.id),
                    audit: yield* auditKinds(created.id),
                    cloud: provider.resourcesOf(created.id).size,
                };
            }).pipe(Effect.orDie),
        );

        // When the cloud was asked, the organization still held its record and all seven resources.
        expect(seen).toEqual([{ status: "deleting", kept: 7, cloudHolds: 7 }]);
        expect(outcome.cloud).toBe(0);
        expect(outcome.records).toBe(0);
        expect(outcome.resources).toBe(0);
        expect(outcome.audit.at(-1)).toBe("deletion finished");
    });

    it("shows deletion failed with the reason timeout when the cloud has not finished the removal by its limit counted from the entry that it started, and keeps a younger removal deleting", async () => {
        const provider = makeInMemoryProvider();

        const shown = await runtime.runPromise(
            Effect.gen(function* () {
                yield* createPreparing("young removal");
                const late = yield* createPreparing("late removal");
                yield* pass(provider.provisioner);
                yield* startDeleting("young removal");
                yield* startDeletingSince("late removal", late.id, 120);
                provider.steer.removalTakes(1_000);
                yield* pass(provider.provisioner, shortLimits);
                return { young: yield* statusOf("young removal"), late: yield* statusOf("late removal") };
            }).pipe(Effect.orDie),
        );

        expect(shown.young).toEqual({ status: "deleting", reason: null });
        expect(shown.late).toEqual({ status: "deletion failed", reason: "timeout" });
    });

    it("prepares a new organization in the same pass that finds another removal still pending, and ends the removal on the pass the cloud finishes", async () => {
        const provider = makeInMemoryProvider();

        const shown = await runtime.runPromise(
            Effect.gen(function* () {
                yield* createPreparing("going");
                yield* pass(provider.provisioner);
                yield* startDeleting("going");
                provider.steer.removalTakes(2);
                yield* createPreparing("arriving");
                yield* pass(provider.provisioner);
                const during = { going: yield* statusOf("going"), arriving: yield* statusOf("arriving") };
                yield* pass(provider.provisioner);
                const stillPending = yield* statusOf("going");
                yield* pass(provider.provisioner);
                const gone = yield* OrganizationDirectory.use((directory) =>
                    directory.getBySlug(slugOf("going")).pipe(Effect.flip),
                );
                return { during, stillPending, gone: gone._tag };
            }).pipe(Effect.orDie),
        );

        expect(shown.during.going.status).toBe("deleting");
        expect(shown.during.arriving.status).toBe("ready");
        expect(shown.stillPending.status).toBe("deleting");
        expect(shown.gone).toBe("OrganizationNotFound");
    });

    it("shows deletion failed with a reason when the removal fails, and deleting it again shows deleting and retries until it is gone", async () => {
        const provider = makeInMemoryProvider();

        const outcome = await runtime.runPromise(
            Effect.gen(function* () {
                const created = yield* createPreparing("stubborn");
                yield* pass(provider.provisioner);
                yield* startDeleting("stubborn");
                provider.steer.fail("forbidden");
                yield* pass(provider.provisioner);
                const failed = yield* statusOf("stubborn");
                const keptAfterFailure = yield* countOf("cloud_resources", created.id);
                yield* startDeleting("stubborn");
                const again = yield* statusOf("stubborn");
                provider.steer.heal();
                yield* pass(provider.provisioner);
                return {
                    failed,
                    keptAfterFailure,
                    again,
                    records: yield* countOf("organizations", created.id),
                };
            }).pipe(Effect.orDie),
        );

        expect(outcome.failed).toEqual({ status: "deletion failed", reason: "forbidden" });
        expect(outcome.keptAfterFailure).toBe(7);
        expect(outcome.again.status).toBe("deleting");
        expect(outcome.records).toBe(0);
    });

    it("removes whatever a failed preparation left when the failed organization is deleted", async () => {
        const provider = makeInMemoryProvider();
        // The third step fails for a reason only a person can fix, after the first two made their resources.
        const failingAtThird: Provider = {
            ...provider.provisioner,
            prepare: (organization, kind) =>
                kind === kindsInOrder[2]
                    ? Effect.fail(new ProvisioningFailed({ reason: "forbidden" }))
                    : provider.provisioner.prepare(organization, kind),
        };

        const outcome = await runtime.runPromise(
            Effect.gen(function* () {
                const created = yield* createPreparing("left over");
                yield* pass(failingAtThird);
                const failed = yield* statusOf("left over");
                const left = {
                    cloud: provider.resourcesOf(created.id).size,
                    kept: yield* countOf("cloud_resources", created.id),
                };
                yield* startDeleting("left over");
                yield* pass(provider.provisioner);
                return {
                    failed,
                    left,
                    cloud: provider.resourcesOf(created.id).size,
                    records: yield* countOf("organizations", created.id),
                    resources: yield* countOf("cloud_resources", created.id),
                };
            }).pipe(Effect.orDie),
        );

        expect(outcome.failed.status).toBe("failed");
        expect(outcome.left).toEqual({ cloud: 2, kept: 2 });
        expect(outcome.cloud).toBe(0);
        expect(outcome.records).toBe(0);
        expect(outcome.resources).toBe(0);
    });
});

describe("what the provisioner writes while it works", () => {
    it("holds only ids and counts in its logs while it prepares and removes an organization", async () => {
        const provider = makeInMemoryProvider();
        const lines: { message: unknown; annotations: Record<string, unknown> }[] = [];
        const collector = Logger.make((options) => {
            lines.push({
                message: options.message,
                annotations: { ...options.fiber.getRef(References.CurrentLogAnnotations) },
            });
        });

        await runtime.runPromise(
            Effect.gen(function* () {
                yield* createPreparing("quiet");
                yield* pass(provider.provisioner).pipe(Effect.provide(Logger.layer([collector])));
                yield* startDeleting("quiet");
                yield* pass(provider.provisioner).pipe(Effect.provide(Logger.layer([collector])));
            }).pipe(Effect.orDie),
        );

        expect(lines.length).toBeGreaterThan(0);
        const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
        for (const line of lines) {
            for (const value of Object.values(line.annotations)) {
                expect(typeof value === "number" || (typeof value === "string" && uuid.test(value))).toBe(true);
            }
        }
        expect(JSON.stringify(lines)).not.toMatch(/https?:|in-memory:|azure|swedencentral|secret|token|password/i);
    });
});
