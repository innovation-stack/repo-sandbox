# Start, prepare and observe a run

## Outcome

- A request to run an action on a project becomes one run that is recorded, prepared until its sandbox is ready with the repository cloned and its keys in place, started, and watched until it ends.
- It benefits the people who start analyses and the operators who must trust that a run is never duplicated, lost or left running.

## Scope

- The record of a run and its state changes.
- Keys for the code host and the model reaching the sandbox without being exposed.
- Laying out the run's workspace in the sandbox, one parent folder named from ids holding the release's skills, and cloning the customer's repositories into it.
- The actions a run can perform.
- The loop that prepares runs until they are ready.
- Starting the run's program and observing it until it ends.

Out of scope:

- What the run's program does (the agent epic).
- Resuming after a lost sandbox, stopping, cost control, retention and the screens (later epics).

## Where it meets what exists

- Reused: the release's skills inside the disk image, the broker as the only reader of keys, the code-host layer that mints the repository token, the vault layer, the sandbox layer, the audit log, and the broker's scoped sandbox and clone steps (a sandbox per run with its labels, a secret and a header rule per key, a read-only clone credential, audit records of its making and release).
- Changed: the broker records and drives runs through ports of the domain layer, wired where the application starts; its sandbox and clone steps stop deleting the sandbox when a call ends and become steps of the loop, and its one fixed clone folder becomes a workspace that holds several repositories and the skills.
- Contradicts today: the broker's sandbox handlers hold no run record, so a request twice or a restart in the middle has no defined result, and a sandbox made in one call is deleted when that call ends.

## Comes after

- The sandbox epic: the sandbox layer, the prepared region, the release, the organization's registry with its disk image, and its file store.

## What we found

- A run model works: the same request key makes one run, and a sandbox is found again by its run label; one polling thread serves about 5 to 15 runs.
- The states are requested, provisioning, ready, running, stage done, completed, failed, lost and stopped; a restart of the sequence counter at 1 is expected after a restart of the program.
- A run ends in one of these named reasons: store unreachable, organization preparation failed, image missing, registry authentication, workspace failed, clone failed, readback mismatch, stage failed, restart cap, sandbox create failed; sandbox lost, program died and stopped are recoverable.
- Caps that held: 3 attempts per stage, 6 restarts per run, 4 poll errors in a row.
- A command call ends at 600 s while the command keeps running, so a program is started detached with its output redirected and watched by short status commands; liveness is a counter that rises, not a timestamp.
- Idle suspend is reset only by API calls that act (a command, a file write), not by reading, processor use or network; a stop in memory mode keeps processes and a stop to disk kills them.
- A key is a group secret with a per-sandbox egress rule naming the exact host, path and method, which sets one header from the secret; the key cannot be read inside the sandbox; changing the secret reaches a running sandbox; a secret id is at most 64 characters and its payload at most 25,600 bytes.
- A secret still referenced by a sandbox cannot be deleted, so a sandbox is removed before its secrets; a streamed answer that is silent for over 300 s is cut.
- Completion is the program's own stage count, not an exit code, and a run is ready only after reading back its disk image and after the workspace and every clone's commit passed their own read-back.

## Design

- A run is one record per request key; a loop in the broker, one copy for the MVP, claims it and runs the steps that make it ready, each safe to repeat; the sandbox is found by its run label and created once.
- Steps that touch the cloud are wrapped so a failure ends as one of the named reasons and a retry follows one policy.
- A fake sandbox covers the loop's logic in tests; one real-cloud smoke test sits outside the continuous checks.

## Data modelling

- One row per run: request key, project, action, pinned release and disk image id, sandbox id, labels, liveness counter, failure reason, and later the stage counters, verified checkpoint pointer, attempt and restart counts and stop flag.
- One event row per state change; ids and counts only; never a command, path, output, secret or token.

## Scale

- One polling thread serves about 5 to 15 runs, so the loop runs steps on a worker pool; the lease keeps replicas from preparing the same run.
- Model throughput bounds parallel agents, not the sandbox: one agent used about 5,000 tokens a second at its peak.

## Security

- The code-host key and model keys never enter a sandbox; the sandbox holds no key and the egress rule adds the real value.
- Starting or stopping a run is authorized for the person and the project.
- Logs and spans carry ids and counts only.

## Isolation

- A run's secrets and sandbox are named by its run label and removed with it; no run reads another's.
- The organization's container role, not the run, keeps organizations apart.

## Performance

- A warm run is ready in about 7 s after the organization is ready; a mount create is cut at 90 s; the poll interval is about 30 s.

## Durability

- Killing the broker in the middle of preparing and restarting it finishes the run without a second sandbox.
- A run's state survives the broker; a stage done is recorded only after its checkpoint is read back.

## Terminologies

| Term | Change | Today | Proposed |
| --- | --- | --- | --- |
| Run | New | none | One request to perform an action on a project, with its own sandbox, state and result; not the project and not a stage inside it. |
| Action | New | none | A named thing a run can perform, mapped to the command its sandbox runs; not a person's choice of screen. |
