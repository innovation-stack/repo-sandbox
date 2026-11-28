# http-api: the Effect HttpApi that http-server implements and every client calls

Stack: TypeScript, Effect 4 HttpApi and Schema; its docs match the installed version: `node_modules/effect/ai-docs/src/51_http-server/`.

- Every endpoint declares its success schema and every error it returns with its status.
- A breaking change ships in the same pull request as web's and the server's black-box tests' changes for it.
- Read `docs/endpoints.md`.

## Verify

- `bun run verify`
