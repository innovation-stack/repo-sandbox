# Hand-back

## Done (commits since 73b75a34: ebe33ea7, 93f89413, 56cbd4af, 1fbcf934)
- Volume never read as ready: the sandbox service states `provisioningState` at the top level of the volume, not under `properties`. `volumeIsReady` (`packages/azure/src/organization-file-store.ts`) reads it there; one small test beside it pins this.
- Removal never finished: `removeFileStoreAccount` (`apps/provisioner/src/providers/azure/door.ts`) ran the creation's lock-down rule on a request that carries no properties, so the guard rails refused every removal as an account not locked down, before any call to Azure. It now checks the labels only. Azure's activity log confirmed no delete of the account was ever sent. The stuck organization was then removed by the next live check's leftovers step ("nothing the run made remains").
- Why `misconfigured`, not `timeout`: the first preparation did end as a timeout (the state was never seen). Every later pass then PUT the volume it already held, which the service refuses with a 4xx, and the 4xx is read as `misconfigured`. `createFileStoreVolume` now reads the volume first and leaves one that is there. This also made "prepared again changes nothing" pass.
- Live suite (`apps/provisioner/__tests__/organization-file-store.live.test.ts`), wrong against its criteria: the first organization's subnet is taken from its names (the suite's own database never holds it), only role assignments made at the container itself count (Azure also lists inherited ones), and the sandbox read uses `bun` (the run image has no curl).

## Not done
- Last live check (`bun run live-check`, run in the background, ended by itself; its cleanup left nothing): everything passes except two scenarios of the file store suite.
  1. "refuses a sandbox of one organization the other's storage...": the sandbox cannot reach the identity endpoint at 169.254.169.254 (ECONNREFUSED), so no token is obtained and no read is made. The sandbox service's own identity endpoint is not known to me; it is not in the repository. Needs it, or a sandbox shell that shows its environment, to finish. Test left asking for it and failing with the sandbox's own answer in the message.
  2. "...whose file store never mounts ends failed with timeout": cannot pass as designed. Probed live: the volume reads `Succeeded` at once when its container does not exist, its account does not exist, or the identity holds no role. The readiness read proves only that the volume exists. A blocker Question is recorded with my recommendation (keep the check, prove the mount by the live sandbox read, drop the scenario from the criteria). Nothing was changed for it.
- AC-1 to AC-6 stay without a passing test until the two above are settled.

## Ran
- `bun run verify` in `packages/azure` and `apps/provisioner`: passed.
- `bun run live-check` four times in the background from `infra/azure-live-check`: first removed the leftovers; the last shows the two failures above. The network suite failed twice once on a dropped connection (ECONNRESET) and a 120 s timeout, passed on every other run.
- Shared Azure: nothing deleted by hand. A probe of mine ran the file store suite alone once (a throwaway organization it removes itself) and left no resource.
