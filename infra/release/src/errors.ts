import { Schema } from "effect";

/** Why a build stopped before publishing anything, and how many things made it stop; never a path or a finding's text. */
export class ReleaseRefused extends Schema.TaggedError<ReleaseRefused>()("ReleaseRefused", {
    reason: Schema.Literals(["uncommitted changes", "unlisted packages", "unlisted files", "blocking findings"]),
    count: Schema.Finite,
}) {}

/**
 * A step of the build could not finish: a program failed or could not start, or answered with what the step could not
 * read. It holds the step and the program's exit code, never its command or output, which may name a path.
 */
export class ReleaseStepFailed extends Schema.TaggedError<ReleaseStepFailed>()("ReleaseStepFailed", {
    step: Schema.String,
    exitCode: Schema.UndefinedOr(Schema.Finite),
}) {}
