import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { withCancel, type Context } from "@earendil-works/chord/context";
import {
    configure,
    defineDoc,
    defineExtension,
    defineTask,
    type Conversation,
    type ConversationId,
    type ModelRef,
    type TaskRuntime,
} from "@earendil-works/pi-durable";
import {
    continuesSession,
    internalPath,
    type DeliveryLaunch,
    type Dispatched,
    type RunInfo,
} from "../../skills/shape-and-deliver/scripts/core/adapter-seam";
import {
    launch,
    nextAction,
    openBatch,
    type RunActions,
} from "../../skills/shape-and-deliver/scripts/progress-console";

/** How a run ends: the plan or the build done, or a stop the operator acts on. */
export type RunOutcome = Exclude<RunActions, { readonly next: "dispatch" }>;

/** The models the run's agents use: one for every agent, or one by an agent's name (Decision 5). */
export type AgentModels = { readonly default: ModelRef; readonly byAgent?: Readonly<Record<string, ModelRef>> };

/** What a run task is launched with: the run folder, the codebase its agents work in, and their models. */
export type RunInput = { readonly runFolder: string; readonly codebase: string; readonly models: AgentModels };

/** How long one agent may take before its run is ended as timed out, so a hung agent cannot hold the run for ever. */
export const agentTimeoutMs = 30 * 60 * 1000;

/** Where a run task stands: calling `next` (with the batch it finished, if any), or running one batch's agent. */
type Checkpoint =
    | { readonly phase: "advance"; readonly after?: string; readonly runInfo?: string }
    | { readonly phase: "agent"; readonly batch: string; readonly dispatch: Dispatched };

/**
 * The lines `next` gave for the person, kept with the task so a crash cannot lose one: the app watches it
 * while the run works, and the outcome carries every line once it ends, since a task's documents go with it.
 */
export const Told = defineDoc<{ lines: string[] }>({
    kind: "shape-and-deliver.told",
    version: 1,
    scope: "task",
    initial: () => ({ lines: [] }),
});

/** Each agent session's conversation, by its key, written in the commit that creates it. */
const Sessions = defineDoc<{ byKey: Record<string, ConversationId> }>({
    kind: "shape-and-deliver.sessions",
    version: 1,
    scope: "task",
    initial: () => ({ byKey: {} }),
});

/**
 * `next`, recovered from disk first: a batch still open is closed when it is the one this task finished,
 * and run when this task never recorded it, since the task stopped after `next` opened it; with none open, walk.
 * @param runFolder the run folder
 * @param after the batch this task finished, if any
 * @param runInfo the file of what is known of that agent's run, if any
 * @returns the action
 */
const recoveredNext = async (
    runFolder: string,
    after: string | undefined,
    runInfo: string | undefined,
): Promise<RunActions> => {
    const held = await openBatch(runFolder);
    if (held !== undefined && held.batch !== after) {
        return { next: "dispatch", batch: held.batch, dispatch: [held.dispatch], tell: [] };
    }
    return nextAction(runFolder, held === undefined ? undefined : after, () => undefined, runInfo);
};

/**
 * The conversation an agent session runs in: the one its key already has, or a new one this task owns, set up with
 * the agent's model and the codebase as its working directory, in the commit that records it.
 * @param runtime the task's runtime
 * @param input the run's input
 * @param job the batch and its dispatch
 * @param job.batch the batch
 * @param job.dispatch its dispatch
 * @param context cancellation
 * @returns the conversation's id
 */
const sessionOf = async (
    runtime: TaskRuntime<RunInput, Checkpoint, RunOutcome, object>,
    input: RunInput,
    job: { readonly batch: string; readonly dispatch: Dispatched },
    context: Context,
): Promise<ConversationId> => {
    const key = continuesSession(job.dispatch.job) ? job.dispatch.job : job.batch;
    let id: ConversationId | undefined;
    await runtime.commit(async (tx) => {
        const sessions = await tx.doc(Sessions, runtime.taskId);
        const known = sessions.byKey[key];
        if (known !== undefined) {
            id = known;
            return undefined;
        }
        const created = await tx.createConversation({ ownership: { kind: "task", taskId: runtime.taskId } });
        const model = input.models.byAgent?.[job.dispatch.agent];
        await configure(tx, created.id, {
            model: model === undefined ? input.models.default : model,
            cwd: input.codebase,
        });
        sessions.byKey[key] = created.id;
        id = created.id;
        return undefined;
    }, context);
    if (id === undefined) {
        throw new Error(`no conversation was recorded for ${key}`);
    }
    return id;
};

/**
 * Run one batch's agent in its conversation and say how it went. A run that does not answer within the timeout, or
 * whose wait throws, is recorded as timed out or crashed with its reason, so `next` closes the batch and the run stops
 * for the operator; the task's own cancellation is not a crash and passes on.
 * @param runtime the task's runtime
 * @param input the run's input
 * @param job the batch and its dispatch
 * @param job.batch the batch
 * @param job.dispatch its dispatch
 * @param context cancellation
 * @returns what is known of the run: its model and its conversation, and when it did not finish, why
 */
