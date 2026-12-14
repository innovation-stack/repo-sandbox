# Plan review, round 4, story 357

## What I did
- Read the work item, the three hand-backs, the current records, the provisioner's file store preparation, the door's file store calls and the live suite; the codebase is untouched.
- Round 3, judged: addressed are the single live suite file with one `testLabel`, the second read only for a role made by the call, the release pass order and comment, AC-6's read-back by id, `inOwnFileStore`'s prefix check, the stale bits comment and AC-7's scope (decision-7).
- Not addressed, written again: the guessed Azure names (note), expected names taken from `namesOf` (note), no unit test for the pure guard rails (note).
- Still open as a defect: a new organization's wrong setting is cut off at about 180 seconds against AC-5's 90, recorded only as a decision, and no test covers that path.

## Left out and doubts
- I ran no test; the live suite needs the subscription. Only a run can settle whether the volume's `Succeeded` state depends on reaching the container.
- I did not re-read the whole of every proposed file; I read the file store preparation, the door's file store calls and the test's bounds against the criteria.
