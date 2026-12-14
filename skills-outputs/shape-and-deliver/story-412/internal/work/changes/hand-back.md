# Code changes for story 412: the analysis request

Ten files under `files/` (none added, none generated, nothing deleted), each with a `ChangedFile` record; four `DesignDecision`, one `PlanView` and one blocking `Question` in `records.jsonl`; the check prints `no gap`. The codebase itself is untouched; I applied the files to a scratch copy of the workspace to check them.

## What changes

- `packages/domain/src/sandbox/operations.ts` (new `analysisRequestOf`, `analysisRequestPathOf`) writes the request: `## Output Root` is `<workspace>/.agents/analysis`, `## Source Roots` each cloned repository's folder, `## Leave Out` one `- <pattern>: Excluded from the analysis by the project` line per excluded path. With one repository a rule is `/<path>`, with several `/<repository folder>/<path>` (the skill matches from the one root, or from the workspace), which is what keeps a rule to its own repository.
- `packages/domain/src/project/operations.ts` gets `listExclusionsOfRepositories` (read by project id; notes `exclusion.count` on the span).
- `packages/domain/src/run/model.ts`: an action says whether its workspace gets a request (`analysisRequest`), Hello `false`. This follows question 1 of the trace at its recommendation.
- `apps/broker/src/features/broker/sandbox.ts`: `withRunClone` takes an optional `analysis` effect; after the layout command and before the clones it writes the request with `provider.writeFile` (overwrites, makes nothing else change). `prepare-runs.ts` passes it for an action marked as reading one. `main.ts` and the two existing tests that run `prepareRuns` (`prepare-runs.test.ts`, `hello-action.live.test.ts`) only add `ExclusionRepositoryDb` to their storage layer, since the preparation now reads it; they are otherwise unchanged.
- New term: `AnalysisRequest` in `packages/domain/src/sandbox/model.ts`, `@definition` copied unchanged from the story's `Terminologies` sentence ("Analysis request: the file the code-analysis skill reads, naming its source folders, the folder it keeps the analysis in and what to leave out; not a run's request key.").
- One unit test block in `packages/domain/src/sandbox/operations.test.ts` pins the exact written text (sections, anchoring, none excluded, awkward paths). It uses no double.
- No `@user-journey` applies; no journey was written or changed. No file is generated.

## Escaping (AC-2), checked against the real skill

I ran the skill's own `read-analysis-request.ts` and its `leftOut` (the `ignore` 7.0.5 it ships) on requests built by the same rules, over about fifty awkward paths in one and two repositories (space, `: `, `<!-- -->`, quotes, leading `!` `#` `-` `@`, `*`, `**`, `a/**`, `[`, `]`, `[a-z]`, backslashes, regex characters, unicode): each left out exactly that path and what is under it, nothing beside it, nothing in the other repository; the CLI accepted the request (AC-5). The rules: every whitespace character (the `\s` of JavaScript, which the skill's `trim()` and `ignore` both strip: space, no-break space, U+3000, U+2028 and the like) as a one-character class such as `[ ]`, `<` as `[<]`, `*` as `[\*]`, `[` as `\[`, backslash as `\\` (`\*` and `[*]` do not work in `ignore`).

## Doubts and limits

- Blocking question: `ignore` turns every `?` into "any one character" and offers no way to write a literal one, so a path holding `?` also leaves out same-length siblings (AC-2's "glob character" holds for `*` and `[` only). The plan keeps the `?` as is; the skill needs its own story. The tests must use no `?` path.
- Case (question 2 of the trace) is accepted as the trace recommended: the skill compares without case.
- The acceptance tests (tests agent) cannot import the skill from `.agents/skills/code-analysis` (the broker does not depend on it); they must run `read-analysis-request.ts` from `/opt/repo-sandbox/skills/code-analysis` inside the real sandbox, and call `withRunClone` with the `analysis` effect since no action marked as reading a request exists yet.
- The workspace's `.agents/analysis-request.md` and `.agents/analysis` are my choice of places; nothing in the codebase fixed them.
- Verified in a scratch copy: domain `tsc`, eslint and all 121 tests pass; broker `tsc` and eslint are clean. The broker's own tests need Postgres, and the live ones the Azure group, so I ran none; only a run can show the request lands in a real sandbox and is read there.

## Update after review

- `patternOfPath` in `packages/domain/src/sandbox/operations.ts` now writes every `\s` character as `[<character>]`, not only the space; the unit test in `operations.test.ts` gains a no-break space, U+3000 and U+2028 path. Proved with the skill's own `readAnalysisRequest` and `leftOut` on requests using the same rule: each of those paths, a tab and an em space is left out with what is under it, and neither the path with the character swapped nor (for an end character) the trimmed path is.
- The live test's awkward exclusions belong to the tests agent's files, not mine; they should add one such path (for example a no-break space) and read it with the skill's reader.
