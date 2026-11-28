import { createVerify, generateKeyPairSync, type KeyObject } from "node:crypto";
import { Effect, Redacted } from "effect";
import { describe, expect, it } from "vitest";
import {
    CodeHostConnection,
    CodeHostKind,
    CodeHostNotFound,
    CodeHostUnavailable,
    type CodeHostProvider,
} from "../code-host";
import { CodeHosts } from "../code-hosts";
import type { FetchLike } from "./github-client";

// A stand-in for GitHub's REST API, given to the provider as its `fetch`: it checks the App's signed token against the
// App's real public key, answers only what the installation reaches, and records every request, so no test touches a
// network.

const keyPair = () => generateKeyPairSync("rsa", { modulusLength: 2048 });
const pemOf = (key: KeyObject) => key.export({ type: "pkcs8", format: "pem" });

const appId = "1001";
const installation = "4242";
const appKeys = keyPair();
const strangerKeys = keyPair();
const appPem = pemOf(appKeys.privateKey);

const reachable = ["shop", "docs", "infra"].map((name) => ({ full_name: `acme/${name}`, default_branch: "main" }));

type Seen = { method: string; path: string; search: string; authorization: string; body: unknown };

const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** 100 folders of 1,000 files each under `src`: 100,000 tracked files, served one tree level at a time. */
const bigTrees = () => {
    const trees = new Map<string, { path: string; type: string; sha: string }[]>();
    trees.set("root", [
        { path: "src", type: "tree", sha: "t-src" },
        { path: "README.md", type: "blob", sha: "b-readme" },
    ]);
    const folders: { path: string; type: string; sha: string }[] = [];
    for (let folder = 0; folder < 100; folder += 1) {
        folders.push({ path: `dir${String(folder)}`, type: "tree", sha: `t-dir${String(folder)}` });
        trees.set(
            `t-dir${String(folder)}`,
            Array.from({ length: 1000 }, (_unused, file) => ({
                path: `file-${String(file)}.ts`,
                type: "blob",
                sha: `b-${String(folder)}-${String(file)}`,
            })),
        );
    }
    trees.set("t-src", folders);
    return trees;
};

const github = () => {
    const seen: Seen[] = [];
    const trees = bigTrees();
    const files: Record<string, string> = {
        "commit-1": "export const version = 1;\n",
        "commit-2": "export const version = 2;\n",
    };
    const token = "ghs_installation_token";

    const signedByApp = (authorization: string) => {
        const jwt = authorization.replace(/^bearer /i, "").split(".");
        if (jwt.length !== 3) {
            return false;
        }
        const [header = "", payload = "", signature = ""] = jwt;
        const claims = JSON.parse(Buffer.from(payload, "base64url").toString()) as { iss?: string };
        return (
            claims.iss === appId &&
            createVerify("RSA-SHA256").update(`${header}.${payload}`).verify(appKeys.publicKey, signature, "base64url")
        );
    };

    const answer = (method: string, url: URL, authorization: string, body: { repositories?: string[] }) => {
        const path = url.pathname;
        const parts = path.split("/");
        if (method === "POST" && parts[1] === "app" && parts[2] === "installations" && parts[4] === "access_tokens") {
            if (!signedByApp(authorization)) {
                return json(401, { message: "A JSON web token could not be decoded" });
            }
            if (parts[3] !== installation) {
                return json(404, { message: "Not Found" });
            }
            const names = reachable.map((each) => each.full_name.split("/")[1]);
            if (body.repositories?.some((name) => !names.includes(name)) === true) {
                return json(422, { message: "repositories not reachable" });
            }
            const granted = (body.repositories ?? names).map((name) => ({ full_name: `acme/${name}` }));
            return json(201, {
                token,
                expires_at: new Date(Date.now() + 3600 * 1000).toISOString(),
                repositories: granted,
            });
        }
        if (authorization !== `token ${token}`) {
            return json(401, { message: "Bad credentials" });
        }
        if (path === "/installation/repositories") {
            return json(200, { total_count: reachable.length, repositories: reachable });
        }
        if (path === "/repos/acme/shop") {
            return json(200, { default_branch: "main" });
        }
        const treePrefix = "/repos/acme/shop/git/trees/";
        if (path.startsWith(treePrefix)) {
            if (url.searchParams.has("recursive")) {
                return json(200, { sha: "all", truncated: true, tree: [] });
            }
            const sha = decodeURIComponent(path.slice(treePrefix.length));
            const entries = trees.get(sha === "main" ? "root" : sha);
            return entries === undefined
                ? json(404, { message: "Not Found" })
                : json(200, { sha, truncated: false, tree: entries });
        }
        if (path.startsWith("/repos/acme/shop/contents/")) {
            const content = files[url.searchParams.get("ref") ?? ""];
            return content === undefined
                ? json(404, { message: "No commit found" })
                : new Response(content, { status: 200, headers: { "content-type": "text/plain" } });
        }
        return json(404, { message: "Not Found" });
    };

    const fetchOf: FetchLike = (input, init) => {
        const url = new URL(input instanceof Request ? input.url : input.toString());
        const method = init?.method ?? "GET";
        const authorization = new Headers(init?.headers).get("authorization") ?? "";
        const body: { repositories?: string[] } =
            typeof init?.body === "string" ? (JSON.parse(init.body) as { repositories?: string[] }) : {};
        seen.push({ method, path: url.pathname, search: url.search, authorization, body });
        return Promise.resolve(answer(method, url, authorization, body));
    };
    return { seen, fetch: fetchOf, token };
};

