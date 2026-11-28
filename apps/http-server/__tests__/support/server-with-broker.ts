import { createServer, type IncomingMessage, type Server } from "node:http";
import { startServerWithSettings, type StartedServer } from "./server-with-settings";

/** What the stand-in broker answers when asked to check a connection. */
type CheckAnswer = "accepted" | "refused" | "busy";

/** What the stand-in broker answers when asked which repositories the installation reaches: them, or why it cannot. */
type RepositoriesAnswer =
    | { readonly repositories: readonly { readonly name: string; readonly defaultBranch: string }[] }
    | "refused"
    | "busy"
    | "gone";

/** What the stand-in broker answers when asked to list one folder: its entries, with their paths from the repository's root, or why it cannot. */
type FolderAnswer =
    | { readonly entries: readonly { readonly path: string; readonly type: "file" | "folder" }[] }
    | "refused"
    | "busy"
    | "truncated"
    | "gone"
    | "missing";

/** A broker stood in for by a small server: it answers the broker contract and notes the calls the tests read. */
type StandInBroker = {
    readonly url: string;
    /** Sets what the next checks answer. */
    readonly answerChecks: (answer: CheckAnswer) => void;
    /** Sets what the next reads of the repositories answer. */
    readonly answerRepositories: (answer: RepositoriesAnswer) => void;
    /** Sets what the next reads of a folder answer. */
    readonly answerFolder: (answer: FolderAnswer) => void;
    /**
     * Sets what the next removals of a key answer: removed, failed for a passing reason as when the secret store cannot
     * be reached, or refused in a way only a person can fix.
     */
    readonly answerKeyRemovals: (answer: "removed" | "failed" | "refused") => void;
    /** The calls made so far, in order, as `<method> <path>` with no query and no body. */
    readonly calls: () => readonly string[];
    readonly stop: () => Promise<void>;
};

/** A server under test and the stand-in broker it calls. */
export type ServerWithBroker = StartedServer & { readonly broker: StandInBroker };

const drain = (request: IncomingMessage) =>
    new Promise<void>((resolve) => {
        request.on("data", () => undefined);
        request.on("end", resolve);
    });

/**
 * Starts a stand-in for the broker on a port of its own. It answers the contract's calls the server makes: a key saved
 * and a key removed with 204 (or 503 when told to fail the removals, with the reason forbidden when told to refuse them), a connection checked with the account, or
 * with 503 and a reason when told to refuse or be busy, the repositories listed as told, or with 503 and the reason
 * refused, busy or gone, and one folder listed as told, or with 503 and the reason refused, busy or truncated, or
 * with 404 for a folder that is not there.
 * @returns the stand-in
 */
const startStandInBroker = async (): Promise<{ broker: StandInBroker; server: Server }> => {
    const made: string[] = [];
    let check: CheckAnswer = "accepted";
    let repositories: RepositoriesAnswer = { repositories: [] };
    let folder: FolderAnswer = { entries: [] };
    let removal: "removed" | "failed" | "refused" = "removed";
    const server = createServer((request, response) => {
        const path = (request.url ?? "").split("?")[0] ?? "";
        const method = request.method ?? "";
        made.push(`${method} ${path}`);
        void drain(request).then(() => {
            if (method === "GET" && path.endsWith("/connection")) {
                if (check === "accepted") {
                    response.writeHead(200, { "content-type": "application/json" });
                    response.end(JSON.stringify({ account: "acme" }));
                } else {
                    response.writeHead(503, { "content-type": "application/json" });
                    response.end(JSON.stringify({ code: "CODE_HOST_UNAVAILABLE", reason: check }));
                }
            } else if (method === "GET" && path.endsWith("/repositories")) {
                if (typeof repositories === "string") {
                    response.writeHead(503, { "content-type": "application/json" });
                    response.end(JSON.stringify({ code: "CODE_HOST_UNAVAILABLE", reason: repositories }));
                } else {
                    response.writeHead(200, { "content-type": "application/json" });
                    response.end(
                        JSON.stringify({
                            repositories: repositories.repositories.map(({ name, defaultBranch }, index) => ({
                                id: String(index + 1),
                                name,
                                defaultBranch,
                            })),
                        }),
                    );
                }
            } else if (method === "GET" && path.endsWith("/folder")) {
                if (folder === "missing") {
                    response.writeHead(404, { "content-type": "application/json" });
                    response.end(JSON.stringify({ code: "FOLDER_NOT_FOUND" }));
                } else if (typeof folder === "string") {
                    response.writeHead(503, { "content-type": "application/json" });
                    response.end(JSON.stringify({ code: "CODE_HOST_UNAVAILABLE", reason: folder }));
                } else {
                    response.writeHead(200, { "content-type": "application/json" });
                    response.end(JSON.stringify({ entries: folder.entries }));
                }
            } else if (method === "DELETE" && path.endsWith("/key") && removal === "failed") {
                response.writeHead(503, { "content-type": "application/json" });
                response.end(JSON.stringify({ code: "SECRET_STORE_UNAVAILABLE" }));
            } else if (method === "DELETE" && path.endsWith("/key") && removal === "refused") {
                response.writeHead(503, { "content-type": "application/json" });
                response.end(JSON.stringify({ code: "SECRET_STORE_UNAVAILABLE", reason: "forbidden" }));
            } else {
                response.writeHead(204);
                response.end();
            }
        });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const port = typeof address === "object" && address !== null ? address.port : 0;
    const broker: StandInBroker = {
        url: `http://127.0.0.1:${String(port)}`,
        answerChecks: (answer) => {
            check = answer;
        },
        answerRepositories: (answer) => {
            repositories = answer;
        },
        answerFolder: (answer) => {
            folder = answer;
        },
        answerKeyRemovals: (answer) => {
            removal = answer;
        },
        calls: () => made,
        stop: () =>
            new Promise<void>((resolve) => {
                server.close(() => {
                    resolve();
                });
            }),
    };
    return { broker, server };
};

/**
 * Starts the server the way the acceptance run does, with `BROKER_URL` set to a stand-in broker, so the calls the
 * server makes to the broker are answered and noted; it shares the database of the server under test.
 * @returns the server's address, the stand-in, and a way to stop both
 */
export const startServerWithBroker = async (): Promise<ServerWithBroker> => {
    const { broker } = await startStandInBroker();
    const started = await startServerWithSettings({ BROKER_URL: broker.url }).catch(async (failure: unknown) => {
        await broker.stop();
        throw failure;
    });
    return {
        url: started.url,
        broker,
        stop: async () => {
            await started.stop();
            await broker.stop();
        },
    };
};
