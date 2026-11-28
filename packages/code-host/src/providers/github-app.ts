import { Clock, Effect, Redacted, Schema } from "effect";
import {
    CandidateRepository,
    CloneCredential,
    CodeHostKind,
    CodeHostNotFound,
    CodeHostUnavailable,
    FileAtCommit,
    FolderEntry,
    RegistrationGuide,
    UninstallGuide,
    maxCloneCredentialSeconds,
    type CodeHostConnection,
    type CodeHostError,
    type CodeHostProvider,
    type UnavailableReason,
} from "../code-host";
import {
    octokitClientFor,
    type GithubClient,
    type GithubClientFor,
    type GithubResponse,
    type OctokitOptions,
} from "./github-client";

// GitHub through a GitHub App the customer registered and installed. Every action trades the App's signed token for an
// installation token that reaches only what the installation reaches, and then calls the REST API with that token. The
// client signs and sends; this file says what each call means. Nothing is kept between actions: the connection brings
// the App id and key each time, and nothing is retried, so the caller decides when to try again.

const kind = CodeHostKind.make("github");

const InstallationToken = Schema.Struct({
    token: Schema.NonEmptyString,
    expires_at: Schema.NonEmptyString,
    // GitHub lists the repositories a token reaches when the token was narrowed to some.
    repositories: Schema.optional(Schema.Array(Schema.Struct({ full_name: Schema.NonEmptyString }))),
});
const InstallationRepositories = Schema.Struct({
    total_count: Schema.Int,
    repositories: Schema.Array(
        Schema.Struct({ full_name: Schema.NonEmptyString, default_branch: Schema.NonEmptyString }),
    ),
});
const RepositoryHead = Schema.Struct({ default_branch: Schema.NonEmptyString });
const Tree = Schema.Struct({
    sha: Schema.NonEmptyString,
    truncated: Schema.Boolean,
    tree: Schema.Array(Schema.Struct({ path: Schema.String, type: Schema.String, sha: Schema.NonEmptyString })),
});

/** The most repositories GitHub gives in one call. */
const repositoriesPerCall = 100;

/** The fix a person needs for each reason GitHub gives, when nothing more specific is known. */
const fixes: Readonly<Record<UnavailableReason, string>> = {
    unauthorized: "check the App id, and that the private key was generated for that App in its settings on GitHub",
    forbidden:
        "on GitHub, open the installation's settings and accept the App's permissions, or unsuspend the installation",
    misconfigured: "check the App id, the installation and the repository name in the connection",
    throttled: "nothing: GitHub's rate limit is reached, and the caller tries again after the wait GitHub asked for",
    unreachable: "check GitHub's status page; the caller tries again later",
    truncated: "the folder holds more entries than GitHub lists at once (100,000); list a deeper folder",
};

const unavailable = (reason: UnavailableReason, status?: number, retryAfterMs?: number, fix = fixes[reason]) =>
    new CodeHostUnavailable({ kind, reason, status, retryAfterMs, fix });

const keyIsWrong = unavailable(
    "unauthorized",
    undefined,
    undefined,
    "the private key is wrong: it is not a PEM-encoded RSA key; generate a private key on the App's settings page on GitHub and give the whole .pem file",
);

/** What is wrong when GitHub cannot match the signed token to the App: the App id or the key. */
const appIdOrKeyIsWrong = (status: number) =>
    unavailable(
        "unauthorized",
        status,
        undefined,
        "the App id or the private key is wrong: GitHub could not match the key to the App; copy the App id from the App's settings page on GitHub, and give a private key generated for that App",
    );

/** What is wrong when the App is known but the installation is not: the installation. */
const installationIsWrong = (status?: number) =>
    unavailable(
        "misconfigured",
        status,
        undefined,
        "the installation is wrong: GitHub has no installation with this id for this App, or it was uninstalled; take the id from the number after /installations/ in the installation's page URL on GitHub",
    );

