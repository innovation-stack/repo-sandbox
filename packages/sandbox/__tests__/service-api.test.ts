import { labelsOf } from "@repo-sandbox/azure/tag-rules";
import { AllowedHost, Sandbox } from "@repo-sandbox/domain/sandbox/model";
import { OrganizationId } from "@repo-sandbox/domain/organization/model";
import { Effect, Exit, Option, Redacted } from "effect";
import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ServiceAnswer, ServiceHttp, ServiceRequest } from "../src/providers/azure-sandbox-service";
import type { SandboxProvider, SandboxRequest } from "../src/sandbox";
import { azureSandboxesFrom } from "../src/azure-sandboxes";
import { SandboxesAt } from "../src/sandboxes-at";
import { answerOf, recorded, type Recorded } from "../src/testing/recorded";
import { standInService } from "../src/testing/stand-in-service";
import { useSandbox } from "../src/use-sandbox";

// The sandbox layer through its door, `SandboxesAt`, against the answers in `src/testing/recorded/`, copied from the service's recordings.

const group =
    "/subscriptions/0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b/resourceGroups/rg-acme/providers/Microsoft.App/sandboxGroups/sg-acme";
const organizationId = OrganizationId.make("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b");
const ofRun = { project: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a02", run: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a01" };
const labels = labelsOf({ ...ofRun, organization: organizationId });
const modelKey = AllowedHost.make({
    host: "models.example.com",
    path: "/v1/messages",
    methods: ["POST"],
    header: { name: "x-api-key", secret: "run-1-model" },
});
const searchKey = AllowedHost.make({
    host: "search.example.com",
    path: "/v2/query",
    methods: ["GET"],
    header: { name: "authorization", secret: "run-1-search" },
});
const asked: SandboxRequest = {
    sandbox: Sandbox.make({
        organizationId,
        cpuCores: 2,
        memoryGib: 4,
        diskGib: 10,
        hosts: [],
    }),
    diskImage: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a77",
};

/** What a test's service answers in place of the stand-in: an answer, a thrown error, or nothing to let the stand-in answer. */
type Override = (request: ServiceRequest) => ServiceAnswer | Error | undefined;

/**
 * The door over a stand-in of the service, with some calls answered by the test instead.
 * @param override the calls the test answers itself
 * @returns the stand-in, every request sent, and the group opened through the door
 */
const serviceWith = (override: Override = () => undefined) => {
    const standIn = standInService();
    const sent: ServiceRequest[] = [];
    const http: ServiceHttp = (request) => {
        sent.push(request);
        const own = override(request);
        return own === undefined
            ? standIn.http(request)
            : own instanceof Error
              ? Promise.reject(own)
              : Promise.resolve(own);
    };
    return { standIn, sent, open: openWith(http) };
};

/**
 * Opens the group through the door, sending every call through `http`.
 * @param http how a request is sent
 * @returns the group's provider
 */
const openWith = (http: ServiceHttp) =>
    Effect.gen(function* () {
        return yield* (yield* SandboxesAt).open(group, new Date(0));
    }).pipe(Effect.provide(azureSandboxesFrom(Option.none(), () => http)));

const pathOf = (request: ServiceRequest) => new URL(request.url).pathname;
const isCreate = (request: ServiceRequest) => request.method === "POST" && pathOf(request).endsWith("/sandboxes");
const isCommand = (request: ServiceRequest) => pathOf(request).endsWith("/executeShellCommand");
const isFileWrite = (request: ServiceRequest) => request.method === "POST" && pathOf(request).endsWith("/files");

/**
 * Opens the group, makes a sandbox and runs one command in it.
 * @param provider the group's provider
 * @returns how the command call ended
 */
const madeAndRun = (provider: Effect.Effect<SandboxProvider, unknown>) =>
    Effect.runPromiseExit(
        provider.pipe(
            Effect.flatMap((sandboxes) =>
                sandboxes.create(asked, labels).pipe(Effect.flatMap((made) => sandboxes.run(made, ["make", "build"]))),
            ),
        ),
    );

