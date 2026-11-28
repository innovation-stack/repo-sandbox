import { Context, Effect, Layer } from "effect";
import type { CodeHostKind, CodeHostProvider } from "./code-host";
import { UnknownCodeHostKind } from "./code-host";
import { makeGithubAppCodeHost, type GithubOptions } from "./providers/github-app";

/** RepoSandbox's only door to a code host. Every other layer calls this, never a provider. */
export class CodeHosts extends Context.Service<
    CodeHosts,
    {
        /**
         * The provider for a kind of code host.
         * @param kind the connection's kind
         * @returns that kind's provider, or `UnknownCodeHostKind` when none is registered
         */
        readonly provider: (kind: string) => Effect.Effect<CodeHostProvider, UnknownCodeHostKind>;
        /**
         * Every kind the registry knows, for the connect step to offer.
         * @returns the kinds, in the order their providers were given
         */
        readonly kinds: Effect.Effect<readonly CodeHostKind[]>;
    }
>()("repo-sandbox/code-host/code-hosts/CodeHosts") {
    /**
     * A registry of these providers, one per kind: the composition root passes each kind once, and a repeated kind
     * keeps its last provider. The kinds come from the lookup itself, so the two always agree.
     * @param providers the providers to register
     * @returns `CodeHosts` over them
     */
    static readonly layerFrom = (providers: readonly CodeHostProvider[]) => {
        const byKind = new Map<string, CodeHostProvider>(providers.map((each) => [each.kind, each]));
        const kinds = [...byKind.values()].map((each) => each.kind);
        return Layer.succeed(CodeHosts, {
            provider: (kind) => {
                const found = byKind.get(kind);
                return found === undefined
                    ? Effect.fail(new UnknownCodeHostKind({ kind, known: kinds }))
                    : Effect.succeed(found);
            },
            kinds: Effect.succeed(kinds),
        });
    };

    /**
     * A registry of GitHub alone, reached as `options` say: a stand-in's address, a `fetch`, or a client of a test's own
     * that answers from a fake and makes no network call.
     * @param options where and how to reach GitHub
     * @returns `CodeHosts` over the GitHub provider
     */
    static readonly layerFor = (options: GithubOptions = {}) => CodeHosts.layerFrom([makeGithubAppCodeHost(options)]);

    /** The live registry: GitHub, through the GitHub App provider, at GitHub's own address. */
    static readonly layer = CodeHosts.layerFor();
}
