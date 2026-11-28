import { Repository } from "@repo-sandbox/domain/code-host/model";
import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { NoRepositoryChosen, ProjectNotFound } from "@repo-sandbox/domain/project/errors";
import type { ProjectId } from "@repo-sandbox/domain/project/model";
import { RunMoveRefused, RunNotFound } from "@repo-sandbox/domain/run/errors";
import {
    type ActionName,
    type RequestKey,
    Run,
    type RunId,
    runMoves,
    RunStateChange,
    StageName,
} from "@repo-sandbox/domain/run/model";
import { type RunMove, RunRepository } from "@repo-sandbox/domain/run/ports";
import type { StorageUnavailable } from "@repo-sandbox/domain/storage/errors";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { DateTime, Effect, Layer, Schema } from "effect";
import { SqlError } from "effect/sql";
import { Db } from "../client/db";
import { isForeignKeyViolation, unavailableOrDie } from "../client/failures";
import { runRepositories } from "./schema/run-repositories";
import { runStages } from "./schema/run-stages";
import { runStateChanges } from "./schema/run-state-changes";
import { runs } from "./schema/runs";

const decodeRun = Schema.decodeUnknownEffect(Run);
const decodeRepository = Schema.decodeUnknownEffect(Repository);
const decodeStage = Schema.decodeUnknownEffect(StageName);
const decodeRunStateChange = Schema.decodeUnknownEffect(RunStateChange);

const toRunStateChange = (row: typeof runStateChanges.$inferSelect) =>
    decodeRunStateChange({
        runId: row.runId,
        left: row.leftState,
        entered: row.enteredState,
        reason: row.failureReason,
        occurredAt: row.occurredAt,
    });

