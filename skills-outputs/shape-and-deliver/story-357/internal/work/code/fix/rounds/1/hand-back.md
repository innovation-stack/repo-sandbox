# Hand-back

## Done
- The earlier failure (no `.env.local`) is gone: the file now exists and the live check's settings, address and preflight steps pass.
- `check` reported two files differing from the plan: `apps/provisioner/__tests__/organization-file-store.live.test.ts` and `infra/azure-live-check/src/main.ts`. A diff shows only line re-wrapping by the commit hook's formatter, so I appended a Deviation for each. `check` now prints `no gap`. Nothing is uncommitted and no code changed.

## Not repaired
- `bun run live-check` (in `infra/azure-live-check`) still exits 1, now with `ServiceRolePermissionMissing`, after the preflight. The installed provisioner role lacks the file store actions the story adds (`infra/azure/src/roles.ts`, checked by `apps/provisioner/src/providers/azure/service-roles-check.ts`). It needs the installer (`infra/azure`, `install-identities-and-roles`) run once against the shared subscription, which makes a resource group, a role definition and assignments. I did not run it: it changes shared cloud permissions, so I recorded a blocker Question and left the choice to the approver.
- AC-1 to AC-6 have no passing test because every one reads the real cloud and cannot run until the role is installed. AC-7's check was not run here.

## Ran
- `bun run verify` in `infra/azure` and `apps/provisioner`: both passed (cached).
- `bun run live-check`: failed as above.
