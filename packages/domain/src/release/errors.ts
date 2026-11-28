import { Schema } from "effect";

/** A release of this version is already recorded: the same commit was released earlier the same day. */
export class ReleaseAlreadyRecorded extends Schema.TaggedError<ReleaseAlreadyRecorded>()(
    "ReleaseAlreadyRecorded",
    {},
) {}
