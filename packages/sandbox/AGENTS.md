# sandbox: RepoSandbox's only door to the sandboxes of a customer's sandbox group, where a Run's code works

Stack: TypeScript, Effect 4, Azure's sandbox service (in preview).

- Every other layer calls `SandboxesAt`, never a provider; no call's end deletes a sandbox: the run's own policy or the reaper deletes it, and then its secrets.
- A sandbox's outbound traffic is open: customer code in it can be sent to any host, and a key reaches only its host's exact path, as a header the service adds.
- A sandbox is made with its image, labels, mount, egress rules, no identity and no ingress in the creating call, and works only once the answer reads them back as asked.
- The service's names are spelled only in `src/providers/`, `src/azure-sandboxes.ts` (its token scopes, URLs and credential), `src/testing/` and the tests; its tests replay `src/testing/recorded/`, copied from the service's recordings, and only a test imports `src/testing/`.
- There is no way to open a port, stop, suspend, snapshot or commit; no log, span or error holds a command, a path, an output or a header's value.

## Verify

- `bun run verify`
