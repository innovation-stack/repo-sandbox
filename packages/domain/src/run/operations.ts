import { Effect, Option, Schema } from "effect";
import type { ProjectId } from "../project/model";
import type { Repository } from "../code-host/model";
import type { DiskImage } from "../release/model";
import {
    type Action,
    ActionName,
    actions,
    type RequestKey,
    type Run,
    RunReport,
    type RunId,
    type StageName,
} from "./model";
import { ActionUnknown } from "./errors";
import { type RunMove, RunRepository } from "./ports";

/** The folder the release puts the agents program in, inside a run's sandbox. */
export const agentsProgramFolder = "/opt/repo-sandbox/agents";

/**
 * The action with the name, from the closed set.
 * @param name what a caller asked for, any text
 * @returns the action, or `ActionUnknown` when the name is not one of the set
 */
export const actionNamed = (name: string): Effect.Effect<Action, ActionUnknown> =>
    Schema.is(ActionName)(name) ? Effect.succeed(actions[name]) : Effect.fail(new ActionUnknown());

/**
 * The folder in the workspace where a stage keeps the documents it produced.
 * @param workspace the run's workspace
 * @param stage the stage
 * @returns the stage's documents folder
 */
export const documentsFolderOf = (workspace: string, stage: typeof StageName.Type) =>
    `${workspace}/.repo-sandbox/documents/${stage}`;

/**
 * The command that starts an action's program in a run's sandbox and leaves it running in the background: the shell ends
 * as soon as the program is started, so a call that starts it never waits for it. The program is given the model's
 * settings, which hold no key, and the run's workspace.
 * @param action the action
 * @param workspace the run's workspace
 * @param environment the settings the program reads, by name
 * @returns the program and its arguments
 */
export const startCommandOf = (
    action: Action,
    workspace: string,
    environment: Readonly<Record<string, string>>,
): readonly string[] => [
    "sh",
    "-c",
    'cd "$1" && shift && (nohup "$@" > /dev/null 2>&1 &)',
    "sh",
    agentsProgramFolder,
    "env",
    ...Object.entries(environment).map(([name, value]) => `${name}=${value}`),
    ...action.command,
    workspace,
];

/** The command that asks the running program where the run stands: it prints one line, and ends with a code when the program does not answer. */
export const statusCommandOf: readonly string[] = [
    "sh",
    "-c",
    'cd "$1" && exec bun --no-env-file apps/agents/src/main.ts run-status',
    "sh",
    agentsProgramFolder,
];

/**
 * What a status command printed, read as the program's report.
 * @param printed the command's standard output
 * @returns the report, or none when what was printed is not one
 */
export const reportOf = (printed: string) =>
    Effect.try(() => JSON.parse(printed) as unknown).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(RunReport)),
        Effect.option,
    );

/**
 * The stage a run is in: the first stage of its action that is not finished, once its program is running, or none before
 * that and none when every stage is finished. A failed run is in the stage it failed in.
 * @param run the run
 * @param done the stages it has finished
 * @returns the stage, or none
 */
export const currentStageOf = (run: Run, done: readonly (typeof StageName.Type)[]) =>
    ["requested", "provisioning", "ready"].includes(run.state)
        ? Option.none<typeof StageName.Type>()
        : Option.fromNullishOr(actions[run.action].stages.find((stage) => !done.includes(stage)));

/**
 * Marks the work as done on one run: the spans it starts and the logs it writes carry the run's id, and so does the span
 * running now. Only the id, never the request key, which the caller made up and may hold anything.
 * @param id the run's id
 */
