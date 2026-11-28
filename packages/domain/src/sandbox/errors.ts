import { Schema } from "effect";

/** A key names a host that already has a rule (GitHub or another key's host); a host has one rule. */
export class RunHostRepeated extends Schema.TaggedError<RunHostRepeated>()("RunHostRepeated", {
    host: Schema.String,
}) {}

/** A Run's id is not letters, digits and dashes, at most 36, so no secret name could be made from it. */
export class RunIdInvalid extends Schema.TaggedError<RunIdInvalid>()("RunIdInvalid", {}) {}

/** What went wrong laying a workspace out, by a closed word; never a path, a command or what it printed. */
export const WorkspaceFault = Schema.Literals([
    "id invalid",
    "folder not made",
    "skill missing",
    "skill not copied",
    "skill differs",
    "command failed",
    "still running",
]);

/**
 * A Run's workspace could not be laid out in its sandbox, and the Run fails with its reason `workspace failed`. The
 * fault names the step that failed, and nothing the sandbox printed, since that may hold a path.
 */
export class WorkspaceNotLaidOut extends Schema.TaggedError<WorkspaceNotLaidOut>()("WorkspaceNotLaidOut", {
    fault: WorkspaceFault,
}) {
    /** The Run's own failure reason this ends it with. */
    get reason() {
        return "workspace failed" as const;
    }
}

/** What went wrong cloning a Run's repositories, by a closed word; never a name, an address or what git printed. */
export const CloneFault = Schema.Literals([
    "folder name invalid",
    "folder names clash",
    "credential refused",
    "git failed",
    "still running",
]);

/**
 * A Run's repository could not be cloned into its workspace, and the Run fails with its reason `clone failed`. The
 * fault names what failed, and git's exit code when it ended; nothing git printed, since that may hold the repository's
 * name.
 */
export class RepositoryNotCloned extends Schema.TaggedError<RepositoryNotCloned>()("RepositoryNotCloned", {
    fault: CloneFault,
    exitCode: Schema.optional(Schema.Int),
}) {
    /** The Run's own failure reason this ends it with. */
    get reason() {
        return "clone failed" as const;
    }
}
