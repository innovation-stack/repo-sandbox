# infra-azure: the privileged installer that sets up a subscription's providers, identities, custom roles and application vault

Stack: TypeScript, Effect 4, Azure's management libraries.

- Only the installer creates a role definition; it holds more privilege than any service.
- It never calls Microsoft Graph and never asks anyone: its identity comes from the environment, or from `az login` on a developer's machine.
- Each role's permissions live only in `src/roles.ts`, and its id only in `azure`.

## Verify

- `bun run verify`
