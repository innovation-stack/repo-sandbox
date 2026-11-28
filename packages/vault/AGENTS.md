# vault: RepoSandbox's only door to where its secrets live: a project's, such as its model credentials, and the application's own

Stack: TypeScript, Effect 4, Azure Key Vault.

- Every other layer calls `VaultsAt`, never a provider.
- Only a test imports `in-memory-vault`; it keeps secrets in memory and steers to fail.

## Verify

- `bun run verify`
