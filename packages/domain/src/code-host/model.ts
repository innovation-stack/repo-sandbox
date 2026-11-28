import { Schema } from "effect";

/**
 * @definition A Code host app id is the id of the GitHub App a person registered and enters to connect a project; it is
 * not the installation's id.
 */
export const CodeHostAppId = Schema.String.check(Schema.isPattern(/^[0-9]{1,20}$/)).pipe(Schema.brand("CodeHostAppId"));

/**
 * @definition A Code host installation id is the id of that App's installation on the repositories the person chose to
 * analyse; it is not the App's id.
 */
export const CodeHostInstallationId = Schema.String.check(Schema.isPattern(/^[0-9]{1,20}$/)).pipe(
    Schema.brand("CodeHostInstallationId"),
);

/**
 * @definition A Code host connection is a project's link to its code host, made by the person's registration, one per
 * project; it is not a sign-in to the code host.
 */
export class CodeHostConnection extends Schema.Class<CodeHostConnection>(
    "repo-sandbox/domain/code-host/model/CodeHostConnection",
)(
    Schema.Struct({
        appId: Schema.NullOr(CodeHostAppId),
        installationId: Schema.NullOr(CodeHostInstallationId),
        connectedAt: Schema.NullOr(Schema.Date),
    }).check(
        Schema.makeFilter(
            (connection) =>
                connection.connectedAt === null ||
                (connection.appId !== null && connection.installationId !== null) ||
                "a connection is made only once both ids are kept",
        ),
    ),
) {}

/**
 * @definition A Default branch is the branch the code host marks as the main one of a repository, which RepoSandbox reads;
 * it is not the branch someone is working on.
 */
export const DefaultBranch = Schema.NonEmptyString.pipe(Schema.brand("DefaultBranch"));

/**
 * @definition A Repository is a repository of the code host that a person chose for a project's analysis; not any
 * repository the code host merely holds.
 */
export class Repository extends Schema.Class<Repository>("repo-sandbox/domain/code-host/model/Repository")(
    Schema.Struct({
        fullName: Schema.NonEmptyString,
    }),
) {}

// A path from a repository's root: names joined by `/`, none empty, none `.` or `..`, no control character. Git tracks
// no other path, and the database holds it as text, which cannot hold a null character.
const noEmptyOrRelativeName = Schema.makeFilter(
    (path: string) =>
        path.split("/").every((name) => name !== "" && name !== "." && name !== "..") ||
        "names joined by single slashes, none empty, `.` or `..`",
);

/** The most a path holds, which no file tracked by git comes near, so an exclusion cannot be made to hold a page of text. */
const longestPath = 4096;

// The check with no JSON Schema form comes first: a description given to the path is kept by the last check, and the
// contract's description of an endpoint is built from it.
/**
 * @definition An Exclusion path is the location of a file or folder from the root of its Repository, in the form git
 * tracks it; it is not a path on anyone's disk.
 */
export const ExclusionPath = Schema.String.check(
    noEmptyOrRelativeName,
    Schema.isBetweenLength(1, longestPath),
    // eslint-disable-next-line no-control-regex -- control characters are exactly what is refused
    Schema.isPattern(/^[^\u0000-\u001f\u007f]+$/u, { message: "no control character" }),
).pipe(Schema.brand("ExclusionPath"));

/**
 * @definition An Exclusion is a file or folder of a Repository that a person has excluded from analysis, and a person
 * can include it again; a folder covers everything under it. It is not a deleted file.
 */
export class Exclusion extends Schema.Class<Exclusion>("repo-sandbox/domain/code-host/model/Exclusion")(
    Schema.Struct({
        repository: Schema.NonEmptyString,
        path: ExclusionPath,
    }),
) {}
