import { Schema, type Effect, type Redacted } from "effect";
import type { Sandbox } from "@repo-sandbox/domain/sandbox/model";
import type { IdLabel, Labels } from "@repo-sandbox/domain/sandbox/operations";

// The sandbox service's own limits, held here as this layer's, so no caller relies on more than the service gives.

/** The longest one command call lasts: the service ends the call at 600 seconds while the command goes on. */
export const commandCallSeconds = 600;

/** The most bytes a command may print on its standard output: the service kills the command past 1 MiB. */
export const maxCommandOutputBytes = 1024 * 1024;

/** The most bytes one file written into a sandbox may hold: 1 GB, which the service refuses past. */
export const maxFileWriteBytes = 1024 * 1024 * 1024;

/** The most bytes one file read out of a sandbox may hold. */
export const maxFileBytes = 64 * 1024 * 1024;

/** The longest a create that mounts a volume may take: a wrong network, firewall or role hangs it instead of failing. */
export const mountWithinSeconds = 90;

/** Why the sandbox service refused or could not be reached; each reason has its own fix. */
export const UnavailableReason = Schema.Literals([
    "unauthorized",
    "forbidden",
    "misconfigured",
    "throttled",
    "unreachable",
]);
export type UnavailableReason = typeof UnavailableReason.Type;

/**
 * The sandbox service refused the request or could not be reached, and not because the sandbox has stopped.
 * `unauthorized`, `forbidden` and `misconfigured` need a person; `throttled` and `unreachable` were already retried
 * by the provider when the call could be repeated. It holds the provider, the reason, the status, the fix and, when the
 * provider has one, a sentence of what it was set up with; never a command, a path or an output.
 */
export class SandboxUnavailable extends Schema.TaggedError<SandboxUnavailable>()("SandboxUnavailable", {
    provider: Schema.String,
    reason: UnavailableReason,
    status: Schema.optional(Schema.Int),
    fix: Schema.String,
    detail: Schema.optional(Schema.String),
}) {
    /**
     * One line: which provider, what it answered, what the provider says it was set up with, and what to do.
     * @returns the line a log or a person reads
     */
    override get message() {
        const answer = this.status === undefined ? this.reason : `${String(this.status)} ${this.reason}`;
        const detail = this.detail === undefined ? "" : ` ${this.detail}`;
        return `The ${this.provider} refused or did not answer (${answer}).${detail} Fix: ${this.fix}`;
    }
}

/**
 * The provider refused the request before anything was asked of its service, because it breaks a rule of the provider's
 * own, such as a missing label. `detail` holds a label's name, never a value a person typed.
 */
export class SandboxRefused extends Schema.TaggedError<SandboxRefused>()("SandboxRefused", {
    rule: Schema.String,
    detail: Schema.String,
}) {}

/** The sandbox is no longer running: it was stopped or deleted. It is not an outage, and asking again does not help. */
export class SandboxStopped extends Schema.TaggedError<SandboxStopped>()("SandboxStopped", {
    sandbox: Schema.String,
}) {
    /**
     * One line naming the sandbox's id.
     * @returns the line a log or a person reads
     */
    override get message() {
        return `Sandbox ${this.sandbox} is no longer running.`;
    }
}

/**
 * The sandbox was made but its egress policy, image, labels, mount or ports, read back from the service, are not what
 * was asked. The sandbox was deleted before this failed, and nothing ran in it. It holds the sandbox's id and a count,
 * never a host.
 */
export class PolicyNotApplied extends Schema.TaggedError<PolicyNotApplied>()("PolicyNotApplied", {
    sandbox: Schema.String,
    differences: Schema.Int,
}) {
    /**
     * One line: which sandbox and how many settings differ.
     * @returns the line a log or a person reads
     */
    override get message() {
        return `Sandbox ${this.sandbox} was refused: ${String(this.differences)} settings differ from what was asked, and it was deleted.`;
    }
}

