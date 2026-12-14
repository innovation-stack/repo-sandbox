# Review of the plan for story 412

I read the story, the trace, the proposed files, the two test files and the hand-backs, and ran the skill's `ignore` 7.0.5 on the rules the plan writes. The codebase is untouched.

- One defect: a path ending in a Unicode space (no-break space and similar) is read back without that character, so AC-2 is not met for it. Fix is in `patternOfPath` (`operations.ts` 147-148), with a test path.
- Notes: blocking question-1 (`?`) is confirmed real (`?`, `\?`, `[?]` all fail); case-insensitive matching (trace question 2) has no record on the changes so the approver would not see it; the flag-to-request wiring in `prepare-runs.ts` is not covered by any test.
- Judged sound: Hello gets no request (AC-7), the request is rewritten alone on a layout again (AC-6), anchoring per repository when there are several (AC-3), counts only on spans (AC-8), live tests with no double (AC-9), the term's definition matches the story's Terminologies sentence. No screen is touched, so no journey applies.
- Not settled without a run: that the request lands in a real sandbox and the skill reads it there.
