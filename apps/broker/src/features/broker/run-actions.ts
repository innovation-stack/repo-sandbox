import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { type Run, type RunFailureReason, actions } from "@repo-sandbox/domain/run/model";
import {
    forRun,
    getStagesDone,
    listActiveRuns,
    moveRun,
    recordStageDone,
    reportOf,
    startCommandOf,
    statusCommandOf,
} from "@repo-sandbox/domain/run/operations";
import { workspaceOf } from "@repo-sandbox/domain/sandbox/operations";
import { Effect, Option, Schedule, type Duration } from "effect";
import { withFoundRunSandbox } from "./sandbox";
import { modelEnvironment } from "./settings";

// Spans and logs here carry the run's id, its failure reason and counts: never a command, a path, what the program
// printed or a document, since any may hold customer data.

/** How many checks in a row may go unanswered before a run's program is taken as dead, about a minute at the usual interval. */
const deadAfter = 6;

/** How many runs are started or checked at once; one slow sandbox call holds only its own place. */
const atOnce = 8;

/** How one step of a run ended: it moved, it waits for the next pass, or the run failed for a reason. */
type Outcome =
    | { readonly end: "moved" }
    | { readonly end: "waiting" }
    | { readonly end: "failed"; readonly reason: typeof RunFailureReason.Type };

const waiting = Effect.succeed<Outcome>({ end: "waiting" });
const failedAs = (reason: typeof RunFailureReason.Type) => Effect.succeed<Outcome>({ end: "failed", reason });

/**
 * What a call into a run's sandbox that did not go through means for the run: a sandbox that is gone is the run's
 * `sandbox lost`; a busy, refused or unreachable service, an organization not prepared or a store that cannot answer
 * changes nothing about the program, so the run waits for the next pass and no check counts against it.
 */
const ofSandboxCall = {
    StorageUnavailable: () => waiting,
    SandboxGroupNotReady: () => waiting,
    SandboxUnavailable: () => waiting,
    ResponseTooLarge: () => waiting,
    RunSandboxNotFound: () => failedAs("sandbox lost"),
    SandboxStopped: () => failedAs("sandbox lost"),
};

/**
 * Starts the program of a ready run's action in its sandbox, in the background, and moves the run to running. The
 * command that starts it ends at once, so the pass never waits for the program. A start that did not leave the program
 * running fails the run as `program died`.
 * @param run a run that is ready
 */
const startOne = (run: Run) =>
    Effect.gen(function* () {
        const workspace = yield* workspaceOf({
            organization: run.organizationId,
            project: run.projectId,
            run: run.id,
        }).pipe(Effect.orDie);
        const environment = yield* modelEnvironment.pipe(Effect.orDie);
        const started = yield* withFoundRunSandbox(run.organizationId, run.id, (sandbox, provider) =>
            provider.run(sandbox, startCommandOf(actions[run.action], workspace, environment)),
        );
        if (started.state !== "finished" || started.exitCode !== 0) {
            return yield* failedAs("program died");
        }
        yield* moveRun(run.id, { state: "running" });
        return { end: "moved" } as const satisfies Outcome;
    }).pipe(Effect.catchTags(ofSandboxCall));

/**
 * Asks the program of a running run where it stands, with a short command, and records what it says: each stage it
 * finished, by name, then `completed` once every stage of the action is done, or `failed` as `stage failed` when a stage
 * failed. A check that got no answer at all, because the command ended with a code or printed nothing readable, counts
 * against the run; the run fails as `program died` only after `deadAfter` in a row, and any answer, however quiet the
 * program is, starts the count again.
 * @param run a run that is running or between stages
 * @param unanswered how many checks in a row each run has left unanswered, kept in memory
 */
