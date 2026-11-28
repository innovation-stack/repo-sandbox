# provisioner: prepares an organization's cloud resources, one organization at a time

Stack: TypeScript, Effect 4.

- Every call to Azure goes through `src/providers/azure/door.ts`, which applies the guard rails of `azure` first.
- With the Azure provider it checks at start and before each preparation and each request to remove that the installer's roles exist, and never installs one.
- A provider implements `OrganizationProvisioner` of the domain: `PROVISIONER_PROVIDER` names the Azure one or the in-memory one, in every environment.

## Verify

- `bun run verify`