/** A command printed, or a file held, more than the limit; what came back was cut off, so nothing of it is relied on. */
export class ResponseTooLarge extends Schema.TaggedError<ResponseTooLarge>()("ResponseTooLarge", {
    limitBytes: Schema.Int,
}) {
    /**
     * One line naming the limit.
     * @returns the line a log or a person reads
     */
    override get message() {
        return `The answer is longer than ${String(this.limitBytes)} bytes: it was cut off, and it is not relied on.`;
    }
}

/** A file to write is larger than the service takes; it was refused before anything was sent. */
export class FileTooLarge extends Schema.TaggedError<FileTooLarge>()("FileTooLarge", {
    limitBytes: Schema.Int,
}) {
    /**
     * One line naming the limit.
     * @returns the line a log or a person reads
     */
    override get message() {
        return `The file is larger than ${String(this.limitBytes)} bytes and was not sent.`;
    }
}

/**
 * A create that mounts a volume was not answered within the limit: the volume's network, firewall or role is wrong, as
 * the service hangs on each instead of saying so. It names the limit, never the volume or the store.
 */
export class MountTimedOut extends Schema.TaggedError<MountTimedOut>()("MountTimedOut", {
    limitSeconds: Schema.Int,
}) {
    /**
     * One line naming the limit and what to check.
     * @returns the line a log or a person reads
     */
    override get message() {
        return `The sandbox's volume was not mounted within ${String(this.limitSeconds)} seconds: check the group's network connection, the store's network rule and the group identity's role on the store.`;
    }
}

/** The file asked for is not in the sandbox. It names no path. */
export class FileNotFound extends Schema.TaggedError<FileNotFound>()("FileNotFound", {}) {}

/** A sandbox that was made, its settings read back and found equal to what was asked: the only thing a command can be run in. */
export type SandboxHandle = { readonly id: string };

/**
 * What a command call came to. A finished command left its exit code and what it printed, at most 1 MiB; one still
 * running when the service ended the call after 600 seconds goes on in the sandbox, left nothing yet, and has not failed.
 */
export type CommandResult =
    | { readonly state: "finished"; readonly exitCode: number; readonly stdout: string; readonly stderr: string }
    | { readonly state: "still running" };

/** One name in a folder of a sandbox. */
export type FolderEntry = { readonly name: string; readonly kind: "file" | "folder" };

/**
 * A secret of a Run in its customer's sandbox group: a name an egress rule can carry a header from, and the value the
 * rule adds to a request. The service sends the value to the allowed host on the sandbox's behalf; a sandbox never reads it.
 */
export type RunSecret = { readonly name: string; readonly value: Redacted.Redacted };

/** A volume of the group mounted into the sandbox at a folder. */
export type VolumeMount = { readonly volume: string; readonly folder: string };

/**
 * What a sandbox is made from and with: its size and allowed hosts, the disk image of the group it boots from, the
 * group's network connection a mount needs, and the volume it mounts. Its labels are given beside it.
 */
export type SandboxRequest = {
    readonly sandbox: Sandbox;
    readonly diskImage: string;
    readonly network?: string;
    readonly mount?: VolumeMount;
};

/**
 * What a group holds that carries one label: its sandboxes' ids. The service keeps no label on a secret, so a Run's
 * secrets are known by their names, which hold the Run's id, and never listed.
 */
export type LabelledResources = { readonly sandboxes: readonly string[] };

/** What every operation can fail with besides its own failures. */
export type SandboxFailure = SandboxUnavailable | SandboxStopped;

/**
 * The one door to the sandboxes of one customer's sandbox group. There is deliberately no operation that opens a port,
 * takes a snapshot, commits an image, suspends or stops a sandbox. A sandbox lasts until it is deleted: no call's end
 * deletes it.
 */
