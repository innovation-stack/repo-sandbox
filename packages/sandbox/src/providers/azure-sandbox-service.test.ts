import { AllowedHost, Sandbox } from "@repo-sandbox/domain/sandbox/model";
import { OrganizationId } from "@repo-sandbox/domain/organization/model";
import { Duration, Effect, Fiber, Redacted } from "effect";
import { TestClock } from "effect/testing";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { labelsOf } from "@repo-sandbox/azure/tag-rules";
import { maxFileWriteBytes, type SandboxProvider, type SandboxRequest } from "../sandbox";
import { answerOf, recorded, type Recorded } from "../testing/recorded";
import {
    isSandboxGroupId,
    openAzureSandboxGroup,
    serviceHttpOf,
    type ServiceAnswer,
    type ServiceHttp,
    type ServiceRequest,
} from "./azure-sandbox-service";

// The provider against the answers recorded from the real service: each operation sends what the recording sent and
// reads what the service answered.

const version = "@2026-09-01-preview";
const group =
    "/subscriptions/0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b/resourceGroups/rg-acme/providers/Microsoft.App/sandboxGroups/sg-acme";
const dataPlane = "https://management.centralindia.azuredevcompute.io";
const organizationId = OrganizationId.make("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b");
const sandboxId = "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a99";
const modelHost = AllowedHost.make({
    host: "llm.example.com",
    path: "/v1/responses",
    methods: ["POST"],
    header: { name: "Authorization", secret: "r-s9-1-1" },
});
const asked: SandboxRequest = {
    sandbox: Sandbox.make({
        organizationId,
        cpuCores: 1,
        memoryGib: 2,
        diskGib: 10,
        hosts: [modelHost],
    }),
    diskImage: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a77",
    network: "vc-centralindia",
    mount: { volume: "store-acme", folder: "/mnt/store" },
};
// The ids a Run's sandbox points at beyond its organization's.
const ofRun = { project: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a2a", run: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a2b" };
const labels = labelsOf({ ...ofRun, organization: organizationId });

const groupAnswer = () =>
    answerOf(recorded("arm-sandbox-group/get@2026-07-01"), undefined, { "https://<DATA_PLANE_HOST>": dataPlane });

/** The recorded create answer around what this create sent: the service reads a sandbox back as it was asked. */
const createdAs = (
    body: unknown,
    change: (record: Record<string, unknown>) => Record<string, unknown> = (same) => same,
) => {
    const call = recorded(`sandbox-create/with-egress-policy-and-secret${version}`);
    const sent = body as {
        labels: Record<string, string>;
        sourcesRef: { diskImage: { id: string } };
        resources: Record<string, string>;
        volumes?: { volumeName: string; mountpoint: string }[];
        egressPolicy: { defaultAction: string; trafficInspection: string; rules: unknown[] };
    };
    const http = { ...sent.egressPolicy, hostRules: [], enforcementMode: "Enforced" };
    return answerOf(
        call,
        change({
            ...(call.response.body as Record<string, unknown>),
            id: sandboxId,
            labels: sent.labels,
            sourcesRef: { diskImage: { id: sent.sourcesRef.diskImage.id, isPublic: false } },
            resources: sent.resources,
            volumes: (sent.volumes ?? []).map((volume) => ({ ...volume, readOnly: false })),
            egressPolicy: { http, ...http },
        }),
    );
};

/** A service that answers the group, then each call by the given rule, and keeps every request. */
const service = (
    answer: (request: ServiceRequest) => ServiceAnswer | Promise<ServiceAnswer>,
    createdAt = new Date(0),
) => {
    const requests: ServiceRequest[] = [];
    const http: ServiceHttp = (request) => {
        requests.push(request);
        return request.plane === "management" ? Promise.resolve(groupAnswer()) : Promise.resolve(answer(request));
    };
    return { requests, open: openAzureSandboxGroup(group, createdAt, http) };
};

