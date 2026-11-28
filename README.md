# RepoSandbox

RepoSandbox runs code on a customer's repositories inside isolated sandboxes. An organization connects its code host through a GitHub App and gets its own cloud resources; each run starts in a sandbox that sees only the repositories its project chose. Analysing a codebase is the first action it runs.

## Start it

You need [Bun](https://bun.com) (the version `package.json` names), and Docker (Docker Desktop or Rancher Desktop).

```bash
bun install
```

Turborepo collects anonymous usage telemetry unless a machine opts out, once (CI already does):

```bash
bunx --no-install turbo telemetry disable
```

```bash
bun run dev
```

`bun run dev` checks the setup, creates `.env.local` from `.env.example` if it is missing, installs the Azure identities and roles of the product's services when `AZURE_SUBSCRIPTION_ID` is set, starts Postgres and the Aspire dashboard, migrates the database, then runs api and web. Each step prints one line; a step that fails prints its fix. Ctrl-C stops the apps.

## Scripts

| Script | Does |
| --- | --- |
| `bun run dev` | everything above |
| `bun run azure:install-identities-and-roles` | the privileged installer: the Azure providers, identities and custom roles of a subscription, once |
| `bun run dev:doctor` | only the checks, each with its fix |
| `bun run dev:stop` | stops compose; the data is kept |
| `bun run env <start\|doctor\|stop> [name]` | the same for any environment; `dev` when the name is left out |
| `bun run test:http-server`, `test:web` | one test layer, starting what it needs |
| `bun run verify`, `verify:all` | the repository's checks, and every layer's lint, types and tests |

The HTTP server serves its OpenAPI document at `/api/openapi.json` and a reference page at `/api/docs`.

## For agents

`AGENTS.md` is the index of every layer, and each layer's `AGENTS.md` governs the code in it.
