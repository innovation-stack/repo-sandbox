import { createVerify, generateKeyPairSync, type KeyObject } from "node:crypto";

// A stand-in for GitHub's REST API that a test steers: it accepts the App's signed token for one key only, serves a
// host with more than 100 repositories and a repository of 100,000 files, and can answer busy, refuse, cut a level
// short, or go away. A request for the whole tree (`recursive`) is answered with all 100,000+ entries after 2.5 seconds. It listens on a free local port and records every request, so a test can see what was sent.

/** How the host answers every request after the token is minted. */
type Behaviour =
    /** Answers as GitHub does. */
    | "normal"
    /** Answers `429` with `retry-after: 7` to every request, the mint included. */
    | "busy"
    /** Mints a token, then answers `403` to every other request. */
    | "refusing"
    /** Answers every tree with `truncated: true`, leaving out the `src` folder of the root as a cut-short listing does. */
    | "cut-short"
    /** Answers `409` to every tree, as GitHub does for a repository with no commit. */
    | "empty"
    /** Answers `403` to the mint of a token, as GitHub does for an installation a person suspended. */
    | "suspended"
    /** Answers `404` to the mint of a token, as GitHub does for an installation that was uninstalled. */
    | "uninstalled";

/** One request the host received. */
type Seen = { readonly method: string; readonly path: string; readonly search: string };

/** The test code host a test starts. */
export type TestCodeHost = {
    /** The address to give the layer as its API root. */
    readonly url: string;
    readonly appId: string;
    readonly installation: string;
    /** The one private key the host accepts, as PEM text. */
    readonly privateKey: string;
    /** A key of another App, as PEM text: the host refuses it. */
    readonly otherPrivateKey: string;
    /** Every repository the installation reaches: `acme/shop`, then 125 services and 24 docs repositories. */
    readonly repositories: readonly string[];
    /** Every request received so far, in order. */
    readonly requests: () => readonly Seen[];
    /** Changes how the host answers from now on. */
    readonly behave: (behaviour: Behaviour) => void;
    /** Stops listening, so the host is unreachable. */
    readonly stop: () => Promise<void>;
};

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

const pemOf = (key: KeyObject) => key.export({ type: "pkcs8", format: "pem" });

const installationToken = "ghs_test_installation_token";
const defaultBranch = "main";
const files = 1000;
const folders = 100;
const depth = 11;

type Entry = { path: string; type: string; sha: string };

/**
 * The tree behind a sha, one level, made when asked: `root` holds `src`, `deep` and `README.md`; `src` holds 100 folders
 * of 1,000 files, which is 100,000 files; `deep` runs 11 levels down to one file.
 * @param sha a tree's sha, or a branch's name for its root
 * @returns the level's entries, or undefined when there is no such tree
 */
const treeOf = (sha: string): Entry[] | undefined => {
    if (sha === "root" || sha === defaultBranch) {
        return [
            { path: "src", type: "tree", sha: "t-src" },
            { path: "deep", type: "tree", sha: "t-deep-1" },
            { path: "README.md", type: "blob", sha: "b-readme" },
        ];
    }
    if (sha === "t-src") {
        return Array.from({ length: folders }, (_unused, index) => ({
            path: `dir${String(index)}`,
            type: "tree",
            sha: `t-dir${String(index)}`,
        }));
    }
    const folder = /^t-dir(\d+)$/.exec(sha)?.[1];
    if (folder !== undefined && Number(folder) < folders) {
        return Array.from({ length: files }, (_unused, index) => ({
            path: `file-${String(index)}.ts`,
            type: "blob",
            sha: `b-${folder}-${String(index)}`,
        }));
    }
    const level = Number(/^t-deep-(\d+)$/.exec(sha)?.[1]);
    if (level >= 1 && level < depth) {
        return [{ path: `level${String(level + 1)}`, type: "tree", sha: `t-deep-${String(level + 1)}` }];
    }
    return level === depth ? [{ path: "leaf.txt", type: "blob", sha: "b-leaf" }] : undefined;
};

/**
 * Every entry of the repository below the root, as a whole-tree request gets them.
 * @returns each file and folder at its full path
 */
const wholeTree = (): Entry[] => {
    const all: Entry[] = [];
    const walk = (sha: string, prefix: string) => {
        for (const entry of treeOf(sha) ?? []) {
            all.push({ ...entry, path: `${prefix}${entry.path}` });
            if (entry.type === "tree") {
                walk(entry.sha, `${prefix}${entry.path}/`);
            }
        }
    };
    walk("root", "");
    return all;
};

/**
 * Starts a test code host.
 * @returns the host, ready to answer
 */
