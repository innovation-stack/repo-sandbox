import { Repository } from "@repo-sandbox/domain/code-host/model";
import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { ProjectName } from "@repo-sandbox/domain/project/model";
import { ProjectRepository } from "@repo-sandbox/domain/project/ports";
import { RequestKey, type RunFailureReason } from "@repo-sandbox/domain/run/model";
import { type RunMove, RunRepository } from "@repo-sandbox/domain/run/ports";
import { Deferred, Effect, Fiber, Layer, ManagedRuntime, Schema } from "effect";
import { SqlClient, type SqlError } from "effect/sql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLogRepositoryDb } from "../../src/audit-log/repository";
import { ProjectRepositoryDb } from "../../src/project/repository";
import { RunRepositoryDb } from "../../src/run/repository";
import { DbTest, newOrganization } from "../../src/testing";

const runtime = ManagedRuntime.make(
    Layer.mergeAll(ProjectRepositoryDb, RunRepositoryDb).pipe(
        Layer.provideMerge(AuditLogRepositoryDb),
        Layer.provideMerge(DbTest),
    ),
);
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

const name = Schema.decodeSync(ProjectName);
const key = Schema.decodeSync(RequestKey);
const chosen = [Schema.decodeSync(Repository)({ fullName: "acme/shop" })];

/** A run just requested on a project of an organization of its own, with the moves and reads acting for it. */
const newRun = Effect.gen(function* () {
    const organization = yield* newOrganization;
    const inOrganization = Effect.provideService(OrganizationRepository, organization);
    const project = yield* (yield* ProjectRepository).create(name("Shop")).pipe(inOrganization);
    const runs = yield* RunRepository;
    const run = yield* runs.request(project.id, key("nightly-42"), chosen, "hello").pipe(inOrganization);
    return {
        run,
        move: (to: RunMove) => runs.move(run.id, to).pipe(inOrganization),
        read: runs.get(run.id).pipe(inOrganization),
        changes: runs.changes(run.id).pipe(inOrganization),
    };
});

const inStore = <A, E>(work: Effect.Effect<A, E, ManagedRuntime.ManagedRuntime.Services<typeof runtime>>) =>
    runtime.runPromise(work.pipe(Effect.orDie));

describe("a run's state in the store", () => {
    it("refuses a move not allowed from the run's state, and leaves the run and its recorded changes as they were", async () => {
        const { early, earlyRun, earlyChanges, final, finalRun, finalChanges } = await inStore(
            Effect.gen(function* () {
                const made = yield* newRun;
                // Requested may move only to provisioning, failed or stopped.
                const early = yield* Effect.flip(made.move({ state: "running" }));
                const earlyRun = yield* made.read;
                const earlyChanges = yield* made.changes;
                // Failed is final.
                yield* made.move({ state: "failed", reason: "clone failed" });
                const final = yield* Effect.flip(made.move({ state: "provisioning" }));
                const finalRun = yield* made.read;
                const finalChanges = yield* made.changes;
                return { early, earlyRun, earlyChanges, final, finalRun, finalChanges };
            }),
        );

        expect(early).toMatchObject({ _tag: "RunMoveRefused", from: "requested", to: "running" });
        expect(earlyRun).toMatchObject({ state: "requested", failureReason: null });
        expect(earlyChanges.map(({ entered }) => entered)).toEqual(["requested"]);
        expect(final).toMatchObject({ _tag: "RunMoveRefused", from: "failed", to: "provisioning" });
        expect(finalRun).toMatchObject({ state: "failed", failureReason: "clone failed" });
        expect(finalChanges.map(({ entered }) => entered)).toEqual(["requested", "failed"]);
    });

    it("records each change of a run's state with the run, the state it left, the state it entered, when it happened and a failure's named reason", async () => {
        const before = new Date();
        const { run, changes, released } = await inStore(
            Effect.gen(function* () {
                const made = yield* newRun;
                yield* made.move({ state: "provisioning" });
                // The run held by another writer while the failure is asked for: the failure happens when the run is
                // let go, not when it was asked.
                const sql = yield* SqlClient.SqlClient;
                const held = yield* Deferred.make<boolean>();
                const letGo = yield* Deferred.make<Date>();
                const holder = yield* Effect.forkChild(
                    sql.withTransaction(
                        Effect.gen(function* () {
                            yield* sql`select id from runs where id = ${made.run.id} for update`;
                            yield* Deferred.succeed(held, true);
                            yield* Deferred.await(letGo);
                        }),
                    ),
                );
                yield* Deferred.await(held);
                const failing = yield* Effect.forkChild(
                    made.move({ state: "failed", reason: "sandbox create failed" }),
                );
                yield* Effect.sleep("300 millis");
                const released = new Date();
                yield* Deferred.succeed(letGo, released);
                yield* Fiber.join(holder);
                yield* Fiber.join(failing);
                return { run: made.run, changes: yield* made.changes, released };
            }),
        );
        const after = new Date();

        expect(changes.map(({ runId, left, entered, reason }) => ({ runId, left, entered, reason }))).toEqual([
            { runId: run.id, left: null, entered: "requested", reason: null },
            { runId: run.id, left: "requested", entered: "provisioning", reason: null },
            { runId: run.id, left: "provisioning", entered: "failed", reason: "sandbox create failed" },
        ]);
        const times = changes.map(({ occurredAt }) => occurredAt.getTime());
        expect(times.every((time) => time >= before.getTime() && time <= after.getTime())).toBe(true);
        expect(times).toEqual([...times].sort((a, b) => a - b));
        expect(times[2]).toBeGreaterThanOrEqual(released.getTime());
    });

    it("ends a failed run with one of the named reasons, and the store refuses a failed run with any other reason or none", async () => {
        const named: readonly (typeof RunFailureReason.Type)[] = [
            "store unreachable",
            "organization preparation failed",
            "image missing",
            "registry authentication",
            "workspace failed",
            "clone failed",
            "readback mismatch",
            "stage failed",
            "restart cap",
            "sandbox create failed",
            "sandbox lost",
            "program died",
            "stopped",
        ];
        const { ended, unnamed, none } = await inStore(
            Effect.gen(function* () {
                const ended = yield* Effect.forEach(named, (reason) =>
                    Effect.gen(function* () {
                        const made = yield* newRun;
                        yield* made.move({ state: "failed", reason });
                        return (yield* made.read).failureReason;
                    }),
                );
                // A row written outside the store's moves is held to the same reasons.
                const sql = yield* SqlClient.SqlClient;
                const refusal = (set: Effect.Effect<unknown, SqlError.SqlError>) =>
                    set.pipe(
                        Effect.as("accepted"),
                        Effect.catch((error) => {
                            const cause: unknown = error.reason.cause;
                            return Effect.succeed(
                                typeof cause === "object" && cause !== null && "constraint" in cause
                                    ? String(cause.constraint)
                                    : "not a constraint failure",
                            );
                        }),
                    );
                const first = yield* newRun;
                const second = yield* newRun;
                const unnamed = yield* refusal(
                    sql`update runs set state = 'failed', failure_reason = 'disk full' where id = ${first.run.id}`,
                );
                const none = yield* refusal(
                    sql`update runs set state = 'failed', failure_reason = null where id = ${second.run.id}`,
                );
                return { ended, unnamed, none };
            }),
        );

        expect(ended).toEqual(named);
        expect(unnamed).toBe("runs_failure_reason_known");
        expect(none).toBe("runs_failure_reason_iff_failed");
    });
});
