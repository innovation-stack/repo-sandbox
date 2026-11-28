import type { FailureReason } from "@repo-sandbox/domain/organization/model";
import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import {
    listUnfinishedRemovals,
    removeKeyOfDeletedProject,
    settleDeletion,
    type Removal,
} from "@repo-sandbox/domain/project/operations";
import { retry } from "@repo-sandbox/retry/retry-policy";
import { Effect, Option } from "effect";

// Spans and logs here carry the project's id and the attempt, never what the secret store answered: its failure is
// reduced to a closed reason before anything is written, and the retry gives up without logging what it gave up on.

/** Why a removal of the key failed, or nothing when it did not. */
type Failure = typeof FailureReason.Type | undefined;

/**
 * Removes the key of a project that is deleting, then the project. A busy secret store is tried again with the shared
 * background waits, about ten minutes in all; a refusal only a person can fix is not tried again. It ends with the
 * project gone or marked deletion failed with the closed reason, each saving its one entry; writing that end is tried
 * again while the store cannot be reached, and a project still not settled stays deleting for the next start to carry
 * on.
 * @param removal the project and the attempt it is deleting at
 */
const carryOn = (removal: Removal) =>
    retry(removeKeyOfDeletedProject(removal.id), {
        preset: "background",
        worthRetrying: (failure) => failure._tag === "CodeHostBusy",
    }).pipe(
        Effect.as<Failure>(undefined),
        Effect.catchTags({
            SecretStoreRefused: (refused) => Effect.succeed<Failure>(refused.reason),
            // Every wait spent, so the secret store could not be reached for the whole time.
            RetryGaveUp: () => Effect.succeed<Failure>("unreachable"),
            CodeHostBusy: () => Effect.succeed<Failure>("unreachable"),
        }),
        Effect.flatMap((failure) =>
            retry(settleDeletion(removal, failure), {
                preset: "background",
                worthRetrying: () => true,
            }),
        ),
        Effect.catchTags({
            StorageUnavailable: () => Effect.logWarning("Deletion not settled: it is carried on at the next start"),
            RetryGaveUp: () => Effect.logWarning("Deletion not settled: it is carried on at the next start"),
        }),
        Effect.annotateLogs({ "project.id": removal.id, "deletion.attempt": removal.attempt }),
        Effect.withSpan("deletion.carryOn", {
            attributes: { "project.id": removal.id, "deletion.attempt": removal.attempt },
        }),
    );

/**
 * Carries out the removal a started deletion answered, after the call that started it has answered: the call never
 * waits for the secret store. None is nothing to carry out, because another call has the removal.
 * @param removal the removal a start of deletion answered
 */
export const carryOnInBackground = (removal: Option.Option<Removal>) =>
    Option.isNone(removal) ? Effect.void : carryOn(removal.value).pipe(Effect.forkDetach, Effect.asVoid);

/**
 * Carries on every deletion that was under way when the server last stopped, each as the organization it belongs to, so
 * a project does not stay deleting for ever because the server restarted. Removals run together; a project another call
 * already settled is left alone. One server runs at a time, as one provisioner does.
 */
export const resumeDeletions = Effect.gen(function* () {
    const unfinished = yield* listUnfinishedRemovals;
    yield* Effect.annotateCurrentSpan("deletion.count", unfinished.length);
    yield* Effect.forEach(
        unfinished,
        ({ organizationId, id, attempt }) =>
            carryOn({ id, attempt }).pipe(Effect.provideService(OrganizationRepository, { id: organizationId })),
        { concurrency: 8, discard: true },
    );
}).pipe(
    Effect.catchTag("StorageUnavailable", () =>
        Effect.logWarning("Deletions not listed: carried on at the next start"),
    ),
    Effect.withSpan("deletion.resume"),
);