const runAgent = async (
    runtime: TaskRuntime<RunInput, Checkpoint, RunOutcome, object>,
    input: RunInput,
    job: { readonly batch: string; readonly dispatch: Dispatched },
    context: Context,
): Promise<RunInfo> => {
    const { batch, dispatch } = job;
    const model = input.models.byAgent?.[dispatch.agent] ?? input.models.default;
    let info: RunInfo = { model: `${model.provider}/${model.modelId}` };
    const { context: waiting, cancel } = withCancel(context);
    let timedOut = false;
    const timer = setTimeout(() => {
        timedOut = true;
        cancel("the agent timed out");
    }, agentTimeoutMs);
    try {
        const id = await sessionOf(runtime, input, job, context);
        info = { ...info, transcript: String(id) };
        const conversation = await runtime.conversation(id, context);
        if (conversation === undefined) {
            throw new Error(`the conversation of ${dispatch.job} is gone`);
        }
        const submission = await conversation.submit(
            { type: "input", content: dispatch.prompt, requestId: batch },
            context,
        );
        await submission.wait(waiting);
        return info;
    } catch (error) {
        if (!timedOut && context.abortSignal?.aborted === true) {
            throw error;
        }
        const reason = timedOut
            ? `the ${dispatch.agent} agent gave no answer in ${agentTimeoutMs / 60_000} minutes`
            : `the ${dispatch.agent} agent failed: ${error instanceof Error ? error.message : String(error)}`;
        return { ...info, outcome: timedOut ? "timed-out" : "crashed", reason };
    } finally {
        clearTimeout(timer);
    }
};

/**
 * One delivery, launched in one mode, as a durable task: `advance` calls `next` and commits what it gives,
 * the person's lines with it; `agent` runs the batch's one agent in a child conversation, its input carrying the batch
 * as its request id, and commits the batch as finished. Done and stop end the task with the action as its outcome, its
 * `tell` every line the run gave.
 */
export const RunTask = defineTask<RunInput, Checkpoint, RunOutcome>({
    name: "shape-and-deliver.run",
    version: 1,
    initial: () => ({ phase: "advance" }),
    phases: {
        advance: async (task, runtime, context) => {
            const { after, runInfo } = task.state.checkpoint;
            const action = await recoveredNext(task.input.runFolder, after, runInfo);
            await runtime.commit(async (tx) => {
                const told = await tx.doc(Told, runtime.taskId);
                told.lines.push(...action.tell);
                if (action.next === "dispatch") {
                    const [dispatch] = action.dispatch;
                    return { status: "running", checkpoint: { phase: "agent", batch: action.batch, dispatch } };
                }
                const result = { ...action, tell: [...told.lines] };
                return { status: "terminal", outcome: { status: "completed", result } };
            }, context);
        },
        agent: async (task, runtime, context) => {
            const { batch, dispatch } = task.state.checkpoint;
            const info = await runAgent(runtime, task.input, { batch, dispatch }, context);
            const runInfo = internalPath(task.input.runFolder, "run-info", `${batch}.json`);
            await mkdir(dirname(runInfo), { recursive: true });
            await writeFile(runInfo, JSON.stringify(info));
            await runtime.commit(
                () => ({ status: "running", checkpoint: { phase: "advance", after: batch, runInfo } }),
                context,
            );
        },
    },
    abort: async (_task, runtime, context) => {
        await runtime.commit(() => ({ status: "terminal", outcome: { status: "aborted" } }), context);
    },
});

/** The extension an app installs so its Harness runs shape-and-deliver's run tasks. */
export const ShapeAndDeliver = defineExtension({ name: "shape-and-deliver", tasks: [RunTask] });

/**
 * Launch one delivery under the app: check the typed launch as `read-delivery-request` does, and create its
 * run task, owned by the conversation the app gives.
 * @param conversation the app's conversation that owns the run
 * @param launched the typed launch, the codebase the agents work in, and their models
 * @param launched.request the typed launch
 * @param launched.codebase the codebase, on the work item's branch
 * @param launched.models the agents' models
 * @param context cancellation
 * @returns the run folder and the run task
 */
export const launchRun = async (
    conversation: Conversation,
    launched: { readonly request: DeliveryLaunch; readonly codebase: string; readonly models: AgentModels },
    context: Context,
) => {
    const runFolder = await launch(launched.request, () => undefined);
    const input: RunInput = { runFolder, codebase: launched.codebase, models: launched.models };
    const taskId = await conversation.commit(
        (tx) => tx.createTask(RunTask, input, { ownership: { kind: "conversation" } }),
        context,
    );
    return { runFolder, taskId };
};