export const forRun =
    (id: typeof RunId.Type) =>
    <A, E, R>(work: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
        Effect.annotateCurrentSpan("run.id", id).pipe(
            Effect.andThen(work),
            Effect.annotateSpans({ "run.id": id }),
            Effect.annotateLogs({ "run.id": id }),
        );

/**
 * Records a request to run on a project of the organization a call acts for: the run the request key already names on
 * the project, or a new one in requested that keeps the repositories given as its own set, so a later change of the
 * project's choice leaves the run's set as it was. A request made twice, also at once, gets the one run, and a repeat is
 * answered with that run, with the set it has, even when none are given. A request that would make a new run with none
 * given is refused, and no run is made. The span carries the run's id and the count of repositories, never a name.
 * @param project the project's id, of a project the caller has confirmed takes a run
 * @param key the request key the caller made up for this request
 * @param repositories the repositories the project has chosen, as the caller read them
 * @param action the action the run performs, one of the closed set
 * @returns the run, or `NoRepositoryChosen`
 */
export const requestRun = (
    project: typeof ProjectId.Type,
    key: typeof RequestKey.Type,
    repositories: readonly Repository[],
    action: typeof ActionName.Type,
) =>
    RunRepository.use((repository) =>
        repository.request(project, key, repositories, action).pipe(
            Effect.tap((run) => Effect.annotateCurrentSpan("run.id", run.id)),
            Effect.tap(() => Effect.annotateCurrentSpan("repository.count", repositories.length)),
        ),
    );

/**
 * The repositories the run of the organization a call acts for was made with, alphabetical by full name: its own copy of
 * the project's choice at the time of the request.
 * @param id the run's id
 * @returns the repositories, at least one for any run a request made
 */
export const getRunRepositories = (id: typeof RunId.Type) =>
    RunRepository.use((repository) => repository.repositories(id)).pipe(forRun(id));

/**
 * The run of the organization a call acts for with the id.
 * @param id the run's id
 */
export const getRun = (id: typeof RunId.Type) => RunRepository.use((repository) => repository.get(id)).pipe(forRun(id));

/**
 * Moves a run of the organization a call acts for to another state and records the change: the state it left, the state
 * it entered, when, and for a failure its named reason. A move the run moves do not allow from the run's state is
 * refused, and the run stays as it is.
 * @param id the run's id
 * @param to the state, and the reason when it is failed
 * @returns the run in its new state
 */
export const moveRun = (id: typeof RunId.Type, to: RunMove) =>
    RunRepository.use((repository) => repository.move(id, to)).pipe(forRun(id));

/**
 * Every recorded state change of a run of the organization a call acts for, oldest first, starting with its entering
 * requested.
 * @param id the run's id
 */
export const listRunStateChanges = (id: typeof RunId.Type) =>
    RunRepository.use((repository) => repository.changes(id)).pipe(forRun(id));

/**
 * Every run that waits to be prepared, whichever organization it belongs to: the requested ones and the provisioning ones
 * a stopped broker left, oldest first.
 */
export const listWaitingRuns = RunRepository.use((repository) => repository.listWaiting);

/**
 * Records the disk image a run of the organization a call acts for boots from, once: a run that has one keeps it.
 * @param id the run's id
 * @param diskImage the id of the organization's disk image the run should boot from
 * @returns the id the run holds, the first one recorded
 */
export const recordRunDiskImage = (id: typeof RunId.Type, diskImage: DiskImage["id"]) =>
    RunRepository.use((repository) => repository.recordDiskImage(id, diskImage)).pipe(forRun(id));

/**
 * Every run that is ready or running, whichever organization it belongs to, oldest first: the ones whose program is to be
 * started or checked.
 */
export const listActiveRuns = RunRepository.use((repository) => repository.listActive);

/**
 * Records that a run of the organization a call acts for finished a stage, and moves it to stage done; a stage already
 * recorded changes nothing.
 * @param id the run's id
 * @param stage the stage that ended
 * @returns the run
 */
export const recordStageDone = (id: typeof RunId.Type, stage: typeof StageName.Type) =>
    RunRepository.use((repository) => repository.recordStageDone(id, stage)).pipe(forRun(id));

/**
 * The stages a run of the organization a call acts for has finished, in the order they finished.
 * @param id the run's id
 */
export const getStagesDone = (id: typeof RunId.Type) =>
    RunRepository.use((repository) => repository.stagesDone(id)).pipe(forRun(id));