const checkOne = (run: Run, unanswered: Map<string, number>) =>
    Effect.gen(function* () {
        const asked = yield* withFoundRunSandbox(run.organizationId, run.id, (sandbox, provider) =>
            provider.run(sandbox, statusCommandOf),
        );
        const report =
            asked.state === "finished" && asked.exitCode === 0 ? yield* reportOf(asked.stdout) : Option.none();
        if (Option.isNone(report)) {
            const missed = (unanswered.get(run.id) ?? 0) + 1;
            unanswered.set(run.id, missed);
            yield* Effect.logDebug("A check of a run went unanswered").pipe(
                Effect.annotateLogs({ "run.unanswered": missed }),
            );
            return missed >= deadAfter ? yield* failedAs("program died") : yield* waiting;
        }
        unanswered.delete(run.id);
        const recorded = yield* getStagesDone(run.id);
        for (const stage of report.value.done.filter((each) => !recorded.includes(each))) {
            yield* recordStageDone(run.id, stage);
        }
        if (report.value.state === "failed") {
            return yield* failedAs("stage failed");
        }
        if (report.value.state === "done") {
            const finished = actions[run.action].stages.every((stage) => report.value.done.includes(stage));
            if (!finished) {
                return yield* failedAs("stage failed");
            }
            yield* moveRun(run.id, { state: "completed" });
            return { end: "moved" } as const satisfies Outcome;
        }
        return yield* waiting;
    }).pipe(Effect.catchTags(ofSandboxCall));

/**
 * Takes one active run one step: a ready run has its program started, a running one is checked. Whatever it fails with
 * that nothing expected is logged with the run's id, and the run stays as it is, so the runs after it are still taken.
 * @param run a run that is ready or running
 * @param unanswered how many checks in a row each run has left unanswered
 */
const stepRun = (run: Run, unanswered: Map<string, number>) =>
    (run.state === "ready" ? startOne(run) : checkOne(run, unanswered)).pipe(
        Effect.flatMap((outcome) => {
            if (outcome.end === "moved") {
                return Effect.log("Run moved");
            }
            if (outcome.end === "waiting") {
                return Effect.logDebug("Run left for the next pass");
            }
            unanswered.delete(run.id);
            return moveRun(run.id, { state: "failed", reason: outcome.reason }).pipe(
                Effect.andThen(Effect.log("Run failed")),
                Effect.annotateLogs({ "run.failure": outcome.reason }),
            );
        }),
        Effect.provideService(OrganizationRepository, { id: run.organizationId }),
        // Moved on by something else since the list was read, or the store cannot be written: a later pass sees the run as it is.
        Effect.catchTags({
            RunMoveRefused: () => Effect.logWarning("Run is no longer active"),
            RunNotFound: () => Effect.logWarning("Run is gone"),
            StorageUnavailable: () => Effect.logWarning("Storage unavailable: the run will be taken by a later pass"),
        }),
        Effect.catchCause(() => Effect.logError("Run step failed unexpectedly: the run is left as it is")),
        forRun(run.id),
        Effect.withSpan("Broker.stepRun"),
    );

/**
 * One pass over every ready or running run, whichever organization it belongs to.
 * @param unanswered how many checks in a row each run has left unanswered
 * @returns once every active run has been taken one step, or `StorageUnavailable` when the runs cannot be listed
 */
const runActions = (unanswered: Map<string, number>) =>
    Effect.gen(function* () {
        const runs = yield* listActiveRuns;
        yield* Effect.forEach(runs, (run) => stepRun(run, unanswered), { concurrency: atOnce, discard: true });
    }).pipe(Effect.withSpan("Broker.runActions"));

/**
 * Starts the ready runs and checks the running ones again and again, a pass starting the interval after the last one
 * ended. A pass that cannot list the runs is skipped; a broker started again finds the runs where they were and counts
 * unanswered checks from none, which only makes it slower to call a program dead.
 * @param every how long a pass waits for the next
 */
export const runActionsEvery = (every: Duration.Input) => {
    const unanswered = new Map<string, number>();
    return runActions(unanswered).pipe(
        Effect.catchTag("StorageUnavailable", () => Effect.logWarning("Storage unavailable: the pass is skipped")),
        Effect.repeat(Schedule.spaced(every)),
    );
};
