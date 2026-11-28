# azure-live-check: proves the product against real Azure with one command, `bun run azure:live-check`

Stack: TypeScript, Effect 4, Bun, the Azure CLI.

- It makes its organization with the provisioner's own passes and removes it with them: no copy of how an organization is made exists here.
- It changes only what it made, tagged as its run's; it never runs the installer or touches the application vault.
- The live suites stay in their layers and are run by command, each against its own throwaway database.
- Read `src/main.ts` for the order of the steps and why each one is there.

## Verify

- `bun run verify`
