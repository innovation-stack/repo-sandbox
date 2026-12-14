# Acceptance tests for story 412: the analysis request

One file under `files/` holds every criterion's test: `apps/broker/__tests__/hello-action.live.test.ts` (AC-1 to AC-8), plus `hello-action-real-services.test.ts` unchanged (AC-9). Nine `AcceptanceTest` records; the check prints `no gap`. The codebase is untouched.

## Update after the approver's request

- The run is `bun run azure:live-check` and no other: `analysis-request.live.test.ts` and `analysis-request-real-services.test.ts` are to be deleted when the tests are applied (they are committed in the codebase and absent from `files/`). No live suite of its own is added.
- The scenarios now sit in the Hello live test's own describe, after the Hello tests, sharing its setup, services, observing layer, `setUp`, `call` and `Prepared`; only the data (the excluded and kept paths), the shell, `linesUnder`, skill probe and `seed` helpers are added at module level, and the helpers that need the run and project are inside the describe.
- Everything runs on the completed Hello run's own sandbox (`completed.id`); no second run or sandbox is made. The tests that lay out again come after every Hello test that reads that sandbox, its documents or the logs and spans, so none of them sees the changes.
- AC-7 is proved right after the completed run: its sandbox holds the skill and no `analysis-request*` file, before any layout again. It also reads the run's workspace from where the skill lies, which the later tests use. Its title is now "lays the Hello action's workspace out with the code-analysis skill and writes no analysis request", and the record carries it.
- AC-4 (no exclusions) is first of the layouts, as the project has none at that point; then the six-plus-one exclusions are set, as in the earlier version.
- AC-9 is held by `hello-action-real-services.test.ts`, which reads the one live file and so now covers these scenarios; I added no forbidden word to it (that test passes against the merged file).

## Checks run

- Typecheck, eslint (`--max-warnings 0`) and Prettier clean on the merged file, applied temporarily to the broker and restored; the real-services test passes. Nothing ran live: no Azure settings here.

## Guesses and limits

- Laying out again on a completed run's sandbox (same run id, `withRunClone`) is assumed to reuse the sandbox found by the run label, as AC-6 states; only a live run settles it. The re-clone also removes seeded files, so each test seeds again.
- The second repository of the two-repository test is a local git folder, its request from `analysisRequestOf` written to the sandbox directly; the broker's layout with two repositories is not exercised live.
- The `prepareRun` span itself is not covered: the request is proved by calling `withRunClone` with the `analysis` effect the broker passes, inside a span. A path with `?` is not tested (the open blocking question on the changes).
- The extra layouts add clone tokens to `mintedTokens` after the secrets test has run, so they are not searched for; the "connects to GitHub" test still holds for them.
- No orientation records existed, so no `proves`. No `TestSupportFile` or `LoadThreshold`.
