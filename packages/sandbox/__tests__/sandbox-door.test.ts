import { AllowedHost, Sandbox } from "@repo-sandbox/domain/sandbox/model";
import { OrganizationId } from "@repo-sandbox/domain/organization/model";
import { Deferred, Effect, Fiber, Option, Redacted } from "effect";
import { describe, expect, it } from "vitest";
import { labelsOf } from "@repo-sandbox/azure/tag-rules";
import type { ServiceRequest } from "../src/providers/azure-sandbox-service";
import type { RunSecret, SandboxRequest } from "../src/sandbox";
import { azureSandboxesFrom } from "../src/azure-sandboxes";
import { SandboxesAt } from "../src/sandboxes-at";
import { standInService, type CreateBody } from "../src/testing/stand-in-service";
import { useSandbox } from "../src/use-sandbox";

// The sandbox layer through its only door, `SandboxesAt`, against a stand-in for Azure's sandbox service that answers
// in the envelopes recorded from the real one and keeps what each group holds.

const acme =
    "/subscriptions/0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b/resourceGroups/rg-acme/providers/Microsoft.App/sandboxGroups/sg-acme";
const beta =
    "/subscriptions/0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b/resourceGroups/rg-beta/providers/Microsoft.App/sandboxGroups/sg-beta";
const organizationId = OrganizationId.make("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b");
const asked: SandboxRequest = {
    sandbox: Sandbox.make({
        organizationId,
        cpuCores: 2,
        memoryGib: 4,
        diskGib: 10,
        hosts: [
            AllowedHost.make({
                host: "models.example.com",
                path: "/v1/messages",
                methods: ["POST"],
                header: { name: "x-api-key", secret: "key-1" },
            }),
        ],
    }),
    diskImage: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a77",
};
// The ids a Run's sandbox points at beyond its organization's.
const ofRun = { project: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a2a", run: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a2b" };
const labels = labelsOf({ ...ofRun, organization: organizationId });
const secrets: readonly RunSecret[] = [{ name: "key-1", value: Redacted.make("the-key-value") }];

const service = () => {
    const standIn = standInService();
    const door = azureSandboxesFrom(Option.none(), () => standIn.http);
    const open = (address: string) =>
        Effect.gen(function* () {
            return yield* (yield* SandboxesAt).open(address, new Date(0));
        }).pipe(Effect.provide(door));
    return { ...standIn, open };
};

const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(Effect.exit(effect));
const creates = (requests: readonly ServiceRequest[]) =>
    requests.filter((request) => request.method === "POST" && request.url.includes("/sandboxes?"));

describe("a sandbox made for a Run", () => {
    it("is made with open outbound traffic and a rule for each key's host in the creating call, and read back before anything runs", async () => {
        const { requests, open, commands } = service();
        const provider = await Effect.runPromise(open(acme));

        await run(provider.create(asked, labels).pipe(Effect.flatMap((made) => provider.run(made, ["ls"]))));

        const body = creates(requests)[0]?.body as CreateBody;
        expect(body.egressPolicy.defaultAction).toBe("Allow");
        expect(body.egressPolicy.rules.map((rule) => rule.match.host)).toEqual(
            asked.sandbox.hosts.map((one) => one.host),
        );
        expect(commands).toEqual(["'ls'"]);
    });

    it("carries a key's rule as the name of a secret and never holds the secret's value", async () => {
        const { requests, open } = service();
        const provider = await Effect.runPromise(open(acme));

        await run(useSandbox(provider, asked, ofRun, () => Effect.void, undefined, secrets));

        const body = creates(requests)[0]?.body as CreateBody;
        const keyed = body.egressPolicy.rules.filter((rule) => rule.action.type === "Transform");
        expect(keyed.map((rule) => [rule.match.host, rule.match.path, rule.match.methods])).toEqual([
            ["models.example.com", "/v1/messages", ["POST"]],
        ]);
        expect(JSON.stringify(creates(requests))).not.toContain("the-key-value");
    });

    it("is offered no way to open a port, take a snapshot, commit an image, stop or suspend it", async () => {
        const provider = await Effect.runPromise(service().open(acme));

        expect(Object.keys(provider).toSorted()).toEqual([
            "create",
            "delete",
            "deleteSecret",
            "listFolder",
            "listLabelled",
            "putSecret",
            "readFile",
            "run",
            "writeFile",
        ]);
    });
});

