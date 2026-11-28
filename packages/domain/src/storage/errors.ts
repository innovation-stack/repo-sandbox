import { Schema } from "effect";

/** Why storage did not answer: `unreachable` and `busy` pass by themselves, `unauthorized` needs a person. */
export const StorageUnavailableReason = Schema.Literals(["unreachable", "busy", "unauthorized"]);

/**
 * The store could not be reached or refused the call. On a write the outcome is unknown, because it may have been
 * saved before the failure; a later "already used" for the same value may be the caller's own. It holds no customer
 * data.
 */
export class StorageUnavailable extends Schema.TaggedError<StorageUnavailable>()("StorageUnavailable", {
    reason: StorageUnavailableReason,
    fix: Schema.String,
}) {}
