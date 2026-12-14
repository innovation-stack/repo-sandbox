# Fix failing checks: story 412

## What I found
- The work is already committed (`ac15df02`, Refs: 412). The check named one difference: `packages/domain/src/sandbox/operations.test.ts` differs from the approved plan only by the formatter's layout of the awkward-path list (around line 265). Recorded as a `Deviation`; no code change was needed.
- AC-1 to AC-8 "have no passing test" because their tests are in `apps/broker/__tests__/analysis-request.live.test.ts`, which `apps/broker/vitest.config.ts` excludes unless `REPO_SANDBOX_LIVE_CHECK=1`. The broker's `junit.xml` therefore holds only AC-9's file. The suite needs the cloud organization `bun run azure:live-check` prepares (Azure, Docker, the testing GitHub App and model keys from `.env.local`). The worktree has no `.env.local`.

## What I did not do
- I did not run the live check: it spends cloud money and needs secrets, so I recorded a blocking `Question` with the recommended answer (you run it from the checkout holding `.env.local`) and left the tree unchanged. I did not weaken or edit any test.

## What I ran
- The check command: before the Deviation, it printed the one difference above. Layer verifies were not rerun: nothing in the code changed, and the earlier round's verifies for workspace, domain, http-api, db, provisioner, http-server, web, agents, sandbox, broker, release and azure-live-check all exited 0 (`code/layer-checks.json`).
