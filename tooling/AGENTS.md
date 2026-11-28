# tooling: the checks every other layer is held to: shared ESLint config, test services and the environments CLI

Stack: ESLint 10 flat config with typescript-eslint, Vitest, Bun.

- A lint rule exists to prevent a defect or an architecture break that matters and that no type, off-the-shelf rule or one CI line holds; its message says what is wrong, the fix and the doc that explains it.
- Another environment is one more entry in `environments/src/environments.ts`, run with `bun run env start <name>`.
- A black-box suite starts its system only through `with-postgres` and `with-stack` in `test-services`; read `environments/docs/environments.md`.

## Verify

- `bun run verify:tooling`
