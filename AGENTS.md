# RepoSandbox: the workspace, and the index of every layer

RepoSandbox runs code on a customer's repositories inside isolated per-organization sandboxes; agents work inside them. Each layer's AGENTS.md governs every line in it; this file also governs the workspace layer.

## Layers

| Layer | Path | Kind | Depends on |
| --- | --- | --- | --- |
| workspace | . | code | - |
| http-api | packages/http-api | code | domain |
| db | packages/db | code | domain |
| azure | packages/azure | code | - |
| infra-azure | infra/azure | code | azure |
| domain | packages/domain | code | - |
| code-host | packages/code-host | code | - |
| vault | packages/vault | code | retry |
| retry | packages/retry | code | - |
| sandbox | packages/sandbox | code | domain, azure, retry, agents (by command in tests only) |
| ui | packages/ui | code | - |
| provisioner | apps/provisioner | code | azure, domain, db (main.ts only), retry |
| http-server | apps/http-server | code | http-api, domain, db (main.ts only), retry |
| broker | apps/broker | code | http-api, domain, db (main.ts and tests only), vault, sandbox, code-host |
| web | apps/web | code | http-api, ui, domain, http-server (acceptance only: started and never imported) |
| agents | apps/agents | code | domain, retry |
| release | infra/release | code | azure, domain, db (main.ts only), agents (by path with retry and every layer's package.json for the lockfile check), (.agents/skills/hello-world by path) |
| tooling | tooling | code | infra-azure (by command only) |
| azure-live-check | infra/azure-live-check | code | provisioner, domain, db, vault, retry, release (by command only), broker, sandbox (by command only) |

## Work tracking

- Tags `epic`, `story`, `functional`, `technical`, `bug`, `prototypes` and `prototypes-ready` are GitHub labels of the same name; a story is a sub-issue of its epic.
- Items are read, created, retagged and commented with `gh issue`, bodies from files (`--body-file`); an item's parent is `gh api repos/{owner}/{repo}/issues/<n>/parent`, and a sub-issue or a blocker is linked with `gh api` (`sub_issues`, `dependencies/blocked_by`).
- A pull request is opened with `gh pr create --body-file <f>` (`--attach` a video), its body ending `Closes #<n>`.

## Journey graph

- `bun run journey`

## Rules

- A test of one file sits beside it; a layer's black-box tests are its `__tests__` folder, run by that layer's Verify; there is no tests folder.
- A layer reaches another only if its `Depends on` lists it (a bracketed note narrows how), by import, stylesheet, path or command alike; versions are exact and from the root catalog.
- The workspace owns `README.md`, `templates/`, root config, `docs/` and `.github/`. Plans are git-ignored drafts: what one decides lands in the docs and code comments.
- A business word is resolved by the story's `Terminologies` before its symbol exists, then by the `@definition` on it; a screen's journey by its `@user-journey <id> <Name>`, described once in a route's JSDoc (purpose, numbered `Steps:`, the domain `Terms:` it uses, each a `@definition`) and written `@user-journey <id>` alone on the code that implements it, while `apps/web/__tests__/journeys/<id>.spec.ts` holds its scenarios and edge cases, each test tagged with the steps it proves (`@step-<n>`); with none, or several that disagree, ask and never infer.
- A span or a log carries ids and counts, never a command, path, output, secret or token: any may hold customer data.
- Docs: `node_modules/turbo/docs/`; Bun <https://bun.com/llms.txt>.
- An AGENTS.md or a doc holds only what the code, the tools and the libraries' own docs do not show, said once; a layer's AGENTS.md has at most 10 non-blank lines, headings included, one idea a line. `tooling/eslint-config/src/agents-md.test.ts` holds it.

## Verify

- `bun ci`
- `bun run verify`
