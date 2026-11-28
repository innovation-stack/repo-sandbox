import { Effect, Redacted } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CodeHostConnection, CodeHostKind, UnknownCodeHostKind } from "./code-host";
import { CodeHosts } from "./code-hosts";
import { cannedKind, CodeHostsTest, otherCannedKind } from "./testing/code-host-test";

const run = <A, E>(effect: Effect.Effect<A, E, CodeHosts>) =>
    Effect.runPromise(effect.pipe(Effect.provide(CodeHostsTest)));

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("the code host registry", () => {
    it("returns the implementation of a known kind", async () => {
        const provider = await run(
            Effect.gen(function* () {
                const hosts = yield* CodeHosts;
                return yield* hosts.provider("canned-other");
            }),
        );

        expect(provider.kind).toBe(otherCannedKind);
    });

    it("lists every known kind", async () => {
        const kinds = await run(
            Effect.gen(function* () {
                const hosts = yield* CodeHosts;
                return yield* hosts.kinds;
            }),
        );

        expect(kinds).toEqual([cannedKind, otherCannedKind]);
    });

    it("fails with a typed error for an unknown kind", async () => {
        const error = await run(
            Effect.gen(function* () {
                const hosts = yield* CodeHosts;
                return yield* hosts.provider("gitlab");
            }).pipe(Effect.flip),
        );

        expect(error).toBeInstanceOf(UnknownCodeHostKind);
        expect(error.kind).toBe("gitlab");
        expect(error.known).toEqual([cannedKind, otherCannedKind]);
    });

    it("answers a test's listings, file read and clone credential from canned data with no network call", async () => {
        const fetch = vi.fn(() => Promise.reject(new Error("a network call was made")));
        vi.stubGlobal("fetch", fetch);
        const connection = new CodeHostConnection({
            kind: CodeHostKind.make("canned"),
            installation: "installation-1",
        });

        const { repositories, folder, file, credential } = await run(
            Effect.gen(function* () {
                const hosts = yield* CodeHosts;
                const provider = yield* hosts.provider(connection.kind);
                return {
                    repositories: yield* provider.listRepositories(connection),
                    folder: yield* provider.listFolder(connection, "acme/shop", ""),
                    file: yield* provider.readFile(connection, "acme/shop", "README.md", "abc123"),
                    credential: yield* provider.mintCloneCredential(connection, ["acme/shop"]),
                };
            }),
        );

        expect(repositories.map((each) => each.id)).toEqual(["acme/shop", "acme/docs"]);
        expect(folder.map((each) => each.path)).toEqual(["src", "README.md"]);
        expect(file.commit).toBe("abc123");
        expect(file.content).toBe("# Shop\n");
        expect(credential.cloneUrls).toEqual(["https://code-host.test/acme/shop.git"]);
        expect(Redacted.value(credential.token)).toBe("canned-clone-token");
        expect(credential.expiresInSeconds).toBeLessThanOrEqual(3600);
        expect(fetch).not.toHaveBeenCalled();
    });
});