const missingAppId = unavailable(
    "misconfigured",
    undefined,
    undefined,
    "the App id is missing: the connection must carry the App id and the private key",
);
const missingKey = unavailable(
    "misconfigured",
    undefined,
    undefined,
    "the private key is missing: the connection must carry the App id and the private key",
);

type Headers = Readonly<Record<string, string | number | undefined>>;

/**
 * The reason a caller acts on for a status GitHub answered.
 * @param status the status, not a success
 * @param headers GitHub's headers
 * @returns the reason; `403` with a spent rate limit or a `retry-after` is `throttled`, not `forbidden`
 */
const reasonOf = (status: number, headers: Headers): UnavailableReason => {
    if (
        status === 429 ||
        (status === 403 && (headers["retry-after"] !== undefined || String(headers["x-ratelimit-remaining"]) === "0"))
    ) {
        return "throttled";
    }
    if (status === 401) {
        return "unauthorized";
    }
    if (status === 403) {
        return "forbidden";
    }
    return status >= 500 ? "unreachable" : "misconfigured";
};

/**
 * How long GitHub asked the caller to wait.
 * @param headers GitHub's headers
 * @returns milliseconds, when `retry-after` said
 */
const retryAfterOf = (headers: Headers) => {
    const seconds = Number(headers["retry-after"] ?? "");
    return seconds > 0 ? Math.ceil(seconds * 1000) : undefined;
};

/** What a call does with the statuses that mean the thing asked for is not there, the status told to `error`. */
type Missing<E> = { readonly statuses: readonly number[]; readonly error: (status: number) => E };

/** GitHub answers the tree of a repository with no commit with 409; it tracks nothing, which is not a failure. */
class EmptyRepository extends Schema.TaggedError<EmptyRepository>()("EmptyRepository", {}) {}

/**
 * What the client rejected with: a request error carries GitHub's status and headers (a call that never reached GitHub
 * carries status 500 and no response); anything else came from signing the App's token.
 * @param error what the client threw
 * @returns the status and headers, or nothing when the error is not a request's
 */
const answerOf = (
    error: unknown,
): { readonly status: number; readonly headers: Headers; readonly reached: boolean } | undefined => {
    if (typeof error !== "object" || error === null || !("status" in error) || typeof error.status !== "number") {
        return undefined;
    }
    const response = "response" in error && typeof error.response === "object" ? error.response : null;
    const headers =
        response !== null && "headers" in response && typeof response.headers === "object" && response.headers !== null
            ? (response.headers as Headers)
            : {};
    return { status: error.status, headers, reached: response !== null };
};

/**
 * Makes one call and fails, as this layer says, unless GitHub answered with a success. The client's own error is never
 * passed on: it can carry request headers, and a header can carry a token.
 * @param run the call to make
 * @param missing what a status that means "not there" becomes; every other failure is `CodeHostUnavailable`
 * @returns GitHub's successful response
 */
const call = <E = never>(run: () => Promise<GithubResponse>, missing?: Missing<E>) =>
    Effect.tryPromise({
        try: run,
        catch: (error): CodeHostUnavailable | E => {
            const answer = answerOf(error);
            if (answer === undefined) {
                return keyIsWrong;
            }
            if (missing?.statuses.includes(answer.status) === true) {
                return missing.error(answer.status);
            }
            return unavailable(
                reasonOf(answer.status, answer.headers),
                answer.reached ? answer.status : undefined,
                retryAfterOf(answer.headers),
            );
        },
    });

/**
 * Reads a response's body as the schema says.
 * @param schema what GitHub's answer must look like
 * @returns a function from the response to the decoded body; an answer of another shape is `unreachable`
 */
const decodedAs =
    <A, I>(schema: Schema.Codec<A, I>) =>
    (response: GithubResponse) =>
        Schema.decodeUnknownEffect(schema)(response.data).pipe(
            Effect.mapError(() => unavailable("unreachable", response.status)),
        );

