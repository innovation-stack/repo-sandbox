import { Effect, Redacted } from "effect";
import {
    CloneCredential,
    CodeHostKind,
    FileAtCommit,
    FolderEntry,
    CandidateRepository,
    RegistrationGuide,
    UninstallGuide,
    type CodeHostProvider,
} from "../code-host";
import { CodeHosts } from "../code-hosts";
import type { GithubClientFor, GithubResponse } from "../providers/github-client";

const cannedRepositories = [
    new CandidateRepository({ id: "acme/shop", defaultBranch: "main" }),
    new CandidateRepository({ id: "acme/docs", defaultBranch: "trunk" }),
];

/**
 * A provider of the given kind that answers from fixed data and touches no network: it needs no HTTP client, and its
 * operations need nothing from their caller.
 * @param kind the kind it claims
 * @returns the canned provider
 */
export const cannedCodeHost = (kind: string): CodeHostProvider => ({
    kind: CodeHostKind.make(kind),
    guideRegistration: Effect.succeed(new RegistrationGuide({ steps: ["Open the host.", "Install RepoSandbox."] })),
    verify: () => Effect.void,
    listRepositories: () => Effect.succeed(cannedRepositories),
    listFolder: () =>
        Effect.succeed([
            new FolderEntry({ path: "src", type: "folder" }),
            new FolderEntry({ path: "README.md", type: "file" }),
        ]),
    readFile: (_connection, _repository, path, commit) =>
        Effect.succeed(new FileAtCommit({ path, commit, content: "# Shop\n" })),
    mintCloneCredential: (_connection, repositories) =>
        Effect.succeed(
            new CloneCredential({
                cloneUrls: repositories.map((repository) => `https://code-host.test/${repository}.git`),
                token: Redacted.make("canned-clone-token"),
                expiresInSeconds: 3600,
            }),
        ),
    uninstallGuide: Effect.succeed(
        new UninstallGuide({
            url: "https://code-host.test/settings/installations",
            instruction: "Remove RepoSandbox.",
        }),
    ),
});

/** The canned kind a test builds a connection of. */
export const cannedKind = CodeHostKind.make("canned");

/** A second kind, so a test can see the registry list more than one. */
export const otherCannedKind = CodeHostKind.make("canned-other");

/**
 * `CodeHosts` over the canned provider and one more kind. Tests provide it; production code never imports this file
 * (`knip --production`).
 */
export const CodeHostsTest = CodeHosts.layerFrom([cannedCodeHost(cannedKind), cannedCodeHost(otherCannedKind)]);

const answer = (data: unknown): Promise<GithubResponse> => Promise.resolve({ status: 200, headers: {}, data });

/**
 * A GitHub client that answers from canned data and makes no network call: the repositories `acme/shop` and `acme/docs`,
 * a root folder of `src` and `README.md`, and one file. It ignores the credentials.
 * @returns the client
 */
export const cannedGithubClientFor: GithubClientFor = () => ({
    asApp: () =>
        answer({
            token: "canned-installation-token",
            expires_at: "2999-01-01T00:00:00Z",
            repositories: [{ full_name: "acme/shop" }],
        }),
    asInstallation: () => (route, parameters) => {
        switch (route) {
            case "GET /installation/repositories": {
                const size = Number(parameters?.per_page ?? 100);
                const start = (Number(parameters?.page ?? 1) - 1) * size;
                return answer({
                    total_count: cannedRepositories.length,
                    repositories: cannedRepositories
                        .slice(start, start + size)
                        .map((each) => ({ full_name: each.id, default_branch: each.defaultBranch })),
                });
            }
            case "GET /repos/{owner}/{repo}":
                return answer({ default_branch: "main" });
            case "GET /repos/{owner}/{repo}/git/trees/{tree_sha}":
                return answer({
                    sha: "tree",
                    truncated: false,
                    tree:
                        parameters?.tree_sha === "t-src"
                            ? [{ path: "index.ts", type: "blob", sha: "b-index" }]
                            : [
                                  { path: "src", type: "tree", sha: "t-src" },
                                  { path: "README.md", type: "blob", sha: "b-readme" },
                              ],
                });
            case "GET /repos/{owner}/{repo}/contents/{+path}":
                return answer("# Shop\n");
            default:
                return Promise.reject(new Error(`the canned GitHub client does not know ${route}`));
        }
    },
});

/** The `github` kind over `cannedGithubClientFor`: the real GitHub provider on a fake client, with no network. */
export const GithubCodeHostTest = CodeHosts.layerFor({ clientFor: cannedGithubClientFor });
