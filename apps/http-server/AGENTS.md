# http-server: the Effect v4 server that implements @repo-sandbox/http-api

Stack: TypeScript, Effect 4 (HttpApi); its docs match the installed version: `node_modules/effect/AGENTS.md` and `ai-docs/`.

- A feature is `src/features/<capability>/handlers.ts`, which only translates between the contract and the capability's operations in `@repo-sandbox/domain`; nothing untyped reaches a response.

## Verify

- `bun run verify`
