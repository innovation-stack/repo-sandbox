# Give a run's analysis its request, with exclusions left out

## Type

technical, story

## State

OPEN

## Problem

- The code-analysis skill reads one request file that names the folders it analyses, where it keeps the analysis and what to leave out, and nothing makes one for a run, so an analysis would not know where the repositories are and would read what the person excluded.
- A person's excluded path may hold characters the request's patterns read as something else, and a pattern that leaves out more than the person excluded hides code from the analysis.

## Goal

- When the workspace of a code-analysis run is laid out, a request is written into it: each cloned repository as a source folder, a folder for the analysis, and a rule to leave out for each exclusion the project holds at that time, each with a reason.
- Each excluded file or folder is left out exactly, whatever characters its path holds, and only in its own repository.

## Acceptance criteria

- Given a project with exclusions, when the workspace of a code-analysis run is laid out, then the request lists each cloned repository as a source folder and each exclusion as a rule that leaves out exactly that file or folder of that repository, with a reason.
- Given an excluded path that holds a space, a glob character or a leading `!` or `#`, when the skill reads the request, then that path is left out and no other.
- Given an exclusion in one repository, when the skill reads the request, then no file of another repository is left out by it.
- Given a project with no exclusions, when the workspace is laid out, then the request leaves nothing out.
- Given the request, when the skill reads it, then it accepts it.
- Given a workspace laid out again for the same run, when it is done, then the request is written again and nothing else in the workspace changes.
- Given the Hello action, when its workspace is laid out, then no request is written.
- Given a run, when its spans and logs are inspected, then they carry the count of exclusions and never a path.
- Given this story's tests, when they run, then each reaches the real service its path talks to and none uses an in-memory implementation, a stand-in or a model double.

## Scope

- apps/broker
- packages/domain

## Out of scope

- Running the analysis (the code-analysis action story).
- Supporting material for the analysis.
- Keeping a run's exclusions fixed for a run that is resumed in a new sandbox (the resume story): the request is made from the exclusions at the time the workspace is laid out.
- Changing how a project's exclusions are made or shown.

## Terminologies

- Analysis request: the file the code-analysis skill reads, naming its source folders, the folder it keeps the analysis in and what to leave out; not a run's request key.

## Linked items

- #348, epic (parent): Start, prepare and observe a run
- #367, story (blocked by this item): Run the code-analysis skill as an action, unchanged
