## Summary

- When the workspace of a run whose action reads an analysis request is laid out, the broker writes that request into it: each cloned repository as a source folder, a folder for the analysis, and one rule with a reason for each exclusion the project holds at that moment.
- Each excluded path is written so the code-analysis skill leaves out exactly that file or folder, whatever characters it holds, and only in its own repository; this is what the code-analysis action story (#367) needs before it can run the skill.
- The live proof sits in the Hello live suite, so `bun run azure:live-check` stays the single command that runs every live check.

Closes #412

## Changes by layer

| Layer | What changed and why |
| --- | --- |
| broker | Laying out a run's workspace now writes the analysis request after the skill is in place, over any request already there, for an action marked as reading one; Hello is marked as not. The preparation reads the project's exclusions, so `main.ts` provides the exclusion storage. The Hello live suite gains the request's scenarios on the completed Hello run's own sandbox. |
| domain | The `AnalysisRequest` term, the text of a request built from the repositories and their excluded paths, its place in the workspace, and a read of a project's exclusions by project id that notes only their count on its span. |

## Proof, per acceptance criterion

Unit tests ran in each layer's `bun run verify` (domain and broker passed). The live tests ran in `bun run azure:live-check` on 2026-11-16 against a trial image of `188d611`: every suite passed (broker 17/17, sandbox 1/1, provisioner 10/10) and cleanup left nothing behind.

### AC-1: the request lists each cloned repository as a source folder and each exclusion as a rule with a reason

- domain: writes the source folders, the analysis folder and one reasoned rule for each excluded path: passed
- broker, live: lists the cloned repository as a source folder and each exclusion as a rule with a reason: passed

### AC-2: a path with a space, a glob character or a leading `!` or `#` is left out and no other

- domain: writes a path with a space, a colon, a glob character, a comment, a leading `!` or `#` or a backslash as one rule that reads back as it: passed
- broker, live: leaves out exactly the excluded path that holds a space, a glob character, a leading ! or #, or a closing no-break space, and no other: passed

### AC-3: an exclusion in one repository leaves out no file of another

- domain: anchors each rule to its own repository's folder when there are several: passed
- broker, live: leaves out no file of another repository for an exclusion in one repository: passed

### AC-4: a project with no exclusions leaves nothing out

- domain: leaves nothing out when nothing is excluded: passed
- broker, live: leaves nothing out when the project has no exclusions: passed

### AC-5: the skill accepts the request

- broker, live: is accepted by the code-analysis skill when it reads it: passed

### AC-6: a workspace laid out again rewrites the request and changes nothing else

- broker, live: writes the request again and changes nothing else in a workspace laid out again for the same run: passed

### AC-7: the Hello action's workspace gets no request

- broker, live: lays the Hello action's workspace out with the code-analysis skill and writes no analysis request: passed

### AC-8: spans and logs carry the count of exclusions and never a path

- broker, live: carries the count of exclusions and never a path on the spans and in the logs: passed

### AC-9: the tests reach real services and use no doubles

- broker: `hello-action-real-services.test.ts`, which fails on any in-memory implementation, stand-in or model double in the live suite: passed

## Design decisions

- The request is written only for an action marked as reading one, and Hello is marked as not. Rejected: writing one for every run, or adding the code-analysis action here. Cost: no run a person can start gets a request until the code-analysis action lands.
- The request is a separate write after the layout, over any request already there, from the exclusions at that moment. Rejected: putting it in the layout command that copies the skill, which leaves what is there alone and would keep an old request. Cost: a workspace laid out again may hold a different request than the first time.
- Each rule starts at its repository's folder when there are several, and at the repository itself when there is one, with every whitespace character, `<`, `*`, `[` and backslash written so the skill reads back exactly that path. Rejected: refusing such paths, or writing them as typed. Cost: a `?` cannot be written as itself (see below).
- Exclusions are read once by project id for all the run's repositories, noting only their count. Rejected: the existing read by address name, once per repository. Cost: one more read in the project's operations.

## Deploy and rollback

None: no migration, setting or secret. Rolling back the commit removes the request; no stored data depends on it.

## Risk and impact

- No change to `@repo-sandbox/http-api`.
- The request holds the person's excluded paths and is written only inside the run's own sandbox; spans and logs carry the count alone.
- No run a person can start writes a request yet, so nothing changes for a running product until #367 lands.

## Deviations and open questions

- A `?` in an excluded path also leaves out paths that differ only in that character: the skill pins `ignore` 7.0.5, which has no way to write a literal `?` (7.0.12 does). AC-2 holds for every character but `?`; fixing it means upgrading the skill.
- The skill compares paths without telling capital from small letters, so excluding `Src` also leaves out `src` when a repository holds both. Accepted for this story; it belongs to the skill.
- The line in `prepare-runs.ts` that decides from the action whether a run gets a request is covered for Hello only, since no action that reads a request exists yet.
- In the live suite the second repository of AC-3 is a local git folder in the sandbox rather than a second cloned repository, since one testing repository exists.
- The live scenarios live in `hello-action.live.test.ts`, not a suite of their own, so `bun run azure:live-check` stays the single command for every live check.