/**
 * `owner/name` as the two parts a route needs.
 * @param repository the repository's id
 * @returns the owner and the name, or `CodeHostNotFound` when the id is not of that shape
 */
const repositoryParts = (repository: string) => {
    const [owner, name, ...rest] = repository.split("/");
    return owner !== undefined && name !== undefined && owner !== "" && name !== "" && rest.length === 0
        ? Effect.succeed({ owner, repo: name })
        : Effect.fail(new CodeHostNotFound({ kind, repository }));
};

/** How to reach GitHub: where the live client sends, or a client of a test's own that sends nothing. */
export type GithubOptions = OctokitOptions & {
    /** Replaces the live client; a test gives one that answers from a fake. */
    readonly clientFor?: GithubClientFor;
};

/**
 * The GitHub App provider.
 * @param options where to reach GitHub, or a client in place of the live one
 * @returns the provider for kind `github`
 */
export const makeGithubAppCodeHost = (options: GithubOptions = {}): CodeHostProvider => {
    const clientFor = options.clientFor ?? octokitClientFor(options);

    /**
     * The client for a connection, once the connection is whole.
     * @param connection the connection with the App id, the key and the installation
     * @returns the client, or the part of the connection that is missing or malformed
     */
    const clientOf = (connection: CodeHostConnection) => {
        const { appId, privateKey, installation } = connection;
        if (appId === undefined) {
            return Effect.fail(missingAppId);
        }
        if (privateKey === undefined) {
            return Effect.fail(missingKey);
        }
        // GitHub's installation ids are numbers; anything else is no installation.
        return /^\d+$/.test(installation)
            ? Effect.succeed(clientFor({ appId, privateKey, installation }))
            : Effect.fail(installationIsWrong());
    };

    /**
     * Trades the App's signed token for an installation token that reaches the installation, or less.
     * @param client the client for the connection
     * @param installation the installation's id
     * @param repositories the repository names to narrow it to; all the installation's when absent
     * @returns the token, when GitHub says it stops working, and the repositories it reaches
     */
    const mintInstallationToken = Effect.fn("CodeHosts.github.mintInstallationToken")(function* (
        client: GithubClient,
        installation: string,
        repositories?: readonly string[],
    ) {
        const now = yield* Clock.currentTimeMillis;
        const response = yield* call(
            () =>
                client.asApp("POST /app/installations/{installation_id}/access_tokens", {
                    installation_id: installation,
                    permissions: { contents: "read", metadata: "read" },
                    ...(repositories === undefined ? {} : { repositories }),
                }),
            { statuses: [404], error: () => installationIsWrong(404) },
        ).pipe(
            Effect.catchTag("CodeHostUnavailable", (error) =>
                Effect.fail(error.status === 401 ? appIdOrKeyIsWrong(401) : error),
            ),
        );
        const granted = yield* decodedAs(InstallationToken)(response);
        const expiresAt = Date.parse(granted.expires_at);
        if (Number.isNaN(expiresAt)) {
            return yield* unavailable("unreachable", response.status);
        }
        return {
            token: Redacted.make(granted.token),
            expiresInSeconds: Math.floor((expiresAt - now) / 1000),
            reaches: (granted.repositories ?? []).map((each) => each.full_name),
        };
    });

    /**
     * The client for a connection and a call that acts with a fresh installation token.
     * @param connection the connection to act for
     * @returns the call to make requests with
     */
    const openFor = Effect.fn("CodeHosts.github.open")(function* (connection: CodeHostConnection) {
        const client = yield* clientOf(connection);
        const { token } = yield* mintInstallationToken(client, connection.installation);
        return <E = never>(route: string, parameters: Readonly<Record<string, unknown>>, missing?: Missing<E>) =>
            call(() => client.asInstallation(Redacted.value(token))(route, parameters), missing);
    });

    const guideRegistration = Effect.succeed(
        new RegistrationGuide({
            steps: [
                "On GitHub, open Settings, then Developer settings, then GitHub Apps, and choose New GitHub App. To register it for an organization, open that organization's Settings first.",
                "Name the App, give it your RepoSandbox address as its homepage URL, and turn Webhook off.",
                "Under Repository permissions, set Contents to Read-only and Metadata to Read-only, and grant nothing else.",
                "Under Where can this GitHub App be installed, choose Only on this account, then choose Create GitHub App.",
                "Copy the App ID from the top of the App's settings page.",
                "Under Private keys, choose Generate a private key, and keep the .pem file that downloads.",
                "In the App's sidebar choose Install App, choose the account, select All repositories or only the repositories RepoSandbox should reach, and choose Install.",
                "Copy the installation id: the number at the end of the address of the page that opens after installing, as in github.com/settings/installations/12345678.",
                "Give RepoSandbox the App ID, the installation id and the contents of the .pem file.",
            ],
        }),
    );

    const verify = Effect.fn("CodeHosts.github.verify")(function* (connection: CodeHostConnection) {
        const client = yield* clientOf(connection);
        yield* mintInstallationToken(client, connection.installation);
    });

    const listRepositories = Effect.fn("CodeHosts.github.listRepositories")(function* (connection: CodeHostConnection) {
        const get = yield* openFor(connection);
        // GitHub gives an installation's repositories a page at a time: read on until the last page, so none is cut off.
        const found: CandidateRepository[] = [];
        for (let page = 1; ; page += 1) {
            const answer = yield* get("GET /installation/repositories", { per_page: repositoriesPerCall, page }).pipe(
                Effect.flatMap(decodedAs(InstallationRepositories)),
            );
            found.push(
                ...answer.repositories.map(
                    (each) => new CandidateRepository({ id: each.full_name, defaultBranch: each.default_branch }),
                ),
            );
            if (answer.repositories.length < repositoriesPerCall || found.length >= answer.total_count) {
                return found;
            }
        }
    });

    const listFolder = Effect.fn("CodeHosts.github.listFolder")(function* (
        connection: CodeHostConnection,
        repository: string,
        folder: string,
        branch?: string,
    ) {
        const parts = yield* repositoryParts(repository);
        const get = yield* openFor(connection);
        const names = folder.split("/").filter((name) => name !== "");
        const notFound = () =>
            new CodeHostNotFound({
                kind,
                repository,
                ...(names.length === 0 ? {} : { path: names.join("/") }),
                ...(branch === undefined ? {} : { commit: branch }),
            });
        const nothingTracked: typeof Tree.Type = { sha: "empty", truncated: false, tree: [] };
        const treeAt = (sha: string) =>
            get(
                "GET /repos/{owner}/{repo}/git/trees/{tree_sha}",
                { ...parts, tree_sha: sha },
                {
                    statuses: [404, 409, 422],
                    error: (status) => (status === 409 ? new EmptyRepository() : notFound()),
                },
            ).pipe(
                Effect.flatMap(decodedAs(Tree)),
                // A repository with no commit tracks nothing: its first level is empty, and no folder is in it.
                Effect.catchTag("EmptyRepository", () => Effect.succeed(nothingTracked)),
            );
        // One tree per folder level, never the recursive tree: a repository of 100,000 files costs the same as a small
        // one, and a folder `n` levels deep costs `n + 1` requests. GitHub reads a branch's name as its root tree.
        let sha =
            branch ??
            (yield* get("GET /repos/{owner}/{repo}", parts, {
                statuses: [404],
                error: () => new CodeHostNotFound({ kind, repository }),
            }).pipe(
                Effect.flatMap(decodedAs(RepositoryHead)),
                Effect.map((head) => head.default_branch),
            ));
        for (const name of names) {
            const tree = yield* treeAt(sha);
            if (tree.truncated) {
                return yield* unavailable("truncated");
            }
            const next = tree.tree.find((entry) => entry.path === name && entry.type === "tree");
            if (next === undefined) {
                return yield* notFound();
            }
            sha = next.sha;
        }
        const level = yield* treeAt(sha);
        if (level.truncated) {
            return yield* unavailable("truncated");
        }
        const prefix = names.length === 0 ? "" : `${names.join("/")}/`;
        return level.tree.flatMap((entry) =>
            entry.type === "blob" || entry.type === "tree"
                ? [new FolderEntry({ path: `${prefix}${entry.path}`, type: entry.type === "tree" ? "folder" : "file" })]
                : [],
        );
    });

    const readFile = Effect.fn("CodeHosts.github.readFile")(function* (
        connection: CodeHostConnection,
        repository: string,
        path: string,
        commit: string,
    ) {
        const parts = yield* repositoryParts(repository);
        const get = yield* openFor(connection);
        const notFound = () => new CodeHostNotFound({ kind, repository, path, commit });
        const filePath = path
            .split("/")
            .filter((name) => name !== "")
            .join("/");
        const response = yield* get(
            "GET /repos/{owner}/{repo}/contents/{+path}",
            { ...parts, path: filePath, ref: commit, mediaType: { format: "raw" } },
            { statuses: [404, 422], error: notFound },
        );
        // A folder, not a file, answers as a JSON listing; a file answers as raw text or bytes.
        if (filePath === "") {
            return yield* notFound();
        }
        const { data } = response;
        if (typeof data === "string") {
            return new FileAtCommit({ path, commit, content: data });
        }
        if (data instanceof ArrayBuffer) {
            return new FileAtCommit({ path, commit, content: new TextDecoder().decode(data) });
        }
        return yield* notFound();
    });

    const mintCloneCredential = Effect.fn("CodeHosts.github.mintCloneCredential")(function* (
        connection: CodeHostConnection,
        repositories: readonly [string, ...string[]],
    ) {
        const parts = yield* Effect.forEach(repositories, repositoryParts);
        const client = yield* clientOf(connection);
        // Only the repositories asked for, and only if the installation reaches all of them: GitHub answers 422 when it
        // does not reach one, without saying which, so the first one asked for is named.
        const { token, expiresInSeconds, reaches } = yield* mintInstallationToken(
            client,
            connection.installation,
            parts.map(({ repo }) => repo),
        ).pipe(
            Effect.catchTag("CodeHostUnavailable", (error) =>
                Effect.fail<CodeHostError>(
                    error.status === 422 ? new CodeHostNotFound({ kind, repository: repositories[0] }) : error,
                ),
            ),
        );
        // The mint narrows by bare name, so `other-owner/shop` would otherwise get a token for the installation's own
        // `shop`: each repository GitHub says the token reaches must be one asked for, owner included (GitHub names are
        // case-insensitive), and every one asked for must be reached.
        const reached = new Set(reaches.map((each) => each.toLowerCase()));
        const missing = repositories.find((repository) => !reached.has(repository.toLowerCase()));
        if (missing !== undefined) {
            return yield* new CodeHostNotFound({ kind, repository: missing });
        }
        return new CloneCredential({
            cloneUrls: parts.map(({ owner, repo }) => `https://github.com/${owner}/${repo}.git`),
            token,
            expiresInSeconds: Math.min(maxCloneCredentialSeconds, Math.max(1, expiresInSeconds)),
        });
    });

    const uninstallGuide = Effect.succeed(
        new UninstallGuide({
            url: "https://github.com/settings/installations",
            instruction:
                "Open the installation of the App, choose Configure, and under Danger zone choose Uninstall. For an organization, open the organization's Settings, then GitHub Apps, then Installed GitHub Apps.",
        }),
    );

    return {
        kind,
        guideRegistration,
        verify,
        listRepositories,
        listFolder,
        readFile,
        mintCloneCredential,
        uninstallGuide,
    };
};