const replaying = (call: Recorded, body?: unknown) => service(() => answerOf(call, body));
const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(Effect.exit(effect));
const handle = { id: sandboxId };
const dataCalls = (requests: readonly ServiceRequest[]) => requests.filter((request) => request.plane === "sandboxes");

/** Runs the effect on a test clock moved on by tens of seconds until it ends, and returns how it ended. */
const afterWaits = <A, E>(effect: Effect.Effect<A, E>) =>
    Effect.runPromise(
        Effect.gen(function* () {
            const fiber = yield* Effect.forkChild(Effect.exit(effect));
            for (let step = 0; step < 40; step += 1) {
                yield* Effect.promise(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
                yield* TestClock.adjust(Duration.seconds(10));
            }
            return yield* Fiber.join(fiber);
        }).pipe(Effect.provide(TestClock.layer())),
    );

describe("opening a sandbox group", () => {
    it("reads its data plane from Azure and sends every call there, at the pinned version", async () => {
        const { requests, open } = replaying(recorded(`sandbox-delete/ok${version}`));

        await run(Effect.flatMap(open, (provider) => provider.delete(handle)));

        const [arm, call] = requests;
        expect(arm?.url).toBe(`https://management.azure.com${group}?api-version=2026-07-01`);
        expect(call?.url).toBe(
            `${dataPlane}/subscriptions/0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b/resourceGroups/rg-acme/sandboxGroups/sg-acme/sandboxes/${sandboxId}?api-version=2026-09-01-preview`,
        );
    });

    it("refuses a data plane that is not the service's own host, so no token goes anywhere else", async () => {
        const http: ServiceHttp = () =>
            Promise.resolve(
                answerOf(recorded("arm-sandbox-group/get@2026-07-01"), undefined, {
                    "https://<DATA_PLANE_HOST>": "https://evil.example.com",
                }),
            );

        const exit = await run(openAzureSandboxGroup(group, new Date(0), http));

        expect(exit._tag === "Failure" && JSON.stringify(exit.cause)).toContain("misconfigured");
    });

    it("accepts only a sandbox group's id as a place to send a token", () => {
        expect(isSandboxGroupId(group)).toBe(true);
        expect(isSandboxGroupId("/subscriptions/s/resourceGroups/rg/providers/Microsoft.Storage/accounts/a")).toBe(
            false,
        );
        expect(isSandboxGroupId(`${group}/../../evil`)).toBe(false);
    });
});

describe("making a sandbox", () => {
    it("sends the image, size, labels, network, mount and egress policy, outbound open, as the recording did, in one call", async () => {
        const { requests, open } = service((request) => createdAs(request.body));
        const shape = recorded(`sandbox-create/with-egress-policy-and-secret${version}`).request;

        const exit = await run(Effect.flatMap(open, (provider) => provider.create(asked, labels)));

        expect(exit._tag).toBe("Success");
        const [create] = dataCalls(requests);
        expect([create?.method, new URL(create?.url ?? "").pathname.endsWith("/sandboxes")]).toEqual(["POST", true]);
        const body = create?.body as {
            sourcesRef: unknown;
            resources: unknown;
            labels: Record<string, string>;
            vnetConnectionName: string;
            volumes: unknown;
            egressPolicy: { defaultAction: string; trafficInspection: string; rules: { match: { host: string } }[] };
        };
        expect(body.sourcesRef).toEqual({ diskImage: { id: asked.diskImage } });
        expect(body.resources).toEqual({ cpu: "1000m", memory: "2048Mi", disk: "10240Mi" });
        expect(body.labels).toEqual(labels);
        expect(body.vnetConnectionName).toBe("vc-centralindia");
        expect(body.volumes).toEqual([{ volumeName: "store-acme", mountpoint: "/mnt/store" }]);
        const recordedPolicy = (shape.body as { egressPolicy: { trafficInspection: string } }).egressPolicy;
        // Outbound traffic is open; the recording, made closed, spells the inspection the header rules need.
        expect([body.egressPolicy.defaultAction, body.egressPolicy.trafficInspection]).toEqual([
            "Allow",
            recordedPolicy.trafficInspection,
        ]);
        expect(body.egressPolicy.rules.map((rule) => rule.match.host)).toEqual(
            asked.sandbox.hosts.map((one) => one.host),
        );
        expect(create?.timeoutMillis).toBe(90_000);
        expect(JSON.stringify(body)).not.toMatch(/timeToLive|identity|ingress/);
    });

    it("writes one transform rule per key naming its host, path and method, as the recorded rule is spelled", async () => {
        const { requests, open } = service((request) => createdAs(request.body));
        const recordedRule = (
            recorded(`sandbox-create/with-egress-policy-and-secret${version}`).request.body as {
                egressPolicy: {
                    rules: {
                        match: unknown;
                        action: {
                            type: string;
                            headers: {
                                operation: string;
                                name: string;
                                valueRef: { secretRef: { secretId: string } };
                            }[];
                        };
                    }[];
                };
            }
        ).egressPolicy.rules[0];

        await run(Effect.flatMap(open, (provider) => provider.create(asked, labels)));

        const rules = (dataCalls(requests)[0]?.body as { egressPolicy: { rules: (typeof recordedRule)[] } })
            .egressPolicy.rules;
        const transforms = rules.filter((rule) => rule?.action.type === "Transform");
        expect(transforms).toHaveLength(1);
        expect(transforms[0]?.match).toEqual(recordedRule?.match);
        expect(transforms[0]?.action.headers.map((header) => [header.operation, header.name])).toEqual(
            recordedRule?.action.headers.map((header) => [header.operation, header.name]),
        );
        expect(transforms[0]?.action.headers[0]?.valueRef.secretRef.secretId).toBe("r-s9-1-1");
        // No rule carries a value.
        expect(JSON.stringify(rules)).not.toContain('"value":');
    });

    it.each([
        [
            "a rule is missing",
            (record: Record<string, unknown>) => ({
                ...record,
                egressPolicy: { http: { defaultAction: "Allow", trafficInspection: "Full", rules: [] } },
            }),
        ],
        [
            "outbound traffic is closed",
            (record: Record<string, unknown>) => ({
                ...record,
                egressPolicy: { http: { ...(record.egressPolicy as { http: object }).http, defaultAction: "Deny" } },
            }),
        ],
        ["a port is open", (record: Record<string, unknown>) => ({ ...record, ports: [{ port: 8080 }] })],
        [
            "it has an identity",
            (record: Record<string, unknown>) => ({ ...record, identity: { type: "SystemAssigned" } }),
        ],
        ["the mount was dropped", (record: Record<string, unknown>) => ({ ...record, volumes: [] })],
        ["a label was dropped", (record: Record<string, unknown>) => ({ ...record, labels: {} })],
    ])("deletes the sandbox and runs nothing when %s in what the service holds", async (_, change) => {
        const { requests, open } = service((request) =>
            request.method === "POST"
                ? createdAs(request.body, change)
                : answerOf(recorded(`sandbox-delete/ok${version}`)),
        );

        const exit = await run(Effect.flatMap(open, (provider) => provider.create(asked, labels)));

        expect(exit._tag === "Failure" && JSON.stringify(exit.cause)).toContain("PolicyNotApplied");
        expect(dataCalls(requests).map((request) => request.method)).toEqual(["POST", "DELETE"]);
    });

    it("ends a create whose mount hangs past 90 seconds with a named reason, and never repeats it", async () => {
        const { requests, open } = service(() =>
            Promise.reject(Object.assign(new Error("The operation timed out."), { name: "TimeoutError" })),
        );

        const exit = await run(Effect.flatMap(open, (provider) => provider.create(asked, labels)));

        expect(exit._tag === "Failure" && JSON.stringify(exit.cause)).toContain("MountTimedOut");
        expect(dataCalls(requests)).toHaveLength(1);
    });

    it("is refused as misconfigured when the service refuses the image or the size", async () => {
        for (const refused of ["unknown-disk-image", "bad-size"]) {
            const exit = await run(
                Effect.flatMap(replaying(recorded(`sandbox-create/${refused}${version}`)).open, (provider) =>
                    provider.create(asked, labels),
                ),
            );
            expect(exit._tag === "Failure" && JSON.stringify(exit.cause)).toContain("misconfigured");
        }
    });
});

describe("finding sandboxes by a label", () => {
    const listed = recorded(`sandbox-list/by-label${version}`);
    const [kept] = (listed.response.body as { value: Record<string, unknown>[] }).value;
    const carrying = (run: string) => ({ ...kept, labels: labelsOf({ ...ofRun, run, organization: organizationId }) });

    it("asks the service for the sandboxes that carry the label, and keeps only those it answers that do", async () => {
        const other = "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a2c";
        const { requests, open } = service(() =>
            answerOf(listed, { value: [{ ...carrying(ofRun.run), id: sandboxId }, carrying(other)] }),
        );

        const exit = await run(Effect.flatMap(open, (provider) => provider.listLabelled("run", ofRun.run)));

        expect(exit).toMatchObject({ _tag: "Success", value: { sandboxes: [sandboxId] } });
        const url = new URL(dataCalls(requests)[0]?.url ?? "");
        expect([url.pathname.endsWith("/sandboxes"), url.searchParams.get("labels")]).toEqual([
            true,
            `repo-sandbox-run=${ofRun.run}`,
        ]);
    });

    it("finds none when the service holds none that carry it", async () => {
        const exit = await run(
            Effect.flatMap(replaying(recorded(`sandbox-list/empty${version}`)).open, (provider) =>
                provider.listLabelled("run", ofRun.run),
            ),
        );

        expect(exit).toMatchObject({ _tag: "Success", value: { sandboxes: [] } });
    });
});

describe("running a command", () => {
    const ran = (call: Recorded) =>
        run(Effect.flatMap(replaying(call).open, (provider) => provider.run(handle, ["echo", "it's"])));

    it("sends one quoted shell line to the service's own route and gives back what it printed", async () => {
        const { requests, open } = replaying(recorded(`exec/success${version}`));

        const exit = await run(Effect.flatMap(open, (provider) => provider.run(handle, ["echo", "it's"])));

        expect(exit).toMatchObject({
            _tag: "Success",
            value: { state: "finished", exitCode: 0, stdout: "hello\nLinux\n" },
        });
        const [call] = dataCalls(requests);
        expect(new URL(call?.url ?? "").pathname.endsWith(`/sandboxes/${sandboxId}/executeShellCommand`)).toBe(true);
        expect(call?.body).toEqual({ command: `'echo' 'it'\\''s'` });
    });

    it("gives back a command's own failure as finished with its exit code", async () => {
        expect(await ran(recorded(`exec/non-zero-exit${version}`))).toMatchObject({
            _tag: "Success",
            value: { state: "finished", exitCode: 3 },
        });
    });

    it("reports a command still running when the service ends the call at 600 seconds, and not as failed", async () => {
        expect(await ran(recorded("exec/held-past-600s"))).toMatchObject({
            _tag: "Success",
            value: { state: "still running" },
        });
    });

    it("refuses to rely on an output past 1 MiB and says so, and takes one of exactly 1 MiB", async () => {
        const over = await ran(recorded(`exec/output-over-1MiB${version}`));
        const exactly = await ran(recorded(`exec/output-exactly-1MiB${version}`));

        expect(over._tag === "Failure" && JSON.stringify(over.cause)).toContain("ResponseTooLarge");
        expect(exactly).toMatchObject({ _tag: "Success", value: { state: "finished", exitCode: 0 } });
    });

    it("tells a stopped or gone sandbox apart from an outage", async () => {
        for (const gone of ["409-sandbox-stopped", "missing-sandbox"]) {
            const exit = await ran(recorded(`exec/${gone}${version}`));
            expect(exit._tag === "Failure" && JSON.stringify(exit.cause)).toContain("SandboxStopped");
        }
    });

    it("never repeats a command the service did not answer, as it may have started", async () => {
        const { requests, open } = service(() => Promise.reject(new TypeError("fetch failed")));

        const exit = await run(Effect.flatMap(open, (provider) => provider.run(handle, ["true"])));

        expect(exit._tag === "Failure" && JSON.stringify(exit.cause)).toContain("unreachable");
        expect(dataCalls(requests)).toHaveLength(1);
    });
});

describe("files in a sandbox", () => {
    it("writes a file as its bytes, making its folders", async () => {
        const { requests, open } = replaying(recorded(`files-put/small${version}`));
        const bytes = new TextEncoder().encode("hello from s9\n");

        const exit = await run(
            Effect.flatMap(open, (provider) => provider.writeFile(handle, "/tmp/s9/hello.txt", bytes)),
        );

        expect(exit._tag).toBe("Success");
        const [call] = dataCalls(requests);
        const url = new URL(call?.url ?? "");
        expect([call?.method, url.pathname.endsWith("/files"), url.searchParams.get("createDirs")]).toEqual([
            "POST",
            true,
            "true",
        ]);
        expect(call?.bytes).toEqual(bytes);
    });

    it("refuses a file larger than 1 GB before sending anything", async () => {
        const { requests, open } = replaying(recorded(`files-put/small${version}`));
        const tooLarge = { byteLength: maxFileWriteBytes + 1 } as Uint8Array;

        const exit = await run(
            Effect.flatMap(open, (provider) => provider.writeFile(handle, "/tmp/big.bin", tooLarge)),
        );

        expect(exit._tag === "Failure" && JSON.stringify(exit.cause)).toContain("FileTooLarge");
        expect(dataCalls(requests)).toEqual([]);
    });

    it("reads the service's own refusal of a file too large as too large", async () => {
        const exit = await run(
            Effect.flatMap(replaying(recorded(`files-put/over-1GB-declared-length${version}`)).open, (provider) =>
                provider.writeFile(handle, "/tmp/s9/big.bin", new Uint8Array(100)),
            ),
        );

        expect(exit._tag === "Failure" && JSON.stringify(exit.cause)).toContain("FileTooLarge");
    });

    it("reads a file byte for byte, and says when it is missing", async () => {
        const read = await run(
            Effect.flatMap(replaying(recorded(`files-get/bytes${version}`)).open, (provider) =>
                provider.readFile(handle, "/tmp/s9/hello.txt"),
            ),
        );
        const missing = await run(
            Effect.flatMap(replaying(recorded(`files-get/missing${version}`)).open, (provider) =>
                provider.readFile(handle, "/tmp/s9/none.txt"),
            ),
        );

        expect(read._tag === "Success" && new TextDecoder().decode(read.value)).toBe("hello from s9\n");
        expect(missing._tag === "Failure" && JSON.stringify(missing.cause)).toContain("FileNotFound");
    });

    it("lists a folder as files and folders", async () => {
        const exit = await run(
            Effect.flatMap(replaying(recorded(`files-list/directory${version}`)).open, (provider) =>
                provider.listFolder(handle, "/tmp/s9"),
            ),
        );

        expect(exit).toMatchObject({
            _tag: "Success",
            value: [
                { name: "run.sh", kind: "file" },
                { name: "hello.txt", kind: "file" },
            ],
        });
    });
});

describe("the group's secrets", () => {
    it("puts a secret's value in the body the service takes, under a name it accepts", async () => {
        const { requests, open } = replaying(recorded(`secrets/put-new${version}`));

        await run(
            Effect.flatMap(open, (provider) => provider.putSecret({ name: "r-s9-1-1", value: Redacted.make("v") })),
        );

        const [call] = dataCalls(requests);
        expect([call?.method, new URL(call?.url ?? "").pathname.endsWith("/secrets/r-s9-1-1")]).toEqual(["PUT", true]);
        expect(call?.body).toEqual({ values: { header: "v" } });
    });

    it("refuses a name longer than the service's 64 characters before sending it", async () => {
        const { requests, open } = replaying(recorded(`secrets/put-new${version}`));

        const exit = await run(
            Effect.flatMap(open, (provider) => provider.putSecret({ name: "a".repeat(65), value: Redacted.make("v") })),
        );

        expect(exit._tag).toBe("Failure");
        expect(dataCalls(requests)).toEqual([]);
    });

    it("deletes a secret, and one already gone, but not one a sandbox's rule still names", async () => {
        const deleting =
            (name: string) => (provider: { deleteSecret: (name: string) => Effect.Effect<void, unknown> }) =>
                provider.deleteSecret(name);
        const gone = await run(
            Effect.flatMap(replaying(recorded(`secrets/delete-missing${version}`)).open, deleting("r-s9-1-2")),
        );
        const named = await run(
            Effect.flatMap(
                replaying(recorded(`secrets/delete-referenced-by-running-sandbox${version}`)).open,
                deleting("r-s9-1-1"),
            ),
        );

        expect(gone._tag).toBe("Success");
        expect(named._tag).toBe("Failure");
    });
});

describe("a call the service refuses", () => {
    it("names the version, route and token audience it was set up with when the service answers 401 with nothing", async () => {
        const exit = await run(
            Effect.flatMap(replaying(recorded("versions/list-unsupported-2026-07-01@2026-07-01")).open, (provider) =>
                provider.run(handle, ["true"]),
            ),
        );

        const told = exit._tag === "Failure" ? JSON.stringify(exit.cause) : "";
        expect(told).toContain("2026-09-01-preview");
        expect(told).toContain("POST sandboxes/{id}/executeShellCommand");
        expect(told).toContain("https://dynamicsessions.io");
    });

    it("holds ids and counts and never the command, the path, the output or the service's words", async () => {
        const exit = await run(
            Effect.flatMap(replaying(recorded(`files-get/missing${version}`)).open, (provider) =>
                provider.run(handle, ["cat", "/secret/place"]),
            ),
        );

        const told = exit._tag === "Failure" ? JSON.stringify(exit.cause) : "";
        expect(told).not.toContain("/secret/place");
        expect(told).not.toContain("gRPC");
    });

    it("is tried again for two minutes when the service refuses a group that has just become ready", async () => {
        let refusals = 2;
        const { requests, open } = service(
            () =>
                refusals-- > 0
                    ? answerOf(recorded("errors/403-group-without-role"))
                    : answerOf(recorded(`sandbox-delete/ok${version}`)),
            new Date(),
        );

        const exit = await afterWaits(Effect.flatMap(open, (provider) => provider.delete(handle)));

        expect(exit._tag).toBe("Success");
        expect(dataCalls(requests)).toHaveLength(3);
    });

    it("tells a refusal of a group made ten minutes ago at the first attempt, as its role is wrong", async () => {
        const { requests, open } = service(
            () => answerOf(recorded("errors/403-group-without-role")),
            new Date(Date.now() - 10 * 60 * 1000),
        );

        const exit = await run(Effect.flatMap(open, (provider) => provider.delete(handle)));

        expect(exit._tag === "Failure" && JSON.stringify(exit.cause)).toContain("forbidden");
        expect(dataCalls(requests)).toHaveLength(1);
    });
});

describe("a call the service is too busy for or does not answer", () => {
    /** An answer of the given status with nothing in its body. */
    const bare = (status: number, headers: Record<string, string> = {}): ServiceAnswer => ({
        status,
        headers: new Headers(headers),
        body: new Uint8Array(),
        truncated: false,
    });
    const timedOut = () =>
        Promise.reject(Object.assign(new Error("The operation timed out."), { name: "TimeoutError" }));
    /** A service that answers each call with the next of the given answers, keeping the last for any after. */
    const inTurn = (...answers: ((request: ServiceRequest) => ServiceAnswer)[]) => {
        let next = 0;
        return service((request) => {
            const answer = answers[Math.min(next, answers.length - 1)];
            next += 1;
            return answer === undefined ? bare(500) : answer(request);
        });
    };

    it("repeats a call refused as busy after the wait asked, and one answered 5xx, until it is answered", async () => {
        const { requests, open } = inTurn(
            () => bare(429, { "retry-after": "5" }),
            () => bare(503),
            () => answerOf(recorded(`sandbox-delete/ok${version}`)),
        );

        const exit = await afterWaits(Effect.flatMap(open, (provider) => provider.delete(handle)));

        expect(exit._tag).toBe("Success");
        expect(dataCalls(requests)).toHaveLength(3);
    });

    it("repeats a call that may run twice while it goes unanswered, and ends it as unreachable once that gives up", async () => {
        const { requests, open } = service(timedOut);

        const exit = await afterWaits(
            Effect.flatMap(open, (provider) => provider.readFile(handle, "/tmp/s9/hello.txt")),
        );

        expect(exit._tag === "Failure" && JSON.stringify(exit.cause)).toContain("unreachable");
        expect(dataCalls(requests).length).toBeGreaterThan(1);
    });

    it("repeats a create or a command refused as busy, as the service did nothing, but not one answered 503", async () => {
        const making = (provider: SandboxProvider) => provider.create(asked, labels);
        const running = (provider: SandboxProvider) => provider.run(handle, ["true"]);
        const throttledCreate = inTurn(
            () => bare(429),
            (request) => createdAs(request.body),
        );
        const throttledRun = inTurn(
            () => bare(429),
            () => answerOf(recorded(`exec/success${version}`)),
        );
        const failedCreate = inTurn(() => bare(503));
        const failedRun = inTurn(() => bare(503));

        const exits = [
            await afterWaits(Effect.flatMap(throttledCreate.open, making)),
            await afterWaits(Effect.flatMap(throttledRun.open, running)),
            await afterWaits(Effect.flatMap(failedCreate.open, making)),
            await afterWaits(Effect.flatMap(failedRun.open, running)),
        ];

        expect(exits.map((exit) => exit._tag)).toEqual(["Success", "Success", "Failure", "Failure"]);
        expect(
            [throttledCreate, throttledRun, failedCreate, failedRun].map(({ requests }) => dataCalls(requests).length),
        ).toEqual([2, 2, 1, 1]);
    });

    it("refuses a command whose answer was cut off at the read limit as too large", async () => {
        const { open } = service(() => ({ ...answerOf(recorded(`exec/success${version}`)), truncated: true }));

        const exit = await run(Effect.flatMap(open, (provider) => provider.run(handle, ["true"])));

        expect(exit._tag === "Failure" && JSON.stringify(exit.cause)).toContain("ResponseTooLarge");
    });
});

describe("the request to a service that never answers", () => {
    it("is aborted when its time is up, instead of waiting for ever", async () => {
        const server = createServer(() => undefined);
        await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
        const { port } = server.address() as AddressInfo;
        const send = serviceHttpOf(() => Promise.resolve("token"));

        const outcome = await send({
            method: "GET",
            url: `http://127.0.0.1:${String(port)}/`,
            plane: "sandboxes",
            wants: "json",
            maxBytes: 1024,
            timeoutMillis: 200,
        }).then(
            () => "answered",
            (error: unknown) => (error instanceof Error ? error.name : "thrown"),
        );
        server.closeAllConnections();
        server.close();

        expect(outcome).toBe("TimeoutError");
    });
});
