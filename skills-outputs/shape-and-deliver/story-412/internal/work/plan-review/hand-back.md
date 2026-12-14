# Review of the plan for story 412, round 3

I re-read the records, the proposed files and the hand-backs, and judged the whole again. The codebase is untouched. The check prints `no gap`.

- Defect (finding-1): the changes agent's blocking `?` Question has the id `question-1`, as the trace's first Question has; the plan page keeps one question per id (`reader-pages.tsx` line 74), so the approver never sees it. The changes agent re-appends it under another id (problem-1 reports the page rule).
- Defect (finding-5): the two committed files `analysis-request.live.test.ts` and `analysis-request-real-services.test.ts` are to be deleted per the tests hand-back, but no record or page carries it.
- Verified: the proposed code equals what the codebase holds for the changes agent's files; every awkward path I tried (space, no-break space, `[`, `]`, `{`, backslash, `*`, `!`, `#`, a trailing dot, a BOM, a NEL) is left out exactly under `ignore` and no sibling is. Error tags of the new write and read are handled by `prepareOne`; spans and logs carry only the count.
- Notes: `?` can be fixed by moving the skill's `ignore` pin from 7.0.5 (no way to write a literal `?`) to 7.0.12 or later (`\?` works); case matching; the flag-to-request line no test covers until the code-analysis action lands.
- Not settled without a run: that the request lands in a real sandbox and the skill reads it there.