export const startTestCodeHost = (): TestCodeHost => {
    const appId = "1001";
    const installation = "4242";
    const app = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const repositories = [
        "acme/shop",
        ...Array.from({ length: 125 }, (_unused, index) => `acme/service-${String(index + 1).padStart(3, "0")}`),
        ...Array.from({ length: 24 }, (_unused, index) => `acme/docs-${String(index + 1).padStart(2, "0")}`),
    ];
    const seen: Seen[] = [];
    let behaviour: Behaviour = "normal";

    const signedByApp = (authorization: string) => {
        const [header = "", payload = "", signature = ""] = authorization.replace(/^bearer /i, "").split(".");
        if (signature === "") {
            return false;
        }
        const claims = JSON.parse(Buffer.from(payload, "base64url").toString()) as { iss?: string };
        return (
            claims.iss === appId &&
            createVerify("RSA-SHA256").update(`${header}.${payload}`).verify(app.publicKey, signature, "base64url")
        );
    };

    const answer = (method: string, url: URL, authorization: string, body: { repositories?: string[] }) => {
        const path = url.pathname;
        const parts = path.split("/");
        if (behaviour === "busy") {
            return json(429, { message: "You have exceeded a secondary rate limit" }, { "retry-after": "7" });
        }
        if (method === "POST" && parts[1] === "app" && parts[2] === "installations" && parts[4] === "access_tokens") {
            if (behaviour === "suspended") {
                return json(403, { message: "This installation has been suspended" });
            }
            if (behaviour === "uninstalled") {
                return json(404, { message: "Not Found" });
            }
            if (!signedByApp(authorization)) {
                return json(401, { message: "A JSON web token could not be decoded" });
            }
            if (parts[3] !== installation) {
                return json(404, { message: "Not Found" });
            }
            const names = repositories.map((each) => each.split("/")[1]);
            if (body.repositories?.some((name) => !names.includes(name)) === true) {
                return json(422, { message: "repositories not reachable" });
            }
            const granted = (body.repositories ?? names).map((name) => ({ full_name: `acme/${name ?? ""}` }));
            return json(201, {
                token: installationToken,
                expires_at: new Date(Date.now() + 3600 * 1000).toISOString(),
                repositories: granted,
            });
        }
        if (authorization !== `token ${installationToken}`) {
            return json(401, { message: "Bad credentials" });
        }
        if (behaviour === "refusing") {
            return json(403, { message: "Resource not accessible by integration" });
        }
        if (path === "/installation/repositories") {
            const size = Number(url.searchParams.get("per_page") ?? 30);
            const start = (Number(url.searchParams.get("page") ?? 1) - 1) * size;
            return json(200, {
                total_count: repositories.length,
                repositories: repositories
                    .slice(start, start + size)
                    .map((full_name) => ({ full_name, default_branch: defaultBranch })),
            });
        }
        const repository = /^\/repos\/(acme\/[^/]+)(\/.*)?$/.exec(path);
        if (repository?.[1] === undefined || !repositories.includes(repository[1])) {
            return json(404, { message: "Not Found" });
        }
        const rest = repository[2] ?? "";
        if (rest === "") {
            return json(200, { default_branch: defaultBranch });
        }
        const treePrefix = "/git/trees/";
        if (rest.startsWith(treePrefix)) {
            const sha = decodeURIComponent(rest.slice(treePrefix.length));
            if (behaviour === "empty") {
                return json(409, { message: "Git Repository is empty." });
            }
            const entries = treeOf(sha);
            if (entries === undefined) {
                return json(404, { message: "Not Found" });
            }
            if (url.searchParams.has("recursive")) {
                return new Promise<Response>((resolve) => {
                    setTimeout(() => {
                        resolve(json(200, { sha, truncated: false, tree: wholeTree() }));
                    }, 2500);
                });
            }
            const cutShort = behaviour === "cut-short";
            return json(200, {
                sha,
                truncated: cutShort,
                tree: cutShort ? entries.filter((entry) => entry.path !== "src") : entries,
            });
        }
        if (rest === "/contents/README.md") {
            return new Response("# Shop\n", { status: 200, headers: { "content-type": "text/plain" } });
        }
        return json(404, { message: "Not Found" });
    };

    const server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        async fetch(request) {
            const url = new URL(request.url);
            seen.push({ method: request.method, path: url.pathname, search: url.search });
            const text = await request.text();
            const body = text === "" ? {} : (JSON.parse(text) as { repositories?: string[] });
            return answer(request.method, url, request.headers.get("authorization") ?? "", body);
        },
    });

    return {
        url: `http://127.0.0.1:${String(server.port)}`,
        appId,
        installation,
        privateKey: pemOf(app.privateKey),
        otherPrivateKey: pemOf(other.privateKey),
        repositories,
        requests: () => [...seen],
        behave: (next) => {
            behaviour = next;
        },
        stop: () => server.stop(true),
    };
};
