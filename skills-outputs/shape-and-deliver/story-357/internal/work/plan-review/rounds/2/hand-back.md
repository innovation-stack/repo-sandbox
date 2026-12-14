# Plan review, story 357, round 2

Read the brief, the three hand-backs and records, the proposed code files (diffed against the codebase) and the tests agent's live suite. Codebase untouched. `check` prints `no gap`; records not named by a finding are clean in my judgement. Ten findings (3 defects, 7 notes, no security).

## Round 1 findings
- Addressed: finding-1 and 2 (security) by the shared file stores group with a narrow grant role and no sandbox action on the provisioner; finding-3 and 4 (tests) by the rewritten AC-3 (token call, two error codes) and AC-5 (the provisioner's own pass, status failed, reason timeout).
- Not addressed, restated as notes: two reads (about 180 s), ready organizations and the release pass, the unconfirmed guesses, AC-7's scope, expected names from code.

## New
- defect: the grant of the blob data role is not bound to the organization's own container or group identity in the door, against what the changes hand-back says.
- defects in the tests agent's file: it reads `organizationFileStore.testLabel`, which does not exist, and builds the first organization's subnet from the account's group, now the shared one.
- notes: AC-6's cleanup counts tagged resources and reads back no rule or connection; no unit test of the new pure guard rails.

## Not settled without a run
The volume route and readiness state, the data action names, IMDS and curl in the sandbox image, whether the role condition accepts PrincipalType on a delete, and whether a volume stays unready while the container is unreachable.
