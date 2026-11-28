import { Effect, Redacted, type Layer } from "effect";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
    CodeHostConnection,
    CodeHostKind,
    CodeHostNotFound,
    CodeHostUnavailable,
    type CodeHostProvider,
} from "../src/code-host";
import { CodeHosts } from "../src/code-hosts";
import { GithubCodeHostTest } from "../src/testing/code-host-test";
import { startTestCodeHost, type TestCodeHost } from "../src/testing/steerable-code-host";

let host: TestCodeHost;
beforeAll(() => {
    host = startTestCodeHost();
});
afterAll(() => host.stop());

const connectionWith = (privateKey: string = host.privateKey) =>
    new CodeHostConnection({
        kind: CodeHostKind.make("github"),
        installation: host.installation,
        appId: host.appId,
        privateKey: Redacted.make(privateKey),
    });

const run = <A, E>(
    action: (provider: CodeHostProvider) => Effect.Effect<A, E>,
    layer: Layer.Layer<CodeHosts> = CodeHosts.layerFor({ baseUrl: host.url }),
) =>
    Effect.runPromise(
        Effect.gen(function* () {
            const hosts = yield* CodeHosts;
            return yield* action(yield* hosts.provider("github"));
        }).pipe(Effect.provide(layer)),
    );

const failureOf = async (attempt: Promise<unknown>) => {
    try {
        await attempt;
    } catch (error) {
        return error;
    }
    return undefined;
};

describe("the code host layer", () => {
    it("succeeds in checking a connection made with the key the test code host accepts", async () => {
        host.behave("normal");

        await expect(run((provider) => provider.verify(connectionWith()))).resolves.toBeUndefined();
    });

    it("fails saying the key was refused when it is given any key but the one the host accepts", async () => {
        host.behave("normal");

        const error = await failureOf(run((provider) => provider.verify(connectionWith(host.otherPrivateKey))));

        expect(error).toBeInstanceOf(CodeHostUnavailable);
        expect((error as CodeHostUnavailable).reason).toBe("unauthorized");
        expect((error as CodeHostUnavailable).fix).toContain("private key");
    });

    it("fails at once with the reason and the wait the host asked for, and does not try again, when the host answers busy", async () => {
        host.behave("busy");
        const before = host.requests().length;

        const error = await failureOf(run((provider) => provider.listRepositories(connectionWith())));
        host.behave("normal");

        expect(error).toBeInstanceOf(CodeHostUnavailable);
        expect((error as CodeHostUnavailable).reason).toBe("throttled");
        expect((error as CodeHostUnavailable).retryAfterMs).toBe(7000);
        expect(host.requests().length - before).toBe(1);
    });

    it("fails at once with the reason when the host is unreachable", async () => {
        const gone = startTestCodeHost();
        await gone.stop();
        const startedAt = performance.now();

        const error = await failureOf(
            Effect.runPromise(
                Effect.gen(function* () {
                    const provider = yield* (yield* CodeHosts).provider("github");
                    return yield* provider.listRepositories(
                        new CodeHostConnection({
                            kind: CodeHostKind.make("github"),
                            installation: gone.installation,
                            appId: gone.appId,
                            privateKey: Redacted.make(gone.privateKey),
                        }),
                    );
                }).pipe(Effect.provide(CodeHosts.layerFor({ baseUrl: gone.url }))),
            ),
        );

        expect(error).toBeInstanceOf(CodeHostUnavailable);
        expect((error as CodeHostUnavailable).reason).toBe("unreachable");
        expect(performance.now() - startedAt).toBeLessThan(2000);
    });

    it("lists every repository the installation reaches, each with its default branch, when there are more than 100", async () => {
        host.behave("normal");

        const everything = await run((provider) => provider.listRepositories(connectionWith()));

        expect(host.repositories.length).toBeGreaterThan(100);
        expect(everything.map((each) => each.id)).toEqual(host.repositories);
        expect(everything.every((each) => each.defaultBranch === "main")).toBe(true);
    });

    it("lists the first level of a 100,000-file repository at its default branch within 2 seconds, that level only", async () => {
        host.behave("normal");
        const before = host.requests().length;
        const startedAt = performance.now();

        const level = await run((provider) => provider.listFolder(connectionWith(), "acme/shop", ""));

        expect(performance.now() - startedAt).toBeLessThan(2000);
        expect(
            host
                .requests()
                .slice(before)
                .filter((each) => each.search.includes("recursive")),
        ).toEqual([]);
        expect(level.every((each) => !each.path.includes("/"))).toBe(true);
        expect(level.map((each) => [each.path, each.type]).sort()).toEqual([
            ["README.md", "file"],
            ["deep", "folder"],
            ["src", "folder"],
        ]);
    });

    it("fails with a missing-folder error for a folder that does not exist and a refused error when the host refuses", async () => {
        host.behave("normal");
        const missing = await failureOf(
            run((provider) => provider.listFolder(connectionWith(), "acme/shop", "no/such/folder", "main")),
        );
        host.behave("refusing");
        const refused = await failureOf(
            run((provider) => provider.listFolder(connectionWith(), "acme/shop", "src", "main")),
        );
        host.behave("normal");

        expect(missing).toBeInstanceOf(CodeHostNotFound);
        expect(refused).toBeInstanceOf(CodeHostUnavailable);
        expect((refused as CodeHostUnavailable).reason).toBe("forbidden");
    });

    it("answers with an error and never an empty folder when the host cut the level short", async () => {
        host.behave("cut-short");

        const error = await failureOf(
            run((provider) => provider.listFolder(connectionWith(), "acme/shop", "src", "main")),
        );
        host.behave("normal");

        expect(error).toBeInstanceOf(CodeHostUnavailable);
        expect((error as CodeHostUnavailable).reason).toBe("truncated");
        expect((error as CodeHostUnavailable).fix).toContain("more entries than GitHub lists");
    });

    it("answers an empty first level for a repository that tracks nothing, and not a failure", async () => {
        host.behave("empty");

        const level = await run((provider) => provider.listFolder(connectionWith(), "acme/shop", ""));
        const inside = await failureOf(run((provider) => provider.listFolder(connectionWith(), "acme/shop", "src")));
        host.behave("normal");

        expect(level).toEqual([]);
        expect(inside).toBeInstanceOf(CodeHostNotFound);
    });

    it("answers from a fake client with no network call when asked for repositories or a level", async () => {
        const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network call"));
        try {
            const answers = await run(
                (provider) =>
                    Effect.all({
                        repositories: provider.listRepositories(connectionWith()),
                        level: provider.listFolder(connectionWith(), "acme/shop", ""),
                    }),
                GithubCodeHostTest,
            );

            expect(answers.repositories.map((each) => [each.id, each.defaultBranch])).toEqual([
                ["acme/shop", "main"],
                ["acme/docs", "trunk"],
            ]);
            expect(answers.level.map((each) => each.path).sort()).toEqual(["README.md", "src"]);
            expect(network).not.toHaveBeenCalled();
        } finally {
            network.mockRestore();
        }
    });
});
