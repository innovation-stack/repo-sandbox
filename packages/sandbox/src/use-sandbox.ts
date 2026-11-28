import { labelsOf, type LabelIds } from "@repo-sandbox/domain/sandbox/operations";
import { Effect } from "effect";
import type { RunSecret, SandboxHandle, SandboxProvider, SandboxRequest } from "./sandbox";

/** What happens once a sandbox exists; the caller records it, with ids only. */
export type SandboxAudit = {
    readonly created: Effect.Effect<void>;
};

const unaudited: SandboxAudit = { created: Effect.void };

/**
 * Deletes secrets from the group. A secret already gone counts as deleted; one the service would not delete is counted
 * and the count logged, since the group keeps it until a person removes it. It never fails.
 * @param provider the door to the organization's sandbox group
 * @param secrets the Run's secrets
 */
const forgetSecrets = (provider: SandboxProvider, secrets: readonly RunSecret[]) =>
    Effect.forEach(secrets, (secret) =>
        provider.deleteSecret(secret.name).pipe(
            Effect.as(0),
            Effect.catch(() => Effect.succeed(1)),
        ),
    ).pipe(
        Effect.map((failed) => failed.reduce((sum, each) => sum + each, 0)),
        Effect.flatMap((left) =>
            left === 0
                ? Effect.void
                : Effect.logError("A Run's secrets are still in the sandbox group and must be removed.").pipe(
                      Effect.annotateLogs({ "sandbox.secrets.left": left }),
                  ),
        ),
    );

/**
 * Makes a sandbox and does the work in it, or does the work in the sandbox the Run already has: a sandbox of the group
 * that carries the Run's run label is the one an earlier call made, so none is made beside it, and its secrets are put
 * again, replacing the ones kept, so a credential that has since run out is fresh; nothing is deleted when that fails, since
 * the sandbox's rule names them. The audit is asked for a found sandbox too, before the work, so a sandbox made by a broker
 * that stopped before it was recorded is recorded at the next call; a sandbox found after a restart is recorded a second time. The Run's secrets are put in the group before the sandbox, whose egress
 * rules name them; if they cannot all be put, or the sandbox cannot be made, the secrets are deleted and nothing runs.
 * Once made, the sandbox and its secrets stay however the work ends, by its result, its failure, a defect or an
 * interruption: the service refuses to delete a secret a sandbox's rule names, and a Run's sandbox is deleted only by
 * the run's own policy or the reaper, which delete the sandbox and then its secrets. The sandbox carries its labels by
 * the one rule of `labelsOf`: the asked sandbox's organization and the ids given, so a Run's sandbox is found by its
 * run label alone; the service keeps no label on a secret, whose name holds the Run's id instead.
 * @param provider the door to the organization's sandbox group
 * @param asked the sandbox to make
 * @param ids what else the sandbox points at: the project and the Run, and any id the rule knows; a Run's id is what finds
 * its sandbox again
 * @param work what to do in it
 * @param audit what to record once it exists
 * @param secrets the Run's secrets, kept in the group for this sandbox alone
 * @returns the work's result, with the sandbox still there
 */
export const useSandbox = <A, E, R>(
    provider: SandboxProvider,
    asked: SandboxRequest,
    ids: Omit<LabelIds, "organization">,
    work: (sandbox: SandboxHandle) => Effect.Effect<A, E, R>,
    audit: SandboxAudit = unaudited,
    secrets: readonly RunSecret[] = [],
) => {
    const labels = labelsOf({ ...ids, organization: asked.sandbox.organizationId });
    const putSecrets = Effect.forEach(secrets, (secret) => provider.putSecret(secret), { discard: true });
    const makeOne = putSecrets.pipe(
        Effect.andThen(provider.create(asked, labels)),
        Effect.onError(() => forgetSecrets(provider, secrets)),
        Effect.tap(() => audit.created),
    );
    // Found by the run label alone, so one the service made whose answer never came is found too; the first by id when
    // an earlier fault left two.
    const findOrMake = Effect.gen(function* () {
        const [found] =
            ids.run === undefined ? [] : (yield* provider.listLabelled("run", ids.run)).sandboxes.toSorted();
        return found === undefined
            ? yield* makeOne
            : yield* putSecrets.pipe(
                  Effect.as({ id: found }),
                  Effect.tap(() => audit.created),
              );
    });
    return findOrMake.pipe(
        Effect.flatMap((sandbox) =>
            work(sandbox).pipe(
                Effect.annotateLogs({ "sandbox.id": sandbox.id }),
                Effect.annotateSpans({ "sandbox.id": sandbox.id }),
            ),
        ),
    );
};
