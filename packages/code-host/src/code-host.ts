import { Schema, type Effect } from "effect";

/** A kind of code host, such as `github`: the short name a connection carries, known only to this layer. */
export const CodeHostKind = Schema.NonEmptyString.pipe(Schema.brand("CodeHostKind"));
export type CodeHostKind = typeof CodeHostKind.Type;

/**
 * What a provider needs to act for one customer: its kind and the host's own handle for the customer's installation,
 * which nothing outside the provider reads. A host that signs in as an app also needs the app's id and private key,
 * which the caller passes in for each action: this layer never keeps or logs them. Storing a connection is a later
 * story's; this layer only passes one in.
 */
export class CodeHostConnection extends Schema.Class<CodeHostConnection>(
    "repo-sandbox/code-host/code-host/CodeHostConnection",
)(
    Schema.Struct({
        kind: CodeHostKind,
        installation: Schema.NonEmptyString.annotate({
            description: "The code host's own handle for the customer's installation, opaque outside the provider.",
        }),
        appId: Schema.optionalKey(
            Schema.NonEmptyString.annotate({
                description: "The id of the app the customer registered, for a host that signs in as an app.",
            }),
        ),
        privateKey: Schema.optionalKey(
            Schema.Redacted(Schema.NonEmptyString).annotate({
                description: "The app's private key, PEM text, for a host that signs in as an app; never logged.",
            }),
        ),
    }),
) {}

/** A repository the code host holds and the connection reaches, whether or not anyone has chosen it for analysis. */
export class CandidateRepository extends Schema.Class<CandidateRepository>(
    "repo-sandbox/code-host/code-host/CandidateRepository",
)(
    Schema.Struct({
        id: Schema.NonEmptyString.annotate({
            description: "The code host's own id for the repository, such as `acme/shop`.",
        }),
        defaultBranch: Schema.NonEmptyString,
    }),
) {}

/** One tracked file or folder directly inside a folder of a repository. */
export class FolderEntry extends Schema.Class<FolderEntry>("repo-sandbox/code-host/code-host/FolderEntry")(
    Schema.Struct({
        path: Schema.String.annotate({
            description: "The entry's path from the repository's root, with `/` between names.",
        }),
        type: Schema.Literals(["file", "folder"]),
    }),
) {}

/** A tracked file as it was at one commit. */
export class FileAtCommit extends Schema.Class<FileAtCommit>("repo-sandbox/code-host/code-host/FileAtCommit")(
    Schema.Struct({
        path: Schema.String,
        commit: Schema.NonEmptyString,
        content: Schema.String.annotate({ description: "The file's UTF-8 text." }),
    }),
) {}

/** The longest a clone credential may live, in seconds: every provider sets its expiry within it. */
export const maxCloneCredentialSeconds = 3600;

/** A short-lived way to clone one or several repositories; it never outlives `maxCloneCredentialSeconds`. */
export class CloneCredential extends Schema.Class<CloneCredential>("repo-sandbox/code-host/code-host/CloneCredential")(
    Schema.Struct({
        cloneUrls: Schema.Array(Schema.NonEmptyString).annotate({
            description: "One clone address for each repository asked for, in the order they were asked for.",
        }),
        token: Schema.Redacted(Schema.NonEmptyString).annotate({
            description: "The one secret that authorises the clone of every one of those repositories, and no other.",
        }),
        expiresInSeconds: Schema.Int.check(
            Schema.isBetween({ minimum: 1, maximum: maxCloneCredentialSeconds }),
        ).annotate({
            description: "Seconds from minting until the credential stops working; at most one hour.",
        }),
    }),
) {}

/** The steps that register a connection with a code host, written for the customer. */
export class RegistrationGuide extends Schema.Class<RegistrationGuide>(
    "repo-sandbox/code-host/code-host/RegistrationGuide",
)(Schema.Struct({ steps: Schema.NonEmptyArray(Schema.String) })) {}

/** Where and how a customer removes the connection from the code host's side. */
export class UninstallGuide extends Schema.Class<UninstallGuide>("repo-sandbox/code-host/code-host/UninstallGuide")(
    Schema.Struct({ url: Schema.NonEmptyString, instruction: Schema.String }),
) {}

/** The kind is one no provider is registered for. `known` lists the kinds the registry does hold. */
export class UnknownCodeHostKind extends Schema.TaggedError<UnknownCodeHostKind>()("UnknownCodeHostKind", {
    kind: Schema.String,
    known: Schema.Array(Schema.String),
}) {
    /**
     * One line: the kind asked for and the kinds there are.
     * @returns the line a log or a person reads
     */
    override get message() {
        return `No code host of kind "${this.kind}" is registered; the known kinds are: ${this.known.join(", ") || "none"}.`;
    }
}

