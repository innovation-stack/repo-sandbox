import { Schema } from "effect";
import { OrganizationId } from "../organization/model";
import { ProjectId } from "../project/model";

/** @definition A Run id is the identifier of one run; it is not its request key, a project's id or a sandbox's id. */
export const RunId = Schema.String.check(Schema.isUUID(7)).pipe(Schema.brand("RunId"));

/**
 * @definition Request key: the key a caller makes up for one request and sends again when it repeats it, so a repeat
 * finds the same run; not the project's code-host or model key, and not the run's id.
 */
// Visible ASCII only, so a key is never mistaken for another by its spacing or its script; 128 holds any id a caller
// would make up, such as a UUID.
export const RequestKey = Schema.String.check(
    Schema.isPattern(/^[!-~]{1,128}$/, { message: "1 to 128 visible ASCII characters, no spaces" }),
).pipe(Schema.brand("RequestKey"));

/**
 * @definition A Run state is where a run stands: requested, provisioning, ready, running, stage done, completed,
 * failed, lost or stopped; it is not a project's or an organization's status.
 */
export const RunState = Schema.Literals([
    "requested",
    "provisioning",
    "ready",
    "running",
    "stage done",
    "completed",
    "failed",
    "lost",
    "stopped",
]);

/**
 * @definition A Run failure reason is why a run failed, one of the run's own named reasons; it is not an
 * organization's failure reason.
 */
// Whether a run can recover from a reason (sandbox lost, program died and stopped can) is not decided here.
export const RunFailureReason = Schema.Literals([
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
]);

/**
 * @definition The run moves say which Run state may follow which: a requested run moves to provisioning, failed or
 * stopped; a provisioning or ready one moves on, or to failed, lost or stopped; a running one or one whose stage is done
 * moves to stage done, completed, failed, lost or stopped; a lost one moves back to provisioning or to failed; a
 * completed, failed or stopped run is final, and nothing moves back to requested.
 */
export const runMoves: Readonly<Record<typeof RunState.Type, readonly (typeof RunState.Type)[]>> = {
    requested: ["provisioning", "failed", "stopped"],
    provisioning: ["ready", "failed", "lost", "stopped"],
    ready: ["running", "failed", "lost", "stopped"],
    running: ["stage done", "completed", "failed", "lost", "stopped"],
    "stage done": ["stage done", "completed", "failed", "lost", "stopped"],
    completed: [],
    failed: [],
    lost: ["provisioning", "failed"],
    stopped: [],
};

/**
 * @definition Action: a named thing a run can perform, mapped to the command its sandbox runs and to its stages in
 * order; not a choice on a screen.
 */
export const ActionName = Schema.Literals(["hello"]);

/**
 * @definition Stage: one ordered part of an action whose output is complete when the stage ends; not a job inside it.
 */
export const StageName = Schema.Literals(["greet"]);

/**
 * @definition Document name: what one document a stage produced is called, never a folder or a path to one.
 *
 * Letters, digits, dots, dashes and underscores, starting with a letter or a digit, so a name never holds a folder or
 * climbs out of one.
 */
export const DocumentName = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/)).pipe(
    Schema.brand("DocumentName"),
);

/**
 * @definition Stage output: the named documents a finished stage produced, read through the broker; not the database's
 * record of the run.
 */
export const StageOutput = Schema.Array(DocumentName);

/**
 * @definition Action definition: what one action is, its name, the command its sandbox starts and its stages in order;
 * not a run of it.
 */
export type Action = {
    readonly name: typeof ActionName.Type;
    /** The program and its arguments, run from the agents program's folder; the run's workspace is added after them. */
    readonly command: readonly string[];
    readonly stages: readonly (typeof StageName.Type)[];
    /** Whether the action's workspace is laid out with an analysis request, which the code-analysis skill reads. */
    readonly analysisRequest: boolean;
};

/**
 * @definition Known actions: the closed set of actions a run can perform, by name; not the runs that performed them.
 */
export const actions: Readonly<Record<typeof ActionName.Type, Action>> = {
    hello: {
        name: "hello",
        command: ["bun", "--no-env-file", "apps/agents/src/main.ts", "run", "hello"],
        stages: ["greet"],
        analysisRequest: false,
    },
};

/**
 * @definition Run report: where a run stands as its program reports it, the same shape for every action, whether it is
 * `running`, `done` or `failed`, its stage, the stages finished in order and its counts by name; not the run's own
 * state.
 */
export const RunReport = Schema.Struct({
    state: Schema.Literals(["running", "done", "failed"]),
    stage: Schema.NullOr(StageName),
    done: Schema.Array(StageName),
    counts: Schema.Record(Schema.String, Schema.Int),
});

/**
 * @definition Run: one request to perform an action on a project, with its own sandbox, state and result; not the
 * project, not the sandbox and not a stage inside it.
 */
export class Run extends Schema.Class<Run>("repo-sandbox/domain/run/model/Run")(
    Schema.Struct({
        id: RunId,
        organizationId: OrganizationId,
        projectId: ProjectId,
        requestKey: RequestKey,
        action: ActionName,
        state: RunState,
        failureReason: Schema.NullOr(RunFailureReason),
        createdAt: Schema.Date,
    }).check(
        Schema.makeFilter(
            (run) =>
                (run.state === "failed") === (run.failureReason !== null) ||
                "a run has a failure reason when, and only when, it has failed",
        ),
    ),
) {}

/**
 * @definition A Run state change is one recorded move of a run: the state it left, the state it entered, when it
 * happened and, for a failure, its named reason; it is not an audit log entry.
 */
export class RunStateChange extends Schema.Class<RunStateChange>("repo-sandbox/domain/run/model/RunStateChange")(
    Schema.Struct({
        runId: RunId,
        // None only for the first change, which records the run entering requested when it is made.
        left: Schema.NullOr(RunState),
        entered: RunState,
        reason: Schema.NullOr(RunFailureReason),
        occurredAt: Schema.Date,
    }).check(
        Schema.makeFilter(
            (change) =>
                (change.entered === "failed") === (change.reason !== null) ||
                "a change has a reason when, and only when, it enters failed",
        ),
        Schema.makeFilter(
            (change) =>
                (change.left === null) === (change.entered === "requested") ||
                "only the first change, into requested, has no state it left",
        ),
    ),
) {}
