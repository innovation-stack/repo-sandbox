# code-host: RepoSandbox's only door to a code host such as GitHub, where a customer's repositories live

Stack: TypeScript, Effect 4.

- Every other layer calls `CodeHosts`, never a provider; a host's name appears only in its provider and as the kind it registers.
- A provider needs nothing from its caller's context: it reaches its host through its own client, which a test replaces with a fake; the live registry holds the providers its composition root gives it.
- Only a test imports `src/testing/`; it answers from canned data with no network.

## Verify

- `bun run verify`
