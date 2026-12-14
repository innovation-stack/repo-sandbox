# Trace of story 412: the analysis request

Records: 41 `PathStep` (AC-1 to AC-9) and 2 `Question`, in `records.jsonl`; the check prints `no gap`. Nothing in the codebase was changed. `customInstructions` was empty; the orientation records file is empty, so no step cites one.

## What exists today

- A run is prepared in `apps/broker/src/features/broker/prepare-runs.ts` (lines 42-92): it reads the run's repositories, then `withRunClone` in `sandbox.ts` (231-319) lays the workspace out with the layout script (`packages/domain/src/sandbox/operations.ts` 100-126, run by `layOutWorkspace`, `sandbox.ts` 154-164) and clones. Nothing writes a request. `provider.writeFile` exists (`packages/sandbox/src/sandbox.ts` 225-229), overwriting and making folders.
- Exclusions are read per project and repository by `ExclusionRepository.list` (`packages/domain/src/project/ports.ts` 158-161, `packages/db/src/project/exclusion-repository.ts` 32-47). The only domain operation reading them, `listExclusionsOfProject` (`project/operations.ts` 364-378), takes a project's address name and also finds the project; the broker holds a project id, so a read by id is new. `apps/broker/src/main.ts` (28-39) does not provide `ExclusionRepositoryDb`, so the broker's composition and its tests need it.
- The only action is Hello (`packages/domain/src/run/model.ts` 77, 114-120). No code-analysis action exists and nothing says whether an action's workspace needs a request: this is question 1.
- The skill's request is markdown (`.agents/skills/code-analysis/shared/run/analysis-request.ts`): `## Output Root`, `## Source Roots` (absolute folders, none inside another), `## Leave Out` with one `- <pattern>: <reason>` line each. `read-analysis-request.ts` checks it and writes its own copy.

## Findings the plan must use

- Paths the skill matches against are relative to the base of the source roots (`sourceBase`, `analysis-layout.ts` 26-36; `source-roots.ts` 25-31). With one repository that base is the repository itself, so a rule is `/<path>`; with several it is the common parent, so a rule must be `/<repository folder>/<path>`. Anchoring each rule to its own repository (AC-3) therefore depends on how many repositories the run holds. The repository folder is the name without its owner (`repositoryFoldersOf`, `operations.ts` 155-167), limited to letters, digits, dot, dash and underscore.
- The pattern is gitignore syntax read by `ignore` (`left-out.ts`). An `ExclusionPath` may hold anything except control characters (`code-host/model.ts` 71-76), so each path must be escaped: a leading `/`, a backslash, `*`, `?`, `[`, a leading `!` or `#`, trailing spaces.
- The markdown reader also mangles some valid paths before gitignore sees them: it splits a line at the first `: ` (`pair`), strips `<!-- ... -->` (`withoutComments`), takes off surrounding double quotes (`unquoted`) and trims spaces. The escaping must therefore also avoid a `: `, `<!--`, a leading or trailing quote and a leading or trailing space in the written text (for example a space as `[ ]`). AC-2 is only proven by running the real skill's `read-analysis-request.ts` and its listing on a request with such paths.
- The skill compares case-insensitively (`ignore` default), so `Src` also leaves out `src`: question 2. I did not widen the work to the skill.
- Layout twice (AC-6): the layout script already leaves a skill that is there alone; the request is a separate write that overwrites, so only it changes. The exclusions are read when the workspace is laid out, so a later layout may write a different request (the story puts a fixed one out of scope).
- Spans and logs (AC-8): `prepare-runs.ts` already forbids repository names and paths in its header comment (15-16); `listExclusionsOfProject` already notes `exclusion.count` on its span (376). The request text holds paths, so it must never be passed to a log, a span, an error's fields or `WorkspaceNotLaidOut`.
- Tests (AC-9): `run-workspace.test.ts`, `run-clone.test.ts` and `run-request.test.ts` use the stand-in sandbox service, the in-memory vault and in-memory sandboxes, which AC-9 forbids for this story. The model is `hello-action.live.test.ts` (real database, Azure sandbox service and GitHub App) and the check on its source in `hello-action-real-services.test.ts` (13-29), which is for the Hello tests alone, so a like check for this story's tests is new. A live test can make the skill read the request inside the real sandbox, since the disk image holds the release's skill at `/opt/repo-sandbox/skills/code-analysis`.

## Rules of an AGENTS.md that cannot apply

- The workspace rule that a layer reaches another only if its `Depends on` lists it: the broker's list holds no `code-analysis`, so a broker test cannot run the skill from `.agents/skills/code-analysis` by path or command; it must run the copy in the sandbox's disk image. I did not trace a path that reaches the skill from the repository.
- The broker's rule "only a test imports the in-memory vault and test code hosts" holds, but AC-9 narrows it further for this story's tests.
- No `@user-journey` applies: the story and its epic name none and no screen is touched, so `journey-footprint.ts` and `journey-routes.ts` were not run.

## Doubts

- Question 1 (what marks a code-analysis run) and question 2 (case) have non-blocking recommendations that the plan follows until the approver answers.
- With no code-analysis action, nothing a person can start reaches the new step in production; the first end-to-end use is the code-analysis action story.
- A live test needs an Azure sandbox group, a disk image holding the skill that matches this branch, and the testing GitHub App (`bun run azure:live-check`); I did not run any.
- A run's own repository set (copied at request) can differ from the project's chosen set later; exclusions of a repository no longer chosen are already removed with it, so such a repository simply has none.