export const RunRepositoryDb = Layer.effect(
    RunRepository,
    Effect.gen(function* () {
        const db = yield* Db;
        const request = Effect.fn("RunRepository.request")(function* (
            project: typeof ProjectId.Type,
            key: typeof RequestKey.Type,
            repositories: readonly Repository[],
            action: typeof ActionName.Type,
        ) {
            const organization = yield* OrganizationRepository;
            const occurredAt = yield* DateTime.nowAsDate;
            const ofKey = and(
                eq(runs.organizationId, organization.id),
                eq(runs.projectId, project),
                eq(runs.requestKey, key),
            );
            // A repository given twice is kept once.
            const names = [...new Set(repositories.map(({ fullName }) => fullName))];
            if (names.length === 0) {
                // A new run would have nothing to analyse, so only the run the key already made is answered.
                const [made] = yield* db.select().from(runs).where(ofKey).pipe(Effect.catch(unavailableOrDie));
                if (made === undefined) {
                    return yield* new NoRepositoryChosen();
                }
                return yield* decodeRun(made).pipe(Effect.orDie);
            }
            return yield* db
                .transaction((tx) =>
                    Effect.gen(function* () {
                        // A second insert of the same key waits for the first to end and then makes nothing, so two
                        // requests at once make one run and the later one reads it below.
                        const [made] = yield* tx
                            .insert(runs)
                            .values({
                                id: Bun.randomUUIDv7(),
                                organizationId: organization.id,
                                projectId: project,
                                requestKey: key,
                                action,
                                state: "requested",
                                createdAt: occurredAt,
                            })
                            .onConflictDoNothing({ target: [runs.organizationId, runs.projectId, runs.requestKey] })
                            .returning()
                            .pipe(
                                Effect.catch((error): Effect.Effect<never, ProjectNotFound | StorageUnavailable> =>
                                    // The reference names the project with its organization: none is another
                                    // organization's project, or one removed since the caller read it.
                                    isForeignKeyViolation(error)
                                        ? Effect.fail(new ProjectNotFound())
                                        : unavailableOrDie(error),
                                ),
                            );
                        if (made !== undefined) {
                            yield* tx
                                .insert(runStateChanges)
                                .values({
                                    id: Bun.randomUUIDv7(),
                                    organizationId: organization.id,
                                    runId: made.id,
                                    leftState: null,
                                    enteredState: "requested",
                                    failureReason: null,
                                    occurredAt,
                                })
                                .pipe(Effect.catch(unavailableOrDie));
                            // The run's own copy of the set, made with the run and never read from the project again.
                            yield* tx
                                .insert(runRepositories)
                                .values(
                                    names.map((repository) => ({
                                        organizationId: organization.id,
                                        runId: made.id,
                                        repository,
                                    })),
                                )
                                .pipe(Effect.catch(unavailableOrDie));
                            return yield* decodeRun(made).pipe(Effect.orDie);
                        }
                        const [existing] = yield* tx
                            .select()
                            .from(runs)
                            .where(ofKey)
                            .pipe(Effect.catch(unavailableOrDie));
                        // The run the key named went with its project between the two statements.
                        if (existing === undefined) {
                            return yield* new ProjectNotFound();
                        }
                        return yield* decodeRun(existing).pipe(Effect.orDie);
                    }),
                )
                // What the transaction itself failed with (opening or committing it), not what its body failed with.
                .pipe(Effect.catchIf(SqlError.isSqlError, unavailableOrDie));
        });
        const repositoriesOf = Effect.fn("RunRepository.repositories")(function* (id: typeof RunId.Type) {
            const organization = yield* OrganizationRepository;
            const [run] = yield* db
                .select({ id: runs.id })
                .from(runs)
                // Both ids, so another organization's run is not found rather than read.
                .where(and(eq(runs.organizationId, organization.id), eq(runs.id, id)))
                .pipe(Effect.catch(unavailableOrDie));
            if (run === undefined) {
                return yield* new RunNotFound();
            }
            const rows = yield* db
                .select({ fullName: runRepositories.repository })
                .from(runRepositories)
                .where(and(eq(runRepositories.organizationId, organization.id), eq(runRepositories.runId, id)))
                .orderBy(asc(runRepositories.repository))
                .pipe(Effect.catch(unavailableOrDie));
            return yield* Effect.forEach(rows, (row) => decodeRepository(row).pipe(Effect.orDie));
        });
        const get = Effect.fn("RunRepository.get")(function* (id: typeof RunId.Type) {
            const organization = yield* OrganizationRepository;
            const [row] = yield* db
                .select()
                .from(runs)
                // Both ids, so another organization's run is not found rather than refused.
                .where(and(eq(runs.organizationId, organization.id), eq(runs.id, id)))
                .pipe(Effect.catch(unavailableOrDie));
            if (row === undefined) {
                return yield* new RunNotFound();
            }
            return yield* decodeRun(row).pipe(Effect.orDie);
        });
        const move = Effect.fn("RunRepository.move")(function* (id: typeof RunId.Type, to: RunMove) {
            const organization = yield* OrganizationRepository;
            const failureReason = to.state === "failed" ? to.reason : null;
            const ofRun = and(eq(runs.organizationId, organization.id), eq(runs.id, id));
            return yield* db
                .transaction((tx) =>
                    Effect.gen(function* () {
                        // The row is locked until the transaction ends, so a second move waits and is judged from the
                        // state this one leaves.
                        const [row] = yield* tx
                            .select()
                            .from(runs)
                            .where(ofRun)
                            .for("update")
                            .pipe(Effect.catch(unavailableOrDie));
                        if (row === undefined) {
                            return yield* new RunNotFound();
                        }
                        if (!runMoves[row.state].includes(to.state)) {
                            return yield* new RunMoveRefused({ from: row.state, to: to.state });
                        }
                        // Timed while the run is held, so a move that waited for another is never recorded before it.
                        const occurredAt = yield* DateTime.nowAsDate;
                        const [moved] = yield* tx
                            .update(runs)
                            .set({ state: to.state, failureReason })
                            .where(ofRun)
                            .returning()
                            .pipe(Effect.catch(unavailableOrDie));
                        yield* tx
                            .insert(runStateChanges)
                            .values({
                                id: Bun.randomUUIDv7(),
                                organizationId: organization.id,
                                runId: id,
                                leftState: row.state,
                                enteredState: to.state,
                                failureReason,
                                occurredAt,
                            })
                            .pipe(Effect.catch(unavailableOrDie));
                        return yield* decodeRun(moved).pipe(Effect.orDie);
                    }),
                )
                .pipe(Effect.catchIf(SqlError.isSqlError, unavailableOrDie));
        });
        // The requested runs and the provisioning ones a stopped broker left, oldest first; the id breaks a tie.
        const listWaiting = db
            .select()
            .from(runs)
            .where(inArray(runs.state, ["requested", "provisioning"]))
            .orderBy(asc(runs.createdAt), asc(runs.id))
            .pipe(
                Effect.catch(unavailableOrDie),
                Effect.flatMap((rows) => Effect.forEach(rows, (row) => decodeRun(row).pipe(Effect.orDie))),
                Effect.withSpan("RunRepository.listWaiting"),
            );
        // The ready runs, whose program is to be started, and the running ones, whose program is to be checked, oldest first.
        const listActive = db
            .select()
            .from(runs)
            .where(inArray(runs.state, ["ready", "running", "stage done"]))
            .orderBy(asc(runs.createdAt), asc(runs.id))
            .pipe(
                Effect.catch(unavailableOrDie),
                Effect.flatMap((rows) => Effect.forEach(rows, (row) => decodeRun(row).pipe(Effect.orDie))),
                Effect.withSpan("RunRepository.listActive"),
            );
        const recordStageDone = Effect.fn("RunRepository.recordStageDone")(function* (
            id: typeof RunId.Type,
            stage: typeof StageName.Type,
        ) {
            const organization = yield* OrganizationRepository;
            const ofRun = and(eq(runs.organizationId, organization.id), eq(runs.id, id));
            return yield* db
                .transaction((tx) =>
                    Effect.gen(function* () {
                        // Locked as a move is, so the stage and the move to stage done are judged from one state.
                        const [row] = yield* tx
                            .select()
                            .from(runs)
                            .where(ofRun)
                            .for("update")
                            .pipe(Effect.catch(unavailableOrDie));
                        if (row === undefined) {
                            return yield* new RunNotFound();
                        }
                        const occurredAt = yield* DateTime.nowAsDate;
                        const [recorded] = yield* tx
                            .insert(runStages)
                            .values({ organizationId: organization.id, runId: id, stage, finishedAt: occurredAt })
                            .onConflictDoNothing({ target: [runStages.runId, runStages.stage] })
                            .returning({ stage: runStages.stage })
                            .pipe(Effect.catch(unavailableOrDie));
                        // A stage recorded before leaves the run as it is.
                        if (recorded === undefined) {
                            return yield* decodeRun(row).pipe(Effect.orDie);
                        }
                        if (!runMoves[row.state].includes("stage done")) {
                            return yield* new RunMoveRefused({ from: row.state, to: "stage done" });
                        }
                        const [moved] = yield* tx
                            .update(runs)
                            .set({ state: "stage done", failureReason: null })
                            .where(ofRun)
                            .returning()
                            .pipe(Effect.catch(unavailableOrDie));
                        yield* tx
                            .insert(runStateChanges)
                            .values({
                                id: Bun.randomUUIDv7(),
                                organizationId: organization.id,
                                runId: id,
                                leftState: row.state,
                                enteredState: "stage done",
                                failureReason: null,
                                occurredAt,
                            })
                            .pipe(Effect.catch(unavailableOrDie));
                        return yield* decodeRun(moved).pipe(Effect.orDie);
                    }),
                )
                .pipe(Effect.catchIf(SqlError.isSqlError, unavailableOrDie));
        });
        const stagesDone = Effect.fn("RunRepository.stagesDone")(function* (id: typeof RunId.Type) {
            const organization = yield* OrganizationRepository;
            const [run] = yield* db
                .select({ id: runs.id })
                .from(runs)
                .where(and(eq(runs.organizationId, organization.id), eq(runs.id, id)))
                .pipe(Effect.catch(unavailableOrDie));
            if (run === undefined) {
                return yield* new RunNotFound();
            }
            const rows = yield* db
                .select({ stage: runStages.stage })
                .from(runStages)
                .where(and(eq(runStages.organizationId, organization.id), eq(runStages.runId, id)))
                .orderBy(asc(runStages.finishedAt), asc(runStages.stage))
                .pipe(Effect.catch(unavailableOrDie));
            return yield* Effect.forEach(rows, (row) => decodeStage(row.stage).pipe(Effect.orDie));
        });
        const recordDiskImage = Effect.fn("RunRepository.recordDiskImage")(function* (
            id: typeof RunId.Type,
            diskImage: string,
        ) {
            const organization = yield* OrganizationRepository;
            // One statement under the row's lock: the image given is kept only while the run holds none, and the row that
            // comes back holds the one first recorded.
            const [row] = yield* db
                .update(runs)
                .set({ diskImageId: sql`coalesce(${runs.diskImageId}, ${diskImage})` })
                .where(and(eq(runs.organizationId, organization.id), eq(runs.id, id)))
                .returning({ diskImageId: runs.diskImageId })
                .pipe(Effect.catch(unavailableOrDie));
            if (row === undefined) {
                return yield* new RunNotFound();
            }
            if (row.diskImageId === null) {
                return yield* Effect.die("a run's disk image was recorded but reads back empty");
            }
            return row.diskImageId;
        });
        const changes = Effect.fn("RunRepository.changes")(function* (id: typeof RunId.Type) {
            const organization = yield* OrganizationRepository;
            const rows = yield* db
                .select()
                .from(runStateChanges)
                .where(and(eq(runStateChanges.organizationId, organization.id), eq(runStateChanges.runId, id)))
                .orderBy(asc(runStateChanges.id))
                .pipe(Effect.catch(unavailableOrDie));
            // Every run has the change that made it, so none means no run of the organization has the id.
            if (rows.length === 0) {
                return yield* new RunNotFound();
            }
            return yield* Effect.forEach(rows, (row) => toRunStateChange(row).pipe(Effect.orDie));
        });
        return RunRepository.of({
            request,
            repositories: repositoriesOf,
            get,
            move,
            listWaiting,
            listActive,
            recordStageDone,
            stagesDone,
            recordDiskImage,
            changes,
        });
    }),
);
