# Acceptance tests for story 357 (a file store for each organization)

## What I did
- Kept the code agent's live suite as the proof of AC-1 to AC-5, unchanged: `apps/provisioner/__tests__/organization-file-store.live.test.ts` (copied under `tests/files`). I read it against each criterion. Every expected value comes from the criterion or from Azure read back (default-deny, shared key off, one subnet rule, one data role, the volume found only in its own group, 403 for the other organization's account, the repeat equal to the snapshot before it, `timeout` near 90 seconds). None comes from the code's formulas.
- AC-6 is a command check in `azure-live-check`: `bun run live-check`. Exit 0 means the run prepared an organization, ran its suites (which read back the file store, rule and connection) and found nothing tagged as the organization's left after removal (`infra/azure-live-check/src/main.ts` 100-130).
- AC-7 is a command check in `provisioner`: a grep that fails if the live file holds an in-memory implementation, mock, stub or fake.
- `check` prints `no gap`. The codebase is untouched.

## Left out, guessed, doubts
- Only a run settles these: the live suite is excluded from a plain run of the provisioner (`vitest.config.ts`) and runs only inside the live check (`suites.ts` 19), so AC-1 to AC-5 are credited only from that run's JUnit file, and AC-6 passes only when AC-1 to AC-5's suite also passes in it. All of them need the subscription, the installer and `az login`.
- The code agent's guesses carry over (volume route and body, `curl` in the trial image for the 403, the data action names). A wrong guess fails AC-1, AC-3 or AC-5.
- AC-5 runs the mount's cut-off by removing the subnet rule, then prepares again to restore it; if that second step fails the account stays broken until the organization's removal.
- AC-7's grep is a rough proxy: it reads the file's words, not its imports, and covers only this live suite, not the five existing unit tests the code agent edited, which keep their own stubs.
- I wrote no unit test for the new guard rails (unlocked account, blob role outside a container); the live suite pins them only indirectly. The code agent raised the same point; it is left to the approver.
