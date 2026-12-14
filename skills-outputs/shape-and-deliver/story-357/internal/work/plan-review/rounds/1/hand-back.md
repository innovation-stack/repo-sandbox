# Plan review, story 357 (file store)

Read the brief, the three hand-backs and records, the 28 proposed files (not applied) and the AGENTS.md of azure, provisioner, domain, db, infra-azure and azure-live-check. Codebase untouched. `check` prints `no gap`; records not named by a finding are clean in my judgement.

## Findings (9)
- 2 security: the Azure-side grant condition lets the provisioner give the blob data role to any service principal at any scope (only in-process guard rails confine it to a container); the provisioner role gains sandbox create/delete data actions against its own stated rule.
- 2 defects (tests): AC-3 uses an anonymous curl, so 403 does not prove a network or role refusal; AC-5 calls the door directly instead of the pass, so "not marked ready, reason timeout" is unproved.
- 5 notes: two mount tries (about 180 s vs the criterion's 90 s), AC-7 grep scope, group re-PUT on ready organizations, unconfirmed guesses (volume route, action names, curl, PrincipalType), expected names computed from code.

## Checked and held
- New kind order, db check and migration record, `listAwaitingRelease` clause, removal order, `timeout` reason path (not retried by `prepareMissing`), layer rules (azure holds rules only, calls go through the door), term definition taken from the story's Terminologies sentence, no screen or journey touched.

## Not settled without a run
Every live behaviour above; the live suite is excluded from plain runs.
