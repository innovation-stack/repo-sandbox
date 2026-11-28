import { DocumentNotFound, RunNotFound } from "@repo-sandbox/domain/run/errors";
import { DocumentName, StageOutput, type RunId, type StageName } from "@repo-sandbox/domain/run/model";
import { currentStageOf, documentsFolderOf, forRun, getRun, getStagesDone } from "@repo-sandbox/domain/run/operations";
import type { OrganizationId } from "@repo-sandbox/domain/organization/model";
import { getProject } from "@repo-sandbox/domain/project/operations";
import type { ProjectId } from "@repo-sandbox/domain/project/model";
import { workspaceOf } from "@repo-sandbox/domain/sandbox/operations";
import { Effect, Option, Schema } from "effect";
import { inScopeOf } from "./operations";
import { withFoundRunSandbox } from "./sandbox";

// Spans and logs here carry the run's id and counts: never a document's name or what it holds, since both may hold
// customer data. A document is read from the run's sandbox when asked and is kept nowhere else.

/**
 * Finds the run of a project of the organization: the project is confirmed to be the organization's first, and a run of
 * another project is not found, so a run is never read through a project that is not its own.
 * @param project the project the call names
 * @param run the run's id
 * @returns the run and the stages it has finished
 */
const runOfProject = (project: typeof ProjectId.Type, run: typeof RunId.Type) =>
    Effect.gen(function* () {
        yield* getProject(project);
        const found = yield* getRun(run);
        if (found.projectId !== project) {
            return yield* new RunNotFound();
        }
        return { run: found, done: yield* getStagesDone(run) };
    });

/**
 * Where a run stands and the documents of the stages it has finished: the run's state and, when it failed, its reason,
 * the stage it is in, the stages finished, and the name of each document those stages produced, listed from the run's
 * sandbox. A stage that has not finished has no document listed, so a run whose stage has not finished answers its state
 * and stage and no document, and a run that failed in its stage answers none for it.
 * @param organization the organization the call names
 * @param project the project the call names
 * @param run the run's id
 * @param stage only this stage's documents, when given
 * @returns the run, its finished stages, its current stage and the documents; `ProjectNotFound` when the project is not
 * the organization's, `RunNotFound` when the run is not the project's, or the sandbox's failures when a document must be
 * listed
 */
export const listDocuments = (
    organization: typeof OrganizationId.Type,
    project: typeof ProjectId.Type,
    run: typeof RunId.Type,
    stage?: typeof StageName.Type,
) =>
    Effect.gen(function* () {
        const { run: found, done } = yield* runOfProject(project, run);
        const wanted = stage === undefined ? done : done.includes(stage) ? [stage] : [];
        const workspace = yield* workspaceOf({ organization, project, run }).pipe(Effect.orDie);
        const documents =
            wanted.length === 0
                ? []
                : yield* withFoundRunSandbox(organization, run, (sandbox, provider) =>
                      Effect.forEach(wanted, (each) =>
                          provider.listFolder(sandbox, documentsFolderOf(workspace, each)).pipe(
                              // A stage that made no folder made no document.
                              Effect.catchTag("FileNotFound", () => Effect.succeed([])),
                              // What the stage left in its folder, named, is its output.
                              Effect.map((entries) =>
                                  Schema.decodeSync(StageOutput)(
                                      entries
                                          .filter(
                                              (entry) => entry.kind === "file" && Schema.is(DocumentName)(entry.name),
                                          )
                                          .map((entry) => entry.name),
                                  ).map((name) => ({ stage: each, name })),
                              ),
                          ),
                      ).pipe(Effect.map((perStage) => perStage.flat())),
                  );
        yield* Effect.annotateCurrentSpan("document.count", documents.length);
        return { run: found, done, current: Option.getOrNull(currentStageOf(found, done)), documents };
    }).pipe(inScopeOf(organization, project), forRun(run), Effect.withSpan("Broker.listDocuments"));

/**
 * One document of a finished stage, read whole from the run's sandbox as text. A stage that has not finished has none,
 * and a stage that finished without a document of that name has none of that name.
 * @param organization the organization the call names
 * @param project the project the call names
 * @param run the run's id
 * @param stage the stage
 * @param name the document's name
 * @returns what the document holds; `DocumentNotFound` when the stage has not finished or made no such document,
 * `ProjectNotFound` or `RunNotFound` as `listDocuments` has, or the sandbox's failures
 */
export const readDocument = (
    organization: typeof OrganizationId.Type,
    project: typeof ProjectId.Type,
    run: typeof RunId.Type,
    stage: typeof StageName.Type,
    name: typeof DocumentName.Type,
) =>
    Effect.gen(function* () {
        const { done } = yield* runOfProject(project, run);
        if (!done.includes(stage)) {
            return yield* new DocumentNotFound();
        }
        const workspace = yield* workspaceOf({ organization, project, run }).pipe(Effect.orDie);
        const bytes = yield* withFoundRunSandbox(organization, run, (sandbox, provider) =>
            provider.readFile(sandbox, `${documentsFolderOf(workspace, stage)}/${name}`),
        ).pipe(
            Effect.catchTags({
                FileNotFound: () => Effect.fail(new DocumentNotFound()),
                // A document over the limit was cut off: it is not served, and it is the program's fault, not a person's.
                ResponseTooLarge: () => Effect.die("a document is larger than the sandbox gives out"),
            }),
        );
        return new TextDecoder().decode(bytes);
    }).pipe(inScopeOf(organization, project), forRun(run), Effect.withSpan("Broker.readDocument"));
