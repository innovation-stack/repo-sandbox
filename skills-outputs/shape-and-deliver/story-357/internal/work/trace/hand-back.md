# Trace of story 357 (give each organization a file store)

## What I did
- Traced AC-1 to AC-7 through today's code, from the provisioner's pass (`apps/provisioner/src/provisioning.ts` 49-66, 307-347) to the kept resource row (`packages/db/src/organization/schema/cloud-resources.ts`). Changed nothing in the codebase. `check` prints `no gap`.
- The orientation records are empty, so no step cites one and there is no fact at risk to settle.
- No path was found for the capability under another name: the codebase holds no storage account, container, volume or storage role code (searched storage, volume, blob, Microsoft.Storage). Only the subnet's `Microsoft.Storage` service endpoint (`packages/azure/src/organization-network.ts` 23, 56), the sandbox layer's mount (`packages/sandbox/src/sandbox.ts` 19-20, 120-136) and a `volume` label rule (`packages/azure/src/tag-rules.ts` 41-52) exist.
- Journeys: the story and its epic name none, and no screen is touched, so `journey-footprint` had nothing to run. `journey-routes` refused to run because the skill folder has no AGENTS.md; I did not work around that.

## What the code shows that shapes the plan
- A new kind joins `CloudResource.fields.kind` (`packages/domain/src/organization/model.ts` 184-205); the db check constraint and the pass loop (`provisioning.ts` 54) follow from it, but the migration must be generated and `listAwaitingRelease` (`packages/db/src/organization/repository.ts` 295-324) needs a clause so ready organizations lacking a file store are found.
- The file store must come after the sandbox group in the kind order: it needs the group and its identity.
- Guard rails today refuse any identity on a sandbox group (`guard-rails.ts` 130-147) and the group is made with none (`sandbox-service.ts` 59-65). Giving the group's identity a data role also needs the grant guard (`guard-rails.ts` 183-227) and the provisioner's grant condition (`infra/azure/src/roles.ts` 150-157, which allows only the keys and sandboxes roles) widened, plus the role's new actions added and checked at start (`service-roles-check.ts` 34-55).
- The volume of the group has no call anywhere in this layer; whether it is a management or data-plane resource is unproven here (doubt for the plan to settle against the live service).
- The 90 second cap exists only in the sandbox layer (`sandbox.ts` 19-20). The provisioner does not depend on it, so the provisioner needs its own copy in `azure`, or the story must say otherwise. I recorded the new constant, not an import.
- Removal today drops the group's connection before the resource group (`azure-provider.ts` 344-388); a volume in use may need the same, unproven.
- Every wrong mount setting hangs, so the proof of refusal at the network and by role (AC-3) must observe a direct call from inside the sandbox, not the mount; the mount alone only shows a timeout.

## Questions raised
- Q1 (blocker): where the test mount sits in preparation, since an organization is marked ready before it is given a release and a sandbox needs a release's disk image (`provisioning.ts` 68-104 vs 135-154). Recommended: last step of preparing, on the latest release, and the organization stays preparing until a release exists.
- Q2: allowing one identity on the sandbox group against today's guard rail.
- Q3: where the cross-organization refusal proof lives, as `packages/sandbox` is outside the story's scope and the provisioner may not depend on it.

## Doubts
- AC-7: the other provisioner tests (`apps/provisioner/__tests__/preparing-and-removing-an-organization.test.ts`, `giving-an-organization-the-latest-release.test.ts` and others) prepare with the in-memory provider, which also runs in production by setting (`apps/provisioner/src/main.ts` 30-35). They are not this story's tests and I left them as they are; the new kind passes through the provider's generic step (`in-memory-provider.ts` 91-111), but any count of kinds in those tests will change.
- AC-6's "its connection" I read as the sandbox group's connection to the subnet; the live check's cleanup today checks only the resource group (`main.ts` 88-112).
- `infra/azure-live-check` is a layer whose AGENTS.md says it holds no copy of how an organization is made: the file store suite must stay in `apps/provisioner/__tests__` and be listed in `suites.ts`, as the network suite is.

## Rules of an AGENTS.md that cannot apply
- `packages/azure/AGENTS.md` says nothing there calls Azure: the new file there holds only rules, names and request bodies; every call stays in the provisioner's door.
- `apps/provisioner/AGENTS.md` rule "a provider implements the in-memory one too": the in-memory provider needs no new code, so none is planned; a test double for the file store is not made (AC-7).
- No `customInstructions` were given.

## Left out
- No orientation, no journeys, nothing outside the scope list was traced; the story's out-of-scope items (what a run writes, folder mounts, deleting files on removal) have no path.
