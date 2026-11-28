# azure: the rules and names every Azure resource of RepoSandbox passes through, shared by the provisioner and the installer

Stack: TypeScript, Effect 4.

- Nothing here calls Azure, signs in, or needs Microsoft Graph, an app registration, a group or admin consent.
- A name comes from an organization's id and nothing a person typed.

## Verify

- `bun run verify`