describe("a command in a sandbox", () => {
    it("is reported still running, and not as failed, when it runs past the service's 600 seconds", async () => {
        const { sent, open } = serviceWith((request) =>
            isCommand(request) ? answerOf(recorded("exec/held-past-600s")) : undefined,
        );

        const ended = await madeAndRun(open);

        expect(ended).toEqual(Exit.succeed({ state: "still running" }));
        expect(sent.find(isCommand)?.timeoutMillis).toBeGreaterThan(600 * 1000);
    });

    it("is refused, saying so, when its output passes 1 MiB", async () => {
        const { open } = serviceWith((request) =>
            isCommand(request) ? answerOf(recorded("exec/output-over-1MiB@2026-09-01-preview")) : undefined,
        );

        const ended = await madeAndRun(open);

        const failure = Exit.isFailure(ended) ? Option.getOrUndefined(Exit.findErrorOption(ended)) : undefined;
        expect(failure).toMatchObject({ _tag: "ResponseTooLarge", limitBytes: 1024 * 1024 });
        expect(String((failure as { message?: unknown } | undefined)?.message)).toContain("not relied on");
    });
});

describe("a file written into a sandbox", () => {
    it("is refused before anything is sent when it is larger than 1 GB", async () => {
        const { sent, open } = serviceWith();
        // A file's size is all the layer may look at before it refuses: no gigabyte is held in memory for it.
        const larger = Object.defineProperty(new Uint8Array(1), "byteLength", { value: 1024 * 1024 * 1024 + 1 });

        const ended = await Effect.runPromiseExit(
            open.pipe(
                Effect.flatMap((sandboxes) =>
                    sandboxes
                        .create(asked, labels)
                        .pipe(Effect.flatMap((made) => sandboxes.writeFile(made, "/work/big.bin", larger))),
                ),
            ),
        );

        expect(Exit.isFailure(ended) ? Option.getOrUndefined(Exit.findErrorOption(ended)) : undefined).toMatchObject({
            _tag: "FileTooLarge",
        });
        expect(sent.filter(isFileWrite)).toEqual([]);
    });
});

