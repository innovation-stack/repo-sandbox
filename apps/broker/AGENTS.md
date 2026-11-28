# broker: the Effect v4 service that is the only reader of project secrets and the only caller of a code host

Stack: TypeScript, Effect 4 (HttpApi); its docs match the installed version: `node_modules/effect/AGENTS.md` and `ai-docs/`.

- It serves `BrokerApi` of `@repo-sandbox/http-api`; `handlers.ts` only translates between the contract and `operations.ts`, where the secret store, the code host and the project are reached.
- A call finds the organization's secret store from what was prepared for it; none prepared is the answer "not ready yet", never a failure.
- A span or log holds ids and counts: no key, repository name or search text.
- Only a test imports the in-memory vault and the test code hosts, so `__tests__` composes `BrokerRoutes` in process.

## Verify

- `bun run verify`
