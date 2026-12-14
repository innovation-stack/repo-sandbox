import { OrganizationDirectory, OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { DiskImages } from "@repo-sandbox/domain/release/ports";
import { listExclusionsOfRepositories } from "@repo-sandbox/domain/project/operations";
import { actions, type Run, type RunFailureReason } from "@repo-sandbox/domain/run/model";
import {
    forRun,
    getRunRepositories,
    listWaitingRuns,
    moveRun,
    recordRunDiskImage,
} from "@repo-sandbox/domain/run/operations";
import { Effect, Option, Schedule, type Duration } from "effect";
import { needsAPerson, withRunClone } from "./sandbox";
import { modelHost } from "./settings";

// Spans and logs here carry the run's id, its failure reason and counts, the count of exclusions among them: never a
// repository, an excluded path, a key, a command, a path or what a sandbox printed, since any may hold customer data.

/** How one preparation of a run ended: the run is ready, it waits for the next pass, or it failed for a reason a person must mend. */
type Outcome =
    | { readonly end: "ready" }
    | { readonly end: "waiting" }
    | { readonly end: "failed"; readonly reason: typeof RunFailureReason.Type };

const waiting = Effect.succeed<Outcome>({ end: "waiting" });
const failedAs = (reason: typeof RunFailureReason.Type) => Effect.succeed<Outcome>({ end: "failed", reason });

/** A refusal or an outage of a service: a person mends a refusal of the credentials or the setup, and the cloud mends the rest. */
const byItsReason = (reason: string) => (needsAPerson(reason) ? failedAs("sandbox create failed") : waiting);

/**
 * Takes one waiting run as far as its sandbox: its sandbox is made from the organization's newest disk image or found
 * again by its run label, the run, still requested, moves to provisioning, its workspace is laid out and every repository cloned, and the run
 * moves to ready with the sandbox left in place; an action that reads an analysis request has it written in the workspace,
 * from the exclusions the project holds as the workspace is laid out. The disk image is recorded with the run before the sandbox is made, so a
 * run prepared again boots from the first one. A step only a person can mend fails the run with that step's reason: a key the
 * sandbox's secrets are made from, a refused sign-in or a sandbox that could not be made is `sandbox create failed`, a
 * workspace that could not be laid out `workspace failed`, a repository that could not be cloned or reached `clone failed`.
 * What the cloud may mend, an organization not ready, no disk image or sandbox group yet, an unprepared secret store, a
 * busy or unreachable service or store, leaves the run as it is for the next pass.
 * @param run a run that is requested or provisioning
 * @returns how it ended
 */
const prepareOne = (run: Run) =>
    Effect.gen(function* () {
        const organization = yield* (yield* OrganizationDirectory).current;
        if (organization.status !== "ready") {
            return yield* waiting;
        }
        const newest = yield* (yield* DiskImages).newest;
        if (Option.isNone(newest)) {
            return yield* waiting;
        }
        const diskImage = yield* recordRunDiskImage(run.id, newest.value.id);
        const [first, ...others] = (yield* getRunRepositories(run.id)).map(({ fullName }) => fullName);
        if (first === undefined) {
            return yield* Effect.die("a run was made with no repository");
        }
        const keyed = yield* modelHost;
        const repositories = [first, ...others] as const;
        yield* withRunClone(
            run.organizationId,
            run.projectId,
            run.id,
            repositories,
            { diskImage },
            [keyed],
            () => Effect.void,
            // A run stays requested until its sandbox is there; one a stopped broker left is provisioning already and moved no more.
            run.state === "requested" ? moveRun(run.id, { state: "provisioning" }) : Effect.void,
            actions[run.action].analysisRequest ? listExclusionsOfRepositories(run.projectId, repositories) : undefined,
        );
        yield* moveRun(run.id, { state: "ready" });
        return { end: "ready" } as const satisfies Outcome;
    }).pipe(
        // Which refusal stopped the run, by its name alone, so `sandbox create failed` and the waits it covers can be told apart.
        Effect.tapError((error) =>
            Effect.logInfo("Run preparation refused").pipe(Effect.annotateLogs({ "run.refusal": error._tag })),
        ),
        Effect.provideService(OrganizationRepository, { id: run.organizationId }),
        Effect.catchTags({
            StorageUnavailable: () => waiting,
            SandboxGroupNotReady: () => waiting,
            SecretStoreNotReady: () => waiting,
            SandboxUnavailable: (unavailable) => byItsReason(unavailable.reason),
            VaultUnavailable: (unavailable) => byItsReason(unavailable.reason),
            CodeHostUnavailable: (unavailable) => byItsReason(unavailable.reason),
            SecretNotFound: () => failedAs("sandbox create failed"),
            ApplicationSettingInvalid: () => failedAs("sandbox create failed"),
            OrganizationConfigurationMissing: () => failedAs("sandbox create failed"),
            OrganizationConfigurationUnreadable: () => failedAs("sandbox create failed"),
            PolicyNotApplied: () => failedAs("sandbox create failed"),
            MountTimedOut: () => failedAs("sandbox create failed"),
            SandboxRefused: () => failedAs("sandbox create failed"),
            SandboxStopped: () => failedAs("sandbox lost"),
            WorkspaceNotLaidOut: (notLaidOut) => failedAs(notLaidOut.reason),
            RepositoryNotCloned: (notCloned) => failedAs(notCloned.reason),
        }),
    );

/**
 * Prepares one waiting run and records how it ended; whatever it fails with that nothing expected, it is logged with the
 * run's id and the run stays as it is, so the runs after it are still prepared.
 * @param run a run that is requested or provisioning
 */
const prepareRun = (run: Run) =>
    prepareOne(run).pipe(
        Effect.flatMap((outcome) => {
            if (outcome.end === "ready") {
                return Effect.log("Run ready");
            }
            if (outcome.end === "waiting") {
                return Effect.logDebug("Run left for the next pass");
            }
            return moveRun(run.id, { state: "failed", reason: outcome.reason }).pipe(
                Effect.provideService(OrganizationRepository, { id: run.organizationId }),
                Effect.andThen(Effect.log("Run failed")),
                Effect.annotateLogs({ "run.failure": outcome.reason }),
            );
        }),
        // Moved on by something else since the list was read, or the store cannot be written: the run is left to a later pass.
        Effect.catchTags({
            RunMoveRefused: () => Effect.logWarning("Run is no longer waiting"),
            RunNotFound: () => Effect.logWarning("Run is gone"),
            StorageUnavailable: () =>
                Effect.logWarning("Storage unavailable: the run will be prepared by a later pass"),
        }),
        Effect.catchCause(() => Effect.logError("Run preparation failed unexpectedly: the run is left as it is")),
        forRun(run.id),
        Effect.withSpan("Broker.prepareRun"),
    );

/**
 * One pass over every run that waits, whichever organization it belongs to, oldest first and one at a time, as
 * `prepareOne` says.
 * @returns once every waiting run has been taken as far as it goes, or `StorageUnavailable` when the waiting runs cannot be listed
 */
export const prepareRuns = Effect.gen(function* () {
    const runs = yield* listWaitingRuns;
    yield* Effect.forEach(runs, prepareRun, { discard: true });
}).pipe(Effect.withSpan("Broker.prepareRuns"));

/**
 * Prepares the waiting runs again and again, a pass starting the interval after the last one ended. A pass that cannot
 * list the runs is skipped, and the next one asks again; a broker started again finds the runs it left half prepared.
 * @param every how long a pass waits for the next
 */
export const prepareRunsEvery = (every: Duration.Input) =>
    prepareRuns.pipe(
        Effect.catchTag("StorageUnavailable", () => Effect.logWarning("Storage unavailable: the pass is skipped")),
        Effect.repeat(Schedule.spaced(every)),
    );