describe("a sandbox made for a run", () => {
    it("is still there when the call that made it has ended, whether its work succeeded or failed", async () => {
        const { standIn, sent, open } = serviceWith();
        const sandboxes = await Effect.runPromise(open);

        await Effect.runPromiseExit(
            useSandbox(sandboxes, asked, { ...ofRun, run: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a31" }, () =>
                Effect.succeed("done"),
            ),
        );
        await Effect.runPromiseExit(
            useSandbox(sandboxes, asked, { ...ofRun, run: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a32" }, () =>
                Effect.fail("the work failed"),
            ),
        );

        expect(standIn.sandboxes.size).toBe(2);
        expect(
            sent.filter((request) => request.method === "DELETE" && pathOf(request).includes("/sandboxes/")),
        ).toEqual([]);
    });

    it("is made from its image with its size, network connection, labels and mount, and a mount past 90 seconds ends with a named reason", async () => {
        const mounting: SandboxRequest = {
            ...asked,
            network: "vc-centralindia",
            mount: { volume: "store-acme", folder: "/mnt/store" },
        };
        const made = serviceWith();
        await Effect.runPromiseExit(made.open.pipe(Effect.flatMap((sandboxes) => sandboxes.create(mounting, labels))));

        expect(made.sent.find(isCreate)?.body).toMatchObject({
            sourcesRef: { diskImage: { id: mounting.diskImage } },
            resources: { cpu: "2000m", memory: "4096Mi", disk: "10240Mi" },
            vnetConnectionName: "vc-centralindia",
            labels,
            volumes: [{ volumeName: "store-acme", mountpoint: "/mnt/store" }],
        });

        const hung = serviceWith((request) =>
            isCreate(request) ? Object.assign(new Error("aborted"), { name: "TimeoutError" }) : undefined,
        );
        const ended = await Effect.runPromiseExit(
            hung.open.pipe(Effect.flatMap((sandboxes) => sandboxes.create(mounting, labels))),
        );

        expect(hung.sent.find(isCreate)?.timeoutMillis).toBe(90 * 1000);
        const failure = Exit.isFailure(ended) ? Option.getOrUndefined(Exit.findErrorOption(ended)) : undefined;
        expect(failure).toMatchObject({ _tag: "MountTimedOut", limitSeconds: 90 });
        expect(String((failure as { message?: unknown } | undefined)?.message)).toContain("90 seconds");
    });

    it("is created with its egress policy set, one transform rule per key naming the exact host, path and method, and a key with no path is refused", async () => {
        const keyed: SandboxRequest = {
            ...asked,
            sandbox: Sandbox.make({
                organizationId,
                cpuCores: 2,
                memoryGib: 4,
                diskGib: 10,
                hosts: [...asked.sandbox.hosts, modelKey, searchKey],
            }),
        };
        const { sent, open } = serviceWith();
        const sandboxes = await Effect.runPromise(open);

        await Effect.runPromiseExit(
            useSandbox(sandboxes, keyed, ofRun, () => Effect.void, undefined, [
                { name: "run-1-model", value: Redacted.make("model-key-value") },
                { name: "run-1-search", value: Redacted.make("search-key-value") },
            ]),
        );

        const create = sent.findIndex(isCreate);
        const rules = (
            sent[create]?.body as {
                egressPolicy: {
                    defaultAction: string;
                    rules: {
                        match: { host: string; path?: string; methods: string[] };
                        action: { type: string; headers?: { valueRef: { secretRef: { secretId: string } } }[] };
                    }[];
                };
            }
        ).egressPolicy;
        expect(rules.defaultAction).toBe("Allow");
        expect(
            rules.rules
                .filter((rule) => rule.action.type === "Transform")
                .map((rule) => [
                    rule.match.host,
                    rule.match.path,
                    rule.match.methods,
                    rule.action.headers?.map((header) => header.valueRef.secretRef.secretId),
                ]),
        ).toEqual([
            ["models.example.com", "/v1/messages", ["POST"], ["run-1-model"]],
            ["search.example.com", "/v2/query", ["GET"], ["run-1-search"]],
        ]);
        expect(sent.slice(create + 1).filter((request) => request.method === "PUT")).toEqual([]);

        // A key that names no path would reach every path of its host, so no rule can be made without one.
        expect(() =>
            AllowedHost.make({
                host: "api.github.com",
                methods: ["GET"],
                header: { name: "authorization", secret: "run-1-github" },
            } as never),
        ).toThrow();
    });
});

describe("a refusal the service gives with nothing in it", () => {
    it("names the version, route and token audience the call was set up with, and is not an empty failure", async () => {
        const silent = recorded("errors/401-invalid-token");
        const { sent, open } = serviceWith((request) => (isCommand(request) ? answerOf(silent) : undefined));
        // The audience the data plane's token is for, as the recordings of its accepted calls name it.
        const audience = /audience (\S+)\)/.exec(
            (recorded("exec/held-past-600s").request as { auth?: string }).auth ?? "",
        )?.[1];

        const ended = await madeAndRun(open);

        const command = sent.find(isCommand);
        const failure = Exit.isFailure(ended) ? Option.getOrUndefined(Exit.findErrorOption(ended)) : undefined;
        const message = String((failure as { message?: unknown } | undefined)?.message);
        expect(silent.response.status).toBe(401);
        expect(failure).toMatchObject({ _tag: "SandboxUnavailable", status: 401 });
        expect(message).toContain(new URL(command?.url ?? "").searchParams.get("api-version") ?? "no version sent");
        expect(message).toContain("executeShellCommand");
        expect(message).toContain(audience ?? "no audience recorded");
    });
});

describe("every operation of the sandbox layer", () => {
    /** The route of a call: its plane, method and path past the group, with each id as `{id}`, and its version. */
    const routeOf = (management: boolean, method: string, path: string, version: string) => {
        const [, tail = ""] = /\/sandboxGroups\/[^/]+(.*)$/.exec(path) ?? [];
        const parts = tail.split("/").filter((part) => part !== "");
        const named = parts.map((part, at) => (at === 1 ? "{id}" : part));
        return `${management ? "management" : "sandboxes"} ${method} /${named.join("/")} ${version}`;
    };
    const recordings = readdirSync(new URL("../src/testing/recorded", import.meta.url), { recursive: true })
        .map(String)
        .filter((file) => file.endsWith(".json"))
        .map((file) => recorded(file.replace(/\.json$/, "")))
        .filter((call) => call.response.status >= 200 && call.response.status < 300)
        // The shortest answer of a route first: an ordinary one, before one cut off or refused in its body.
        .toSorted((one, other) => JSON.stringify(one).length - JSON.stringify(other).length);
    const recordedRoute = (call: Recorded) =>
        routeOf(
            call.request.path.includes("/providers/"),
            call.request.method,
            call.request.path,
            call.request.query["api-version"] ?? "",
        );

    it("is answered by a real answer of the service recorded for the same route and version", async () => {
        const unrecorded: string[] = [];
        const answered = new Set<string>();
        const http: ServiceHttp = (request) => {
            const url = new URL(request.url);
            const route = routeOf(
                request.plane === "management",
                request.method,
                url.pathname,
                url.searchParams.get("api-version") ?? "",
            );
            const call = recordings.find((each) => recordedRoute(each) === route);
            if (call === undefined) {
                unrecorded.push(route);
                return Promise.resolve({
                    status: 400,
                    headers: new Headers(),
                    body: new Uint8Array(),
                    truncated: false,
                });
            }
            answered.add(route);
            if (request.plane === "management") {
                return Promise.resolve(
                    answerOf(call, undefined, {
                        "https://<DATA_PLANE_HOST>": "https://management.centralindia.azuredevcompute.io",
                    }),
                );
            }
            if (isCreate(request)) {
                // The recorded answer to a create, holding what this create asked, as the service reads a sandbox back.
                const sentBody = request.body as {
                    labels: unknown;
                    sourcesRef: { diskImage: { id: string } };
                    resources: unknown;
                    egressPolicy: object;
                };
                const policy = { ...sentBody.egressPolicy, hostRules: [], enforcementMode: "Enforced" };
                return Promise.resolve(
                    answerOf(call, {
                        ...(call.response.body as object),
                        labels: sentBody.labels,
                        sourcesRef: { diskImage: { id: sentBody.sourcesRef.diskImage.id, isPublic: false } },
                        resources: sentBody.resources,
                        egressPolicy: { http: policy, ...policy },
                    }),
                );
            }
            return Promise.resolve(answerOf(call));
        };

        const ended = await Effect.runPromiseExit(
            Effect.gen(function* () {
                const sandboxes = yield* openWith(http);
                yield* sandboxes.putSecret({ name: "run-1-model", value: Redacted.make("model-key-value") });
                const made = yield* sandboxes.create(asked, labels);
                yield* sandboxes.run(made, ["echo", "hello"]);
                yield* sandboxes.writeFile(made, "/work/hello.txt", new TextEncoder().encode("hello\n"));
                yield* sandboxes.readFile(made, "/work/hello.txt");
                yield* sandboxes.listFolder(made, "/work");
                yield* sandboxes.delete(made);
                yield* sandboxes.deleteSecret("run-1-model");
            }),
        );

        expect(unrecorded).toEqual([]);
        expect(Exit.isSuccess(ended)).toBe(true);
        expect(answered.size).toBe(9);
    });
});
