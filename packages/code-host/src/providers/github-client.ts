import { createAppAuth } from "@octokit/auth-app";
import { Octokit } from "@octokit/core";
import { Redacted } from "effect";

/** GitHub's answer to one call that succeeded: the status, the headers and the body as GitHub sent it. */
export type GithubResponse = {
    readonly status: number;
    readonly headers: Readonly<Record<string, string | number | undefined>>;
    readonly data: unknown;
};

/** One REST call by its route, such as `GET /repos/{owner}/{repo}`; a failure rejects with what the client threw. */
type GithubCall = (route: string, parameters?: Readonly<Record<string, unknown>>) => Promise<GithubResponse>;

/**
 * How the GitHub provider reaches GitHub: the one seam a test replaces. A client makes no retry and keeps nothing
 * between provider operations.
 */
export type GithubClient = {
    /** Calls a route signed as the App, which is how an installation token is minted. */
    readonly asApp: GithubCall;
    /**
     * Calls a route with an installation token.
     * @param token the installation token
     * @returns the call
     */
    readonly asInstallation: (token: string) => GithubCall;
};

/** What a client needs to act for one installation of an App. */
type GithubCredentials = {
    readonly appId: string;
    readonly privateKey: Redacted.Redacted;
    readonly installation: string;
};

/** Makes the client for one installation's credentials. */
export type GithubClientFor = (credentials: GithubCredentials) => GithubClient;

/** The part of `fetch` a client sends with. */
export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

/** Where the live client reaches GitHub; a test points it at a stand-in. */
export type OctokitOptions = {
    /** GitHub's REST API root; `https://api.github.com` when absent. */
    readonly baseUrl?: string;
    /** The `fetch` to send with; the runtime's when absent. */
    readonly fetch?: FetchLike;
};

/**
 * The live client, over Octokit. Octokit signs the App's token and sends the calls, and retries nothing.
 * @param options where and how to reach GitHub
 * @returns the function that makes a client for one installation
 */
export const octokitClientFor =
    (options: OctokitOptions): GithubClientFor =>
    ({ appId, privateKey, installation }) => {
        const common = {
            userAgent: "repo-sandbox-code-host",
            ...(options.baseUrl === undefined ? {} : { baseUrl: options.baseUrl }),
            ...(options.fetch === undefined ? {} : { request: { fetch: options.fetch } }),
        };
        const app = new Octokit({
            ...common,
            authStrategy: createAppAuth,
            auth: {
                appId,
                // An environment variable often holds the key with its line breaks written as `\n`.
                privateKey: Redacted.value(privateKey).split("\\n").join("\n"),
                installationId: installation,
            },
        });
        const plain = new Octokit(common);
        return {
            asApp: (route, parameters) => app.request(route, { ...parameters }),
            asInstallation: (token) => (route, parameters) =>
                plain.request(route, { ...parameters, headers: { authorization: `token ${token}` } }),
        };
    };