export type SandboxProvider = {
    /**
     * Makes a sandbox in this group from its disk image, with its size, labels, network connection, mount and its egress
     * rules, outbound traffic open, no identity and no ingress, all in the creating call, then reads them back from the
     * answer; the handle comes only when they equal what was asked. A create is never repeated, since the service picks
     * the id: one unanswered is found by its labels.
     * @param asked what to make it from and with
     * @param labels the labels a sandbox requires, by the one rule of `labelsOf`, the organization's naming the asked one
     * @returns the handle, or `SandboxRefused` naming a label at fault, or the rule `subnet-full` when the
     * organization's subnet has no address left for a sandbox that names a network connection, before anything is made,
     * `PolicyNotApplied` after the sandbox was deleted, `MountTimedOut` when a create with a mount was not answered in 90
     * seconds, or `SandboxUnavailable`
     */
    readonly create: (
        asked: SandboxRequest,
        labels: Labels,
    ) => Effect.Effect<SandboxHandle, SandboxUnavailable | PolicyNotApplied | MountTimedOut | SandboxRefused>;
    /**
     * Runs a command in the sandbox as one shell line, each argument quoted. The call is never repeated, since the
     * command may have started.
     * @param sandbox the handle
     * @param command the program and its arguments
     * @returns how it ended and what it printed, that it is still running after 600 seconds, or `ResponseTooLarge`
     * when it printed more than 1 MiB and was killed
     */
    readonly run: (
        sandbox: SandboxHandle,
        command: readonly string[],
    ) => Effect.Effect<CommandResult, SandboxFailure | ResponseTooLarge>;
    /**
     * Writes one file into the sandbox, byte for byte, making its folders.
     * @param sandbox the handle
     * @param path the file's path inside the sandbox
     * @param bytes what it holds, at most 1 GB
     * @returns once the service holds it, or `FileTooLarge` before anything is sent
     */
    readonly writeFile: (
        sandbox: SandboxHandle,
        path: string,
        bytes: Uint8Array,
    ) => Effect.Effect<void, SandboxFailure | FileTooLarge>;
    /**
     * Reads one file out of the sandbox, byte for byte.
     * @param sandbox the handle
     * @param path the file's path inside the sandbox
     * @returns its bytes, or `FileNotFound`, or `ResponseTooLarge` over 64 MiB
     */
    readonly readFile: (
        sandbox: SandboxHandle,
        path: string,
    ) => Effect.Effect<Uint8Array, SandboxFailure | FileNotFound | ResponseTooLarge>;
    /**
     * Lists the names directly inside one folder of the sandbox.
     * @param sandbox the handle
     * @param path the folder's path inside the sandbox
     * @returns the names and whether each is a file or a folder
     */
    readonly listFolder: (
        sandbox: SandboxHandle,
        path: string,
    ) => Effect.Effect<readonly FolderEntry[], SandboxFailure | FileNotFound>;
    /**
     * Deletes the sandbox, with its memory, processes and environment. Idempotent: a sandbox already gone is deleted.
     * @param sandbox the handle
     * @returns once the service no longer has it
     */
    readonly delete: (sandbox: SandboxHandle) => Effect.Effect<void, SandboxUnavailable>;
    /**
     * Keeps a secret in the group, replacing one of the same name. Put before the sandbox whose egress rule names it is
     * made; no operation reads its value back, and none puts it into a sandbox.
     * @param secret the name, at most 64 letters, digits and dashes, and the value
     * @returns once the service holds it
     */
    readonly putSecret: (secret: RunSecret) => Effect.Effect<void, SandboxUnavailable>;
    /**
     * Deletes a secret of the group. Idempotent: a secret already gone is deleted. The service refuses while a
     * sandbox's egress rule still names it, so a sandbox is deleted before its secrets.
     * @param name the secret's name
     * @returns once the service no longer holds it
     */
    readonly deleteSecret: (name: string) => Effect.Effect<void, SandboxUnavailable>;
    /**
     * Finds the sandboxes of the group that carry a label holding the id, such as every sandbox of one Run by its run
     * label; nothing that carries another id, or no such label, is among them.
     * @param label what the label points at
     * @param id the id it holds
     * @returns the sandboxes' ids
     */
    readonly listLabelled: (label: IdLabel, id: string) => Effect.Effect<LabelledResources, SandboxUnavailable>;
};
