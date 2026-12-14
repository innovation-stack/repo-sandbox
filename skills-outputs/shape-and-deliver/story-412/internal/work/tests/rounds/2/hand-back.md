# Acceptance tests for story 412: the analysis request

Two files under `files/`, nine `AcceptanceTest` records (one per criterion); the check prints `no gap`. The codebase is untouched.

## What I wrote

- `apps/broker/__tests__/analysis-request.live.test.ts` (live, selected only by `bun run azure:live-check`, like the Hello action's): one real run, one real sandbox, the testing repository chosen, then
  - no exclusions: the request holds no rule and the skill leaves no file out;
  - six exclusions set through the project's own exclusion repository (a folder with a space, a leading `!`, a leading `#`, a `*`, a `[1]`, a plain folder): the request lists the cloned folder as its one source root and one reasoned rule each;
  - the skill itself (`read-analysis-request.ts`, `inventory-codebase.ts list`, and its `leftOut`) runs in the run's sandbox on tracked files I seed, with look-alike siblings (`bang.txt`, `starX.txt`, `1.txt`, `plains/`): the left-out set must equal the excluded files exactly;
  - two repositories (the live clone and a second folder with the same names): excluding in one leaves out only that one's files, both ways round;
  - laid out again with the request deleted and one exclusion removed: the request returns with five rules, and the workspace listing and a hash of the skill folder are unchanged;
  - spans carry `exclusion.count` (0, 6, 5) and no span or log holds any seeded or excluded path;
  - a Hello run prepared by the real `prepareRunsEvery` loop: skill present, no `analysis-request*` file anywhere in the sandbox.
- `apps/broker/__tests__/analysis-request-real-services.test.ts`: reads the live file's source for any in-memory, stand-in, test code host, model double or skip, as the Hello action's does (AC-9).

## Guesses and limits

- Nothing ran live: no Azure settings here. I typechecked and linted both files against a scratch copy with the proposed code applied (clean), and ran the same skill commands and probe locally on a temp workspace with the real skill and the request text the proposed code writes: left-out sets matched the expected ones for one repository and for two.
- The second repository of the two-repository test is not a code-host repository: only one live repository exists, so its request comes from `analysisRequestOf` and is written to the sandbox directly; the broker's layout with two repositories is not exercised live.
- No action marked as reading a request exists, so the request is proved by calling `withRunClone` with the `analysis` effect the broker passes (`listExclusionsOfRepositories`), inside a span; the `prepareRun` span itself is not covered. This follows the code agent's note.
- A path with `?` is not tested (the open blocking question on the changes); no seeded path holds one.
- Seeded files are `git add`ed in the run's own clone; a layout again re-clones, which removes them, so tests seed again after each layout. Tests share one run and one sandbox and run in order, as the Hello action's live tests do.
- The skill's `inventory-codebase.ts list` and a small `bun -e` program importing the skill's `analysisPaths` and `leftOut` are how the test sees what is left out; no other skill stage is run.
- The domain unit test the code agent added is pure and uses no double; I added no other unit test.
- No orientation records existed, so no `proves` is cited. No `TestSupportFile` or `LoadThreshold` is needed.

## Update after review

- The live test's awkward exclusions gain `repo-sandbox-nbsp.txt` followed by a no-break space (U+00A0), the case a trim or `ignore` would strip. Its kept look-alikes are `repo-sandbox-nbsp.txt` (trimmed) and the same name ending in U+3000 (character swapped), so the left-out set must equal the excluded files exactly. It is a file, seeded with the others; the rule counts (7, 6) follow `excludedPaths.length`. The AC-2 title and outcome name the closing no-break space, and the record carries the same title.
- Proved with the skill's own reader logic: the leave-out line the proposed `patternOfPath` writes (`[<character>]` for every `\s`) is read back by the same cut-at-`: ` and `trim()` as `/repo-sandbox-nbsp.txt[<nbsp>]`, and the skill's `ignore` 7.0.5 matches that file only, not the trimmed name, the U+3000 name or the ASCII-space name. The skill's CLI could not run here (its sqlite dependency is not installed); nothing ran live. The unit test of the written text is the code agent's, already updated.
- The check prints `no gap`.