const connectionWith = (changes: { appId?: string; privateKey?: string; installation?: string } = {}) =>
    new CodeHostConnection({
        kind: CodeHostKind.make("github"),
        installation: changes.installation ?? installation,
        appId: changes.appId ?? appId,
        privateKey: Redacted.make(changes.privateKey ?? appPem),
    });

/** Runs an action through the live registry, the way every other layer reaches GitHub. */
const act = <A, E>(fetchFrom: FetchLike, action: (provider: CodeHostProvider) => Effect.Effect<A, E>) =>
    Effect.runPromise(
        Effect.gen(function* () {
            const hosts = yield* CodeHosts;
            return yield* action(yield* hosts.provider("github"));
        }).pipe(Effect.provide(CodeHosts.layerFor({ fetch: fetchFrom }))),
    );

const failure = async (effect: Promise<unknown>) => {
    try {
        await effect;
    } catch (error) {
        return error;
    }
    return undefined;
};

describe("the GitHub App provider", () => {
    it("passes a valid App id, installation and private key", async () => {
        const fake = github();

        await act(fake.fetch, (provider) => provider.verify(connectionWith()));

        expect(fake.seen.filter((each) => each.path.endsWith("/access_tokens"))).toHaveLength(1);
    });

    it("names the App id and the private key together when GitHub answers both wrongs the same way", async () => {
        const fake = github();

        const wrongAppId = await failure(
            act(fake.fetch, (provider) => provider.verify(connectionWith({ appId: "9999" }))),
        );
        const wrongKey = await failure(
            act(fake.fetch, (provider) =>
                provider.verify(connectionWith({ privateKey: pemOf(strangerKeys.privateKey) })),
            ),
        );

        for (const error of [wrongAppId, wrongKey]) {
            expect(error).toBeInstanceOf(CodeHostUnavailable);
            expect((error as CodeHostUnavailable).fix).toContain("App id");
            expect((error as CodeHostUnavailable).fix).toContain("private key");
        }
    });

    it("says the private key is wrong, and not the App id, when it is not a key", async () => {
        const fake = github();

        const error = await failure(
            act(fake.fetch, (provider) => provider.verify(connectionWith({ privateKey: "not a pem file" }))),
        );

        expect(error).toBeInstanceOf(CodeHostUnavailable);
        expect((error as CodeHostUnavailable).fix).toContain("private key");
        expect((error as CodeHostUnavailable).fix).not.toContain("App id");
        expect(fake.seen).toHaveLength(0);
    });

    it("says the installation is wrong, and not the key, when GitHub has no such installation", async () => {
        const fake = github();

        const error = await failure(
            act(fake.fetch, (provider) => provider.verify(connectionWith({ installation: "1" }))),
        );

        expect(error).toBeInstanceOf(CodeHostUnavailable);
        expect((error as CodeHostUnavailable).fix).toContain("installation");
        expect((error as CodeHostUnavailable).fix).not.toContain("private key");
    });

    it("lists exactly the three repositories the installation reaches", async () => {
        const fake = github();

        const repositories = await act(fake.fetch, (provider) => provider.listRepositories(connectionWith()));

        expect(repositories.map((each) => each.id)).toEqual(["acme/shop", "acme/docs", "acme/infra"]);
    });

    it("lists one folder level of a 100,000-file repository within 2 seconds", async () => {
        const fake = github();
        const startedAt = performance.now();

        const level = await act(fake.fetch, (provider) =>
            provider.listFolder(connectionWith(), "acme/shop", "src/dir7"),
        );

        expect(performance.now() - startedAt).toBeLessThan(2000);
        expect(level).toHaveLength(1000);
        expect(level[0]?.path).toBe("src/dir7/file-0.ts");
        expect(level.every((each) => each.type === "file")).toBe(true);
        // Never the whole tree: that is what makes the answer cost the folder, not the repository.
        expect(fake.seen.some((each) => each.search.includes("recursive"))).toBe(false);
    });

    it("tells a folder that is not on the branch apart from a repository the installation does not reach", async () => {
        const fake = github();

        const folder = await failure(
            act(fake.fetch, (provider) => provider.listFolder(connectionWith(), "acme/shop", "src/no-such-folder")),
        );
        const repository = await failure(
            act(fake.fetch, (provider) => provider.listFolder(connectionWith(), "acme/no-such-repository", "")),
        );

        expect(folder).toMatchObject({ _tag: "CodeHostNotFound", path: "src/no-such-folder" });
        expect(repository).toMatchObject({ _tag: "CodeHostNotFound", repository: "acme/no-such-repository" });
        expect(repository).not.toHaveProperty("path");
    });

    it("returns the content of a file as it was at the commit asked for", async () => {
        const fake = github();

        const [first, second] = await act(fake.fetch, (provider) =>
            Effect.all([
                provider.readFile(connectionWith(), "acme/shop", "src/version.ts", "commit-1"),
                provider.readFile(connectionWith(), "acme/shop", "src/version.ts", "commit-2"),
            ]),
        );

        expect(first.content).toBe("export const version = 1;\n");
        expect(first.commit).toBe("commit-1");
        expect(second.content).toBe("export const version = 2;\n");
    });

    it("mints a clone credential that expires within an hour and reaches only the installation's repositories", async () => {
        const fake = github();

        const credential = await act(fake.fetch, (provider) =>
            provider.mintCloneCredential(connectionWith(), ["acme/shop"]),
        );
        const outside = await failure(
            act(fake.fetch, (provider) => provider.mintCloneCredential(connectionWith(), ["acme/elsewhere"])),
        );

        expect(credential.expiresInSeconds).toBeGreaterThan(0);
        expect(credential.expiresInSeconds).toBeLessThanOrEqual(3600);
        expect(Redacted.value(credential.token)).toBe(fake.token);
        expect(credential.cloneUrls).toEqual(["https://github.com/acme/shop.git"]);
        expect(fake.seen[0]?.body).toEqual({
            permissions: { contents: "read", metadata: "read" },
            repositories: ["shop"],
        });
        expect(outside).toBeInstanceOf(CodeHostNotFound);
    });

    it("mints one credential for several repositories, in one request, and none when one of them is out of reach", async () => {
        const fake = github();

        const credential = await act(fake.fetch, (provider) =>
            provider.mintCloneCredential(connectionWith(), ["acme/shop", "acme/docs"]),
        );
        const partlyOutside = await failure(
            act(fake.fetch, (provider) =>
                provider.mintCloneCredential(connectionWith(), ["acme/shop", "acme/elsewhere"]),
            ),
        );

        expect(credential.cloneUrls).toEqual(["https://github.com/acme/shop.git", "https://github.com/acme/docs.git"]);
        expect(fake.seen[0]?.body).toEqual({
            permissions: { contents: "read", metadata: "read" },
            repositories: ["shop", "docs"],
        });
        expect(partlyOutside).toBeInstanceOf(CodeHostNotFound);
    });

    it("does not mint a clone credential for another owner's repository whose name the installation reaches", async () => {
        const fake = github();

        const error = await failure(
            act(fake.fetch, (provider) => provider.mintCloneCredential(connectionWith(), ["other-owner/shop"])),
        );

        expect(error).toBeInstanceOf(CodeHostNotFound);
    });

    it("lists each step to register and install the App and says where to uninstall", async () => {
        const fake = github();

        const { guide, uninstall } = await act(fake.fetch, (provider) =>
            Effect.gen(function* () {
                return { guide: yield* provider.guideRegistration, uninstall: yield* provider.uninstallGuide };
            }),
        );

        const register = guide.steps.findIndex((step) => step.includes("New GitHub App"));
        const install = guide.steps.findIndex((step) => step.includes("Install App"));
        expect(register).toBeGreaterThanOrEqual(0);
        expect(install).toBeGreaterThan(register);
        expect(guide.steps.some((step) => step.toLowerCase().includes("private key"))).toBe(true);
        expect(guide.steps.some((step) => step.toLowerCase().includes("installation id"))).toBe(true);
        expect(uninstall.instruction).toContain("Uninstall");
        expect(uninstall.url.startsWith("https://github.com/")).toBe(true);
        expect(fake.seen).toHaveLength(0);
    });
});