describe("a customer's sandbox group", () => {
    it("is the only place its sandbox is made, and another customer's group is reached only by its own address", async () => {
        const { open, sandboxes } = service();
        const mine = await Effect.runPromise(open(acme));
        const theirs = await Effect.runPromise(open(beta));

        await run(mine.create(asked, labels));
        await run(theirs.create(asked, labels));

        expect([...sandboxes.values()].map((kept) => kept.group).toSorted()).toEqual(["sg-acme", "sg-beta"]);
    });

    it("cannot be reached at an address that is not a sandbox group's, so nothing else can be made or asked", async () => {
        const { requests, open } = service();

        for (const address of [
            "https://evil.example.com/",
            `${acme}/sandboxes/other`,
            acme.replace("sandboxGroups", "vaults"),
        ]) {
            expect((await run(open(address)))._tag).toBe("Failure");
        }

        expect(requests).toEqual([]);
    });
});

describe("a sandbox used for work", () => {
    it("is still there when the work succeeds, fails or is interrupted", async () => {
        const { open, sandboxes } = service();
        const provider = await Effect.runPromise(open(acme));
        const started = Effect.runSync(Deferred.make<undefined>());

        // Each of its own Run: a Run that has a sandbox is given that one again, not a second.
        await run(
            useSandbox(provider, asked, { ...ofRun, run: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a31" }, () =>
                Effect.succeed("done"),
            ),
        );
        await run(
            useSandbox(provider, asked, { ...ofRun, run: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a32" }, () =>
                Effect.fail("the Run failed"),
            ),
        );
        await Effect.runPromise(
            Effect.gen(function* () {
                const fiber = yield* Effect.forkChild(
                    useSandbox(provider, asked, { ...ofRun, run: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a33" }, () =>
                        Deferred.succeed(started, undefined).pipe(Effect.andThen(Effect.never)),
                    ),
                );
                yield* Deferred.await(started);
                yield* Fiber.interrupt(fiber);
            }),
        );

        expect(sandboxes.size).toBe(3);
    });

    it("keeps the Run's secrets in the group before the sandbox is made, and with it after the work", async () => {
        const { requests, open, secrets: held } = service();
        const provider = await Effect.runPromise(open(acme));

        await run(useSandbox(provider, asked, ofRun, () => Effect.void, undefined, secrets));

        const order = requests
            .filter((request) => request.plane === "sandboxes" && request.method !== "GET")
            .map((request) => `${request.method} ${new URL(request.url).pathname.split("/").at(-2) ?? ""}`);
        expect(order[0]).toBe("PUT secrets");
        expect(held.get("key-1")).toBe("the-key-value");
    });

    it("makes no sandbox and runs no work when it cannot be made, and leaves none of the Run's secrets", async () => {
        const { open, secrets: held, sandboxes } = service();
        const provider = await Effect.runPromise(open(acme));
        let worked = false;

        const exit = await run(
            useSandbox(
                provider,
                { ...asked, diskImage: "not an id" },
                ofRun,
                () => Effect.sync(() => void (worked = true)),
                undefined,
                secrets,
            ),
        );

        expect(exit._tag).toBe("Failure");
        expect(worked).toBe(false);
        expect([sandboxes.size, held.size]).toEqual([0, 0]);
    });

    it("records once that it exists", async () => {
        const provider = await Effect.runPromise(service().open(acme));
        let records = 0;

        await run(
            useSandbox(provider, asked, ofRun, () => Effect.void, { created: Effect.sync(() => void (records += 1)) }),
        );

        expect(records).toBe(1);
    });

    it("records a sandbox it finds, before the work", async () => {
        const provider = await Effect.runPromise(service().open(acme));
        const order: string[] = [];

        await run(useSandbox(provider, asked, ofRun, () => Effect.void));
        await run(
            useSandbox(provider, asked, ofRun, () => Effect.sync(() => void order.push("work")), {
                created: Effect.sync(() => void order.push("recorded")),
            }),
        );

        expect(order).toEqual(["recorded", "work"]);
    });
});