/** Why a code host refused or could not be reached; each reason has its own fix. */
export const UnavailableReason = Schema.Literals([
    "unauthorized",
    "forbidden",
    "misconfigured",
    "throttled",
    "unreachable",
    "truncated",
]);
export type UnavailableReason = typeof UnavailableReason.Type;

/**
 * The code host refused the request or could not be reached. `unauthorized`, `forbidden` and `misconfigured` need a
 * person; `throttled` and `unreachable` are not retried here: the caller tries again later, after `retryAfterMs` when
 * the host said how long. `truncated` is a folder the host listed only in part, which is never answered as a shorter list.
 */
export class CodeHostUnavailable extends Schema.TaggedError<CodeHostUnavailable>()("CodeHostUnavailable", {
    kind: Schema.String,
    reason: UnavailableReason,
    status: Schema.optional(Schema.Int),
    retryAfterMs: Schema.optional(Schema.Int),
    fix: Schema.String,
}) {
    /**
     * One line: which kind of host, what it answered, and what to do.
     * @returns the line a log or a person reads
     */
    override get message() {
        const answer = this.status === undefined ? this.reason : `${String(this.status)} ${this.reason}`;
        return `The ${this.kind} code host refused or did not answer (${answer}). Fix: ${this.fix}`;
    }
}

/** The repository, folder, file or commit asked for does not exist on the code host, or the connection cannot see it. */
export class CodeHostNotFound extends Schema.TaggedError<CodeHostNotFound>()("CodeHostNotFound", {
    kind: Schema.String,
    repository: Schema.String,
    path: Schema.optional(Schema.String),
    commit: Schema.optional(Schema.String),
}) {
    /**
     * One line: what was not found.
     * @returns the line a log or a person reads
     */
    override get message() {
        const where = [this.path, this.commit === undefined ? undefined : `at ${this.commit}`]
            .filter(Boolean)
            .join(" ");
        return `The ${this.kind} code host has no ${where === "" ? "" : `${where} in `}repository ${this.repository} for this connection.`;
    }
}

/** Every failure a provider's operations have; each fails with one of these and nothing else. */
export type CodeHostError = CodeHostUnavailable | CodeHostNotFound;

/**
 * One kind of code host. Every operation acts for a connection of this provider's kind and needs nothing from its
 * caller's context, so a provider carries its own client and no test can reach a network by accident.
 */
export type CodeHostProvider = {
    /** The kind of host this provider speaks to. */
    readonly kind: CodeHostKind;
    /**
     * The steps that register a connection with the host, for the customer to follow.
     * @returns the steps in order
     */
    readonly guideRegistration: Effect.Effect<RegistrationGuide>;
    /**
     * Checks the connection still works.
     * @param connection the connection to check
     * @returns once the host has accepted it
     */
    readonly verify: (connection: CodeHostConnection) => Effect.Effect<void, CodeHostUnavailable>;
    /**
     * Lists every repository the connection reaches, whether chosen or not, however many there are.
     * @param connection the connection to list for
     * @returns each repository with its default branch
     */
    readonly listRepositories: (
        connection: CodeHostConnection,
    ) => Effect.Effect<readonly CandidateRepository[], CodeHostUnavailable>;
    /**
     * Lists one folder level of a repository's tracked files at a branch. A level the host cut short fails with
     * `CodeHostUnavailable` of reason `truncated`, never an empty answer; a repository with no commit has an empty root.
     * @param connection the connection to list for
     * @param repository the repository's id
     * @param folder the folder's path from the root; empty for the root
     * @param branch the branch to list at; the repository's default branch when absent
     * @returns the entries directly inside the folder
     */
    readonly listFolder: (
        connection: CodeHostConnection,
        repository: string,
        folder: string,
        branch?: string,
    ) => Effect.Effect<readonly FolderEntry[], CodeHostError>;
    /**
     * Reads one tracked file as it was at a commit.
     * @param connection the connection to read for
     * @param repository the repository's id
     * @param path the file's path from the root
     * @param commit the commit to read it at
     * @returns the file's text
     */
    readonly readFile: (
        connection: CodeHostConnection,
        repository: string,
        path: string,
        commit: string,
    ) => Effect.Effect<FileAtCommit, CodeHostError>;
    /**
     * Mints one read-only credential to clone several repositories and no other, valid for at most
     * `maxCloneCredentialSeconds`. One credential serves them all, since a request to the host carries one credential.
     * @param connection the connection to mint for
     * @param repositories the repositories' ids, at least one
     * @returns each repository's clone URL in the order given, and one short-lived secret; `CodeHostNotFound` for a
     * repository the connection does not reach, and then no credential is made
     */
    readonly mintCloneCredential: (
        connection: CodeHostConnection,
        repositories: readonly [string, ...string[]],
    ) => Effect.Effect<CloneCredential, CodeHostError>;
    /**
     * Says where the customer removes the connection on the host's side.
     * @returns where and how
     */
    readonly uninstallGuide: Effect.Effect<UninstallGuide>;
};
