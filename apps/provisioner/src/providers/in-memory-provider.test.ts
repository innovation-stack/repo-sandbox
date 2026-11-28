import { ProvisioningFailed } from "@repo-sandbox/domain/organization/errors";
import { CloudResource, FailureReason, Placement } from "@repo-sandbox/domain/organization/model";
import { Cause, Duration, Effect, Exit, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { describe, expect, it } from "vitest";
import { makeInMemoryProvider } from "./in-memory-provider";

const organization = {
    id: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b",
    placement: new Placement({ cloud: "azure", region: "westeurope" }),
} as Parameters<ReturnType<typeof makeInMemoryProvider>["provisioner"]["prepare"]>[0];

const reasons = FailureReason.literals;

describe("the in-memory provider", () => {
    it("creates the organization's secret store at an address marked as in-memory when told to succeed", async () => {
        const { provisioner, secretStoreOf } = makeInMemoryProvider();

        const resource = await Effect.runPromise(provisioner.prepare(organization, "secret store"));

        expect(resource.kind).toBe("secret store");
        expect(resource.address.startsWith("in-memory://")).toBe(true);
        expect(secretStoreOf(organization.id)?.address).toBe(resource.address);
    });

    it.each(reasons)("fails with exactly the reason %s when told to fail with it", async (reason) => {
        const { provisioner, steer, secretStoreOf } = makeInMemoryProvider();
        steer.fail(reason);

        const failure = await Effect.runPromise(Effect.flip(provisioner.prepare(organization, "secret store")));

        expect(failure).toBeInstanceOf(ProvisioningFailed);
        expect(failure).toMatchObject({ reason });
        expect(secretStoreOf(organization.id)).toBeUndefined();
    });

    it("takes the time chosen to prepare when told to run slowly", async () => {
        const { provisioner, steer } = makeInMemoryProvider();
        steer.slow(Duration.seconds(30));

        const prepared = await Effect.runPromise(
            Effect.gen(function* () {
                const fiber = yield* Effect.forkChild(provisioner.prepare(organization, "secret store"));
                yield* TestClock.adjust(Duration.seconds(29));
                const before = fiber.pollUnsafe();
                yield* TestClock.adjust(Duration.seconds(1));
                yield* Fiber.join(fiber);
                return before;
            }).pipe(Effect.provide(TestClock.layer())),
        );

        expect(prepared).toBeUndefined();
    });

    it("leaves the organization partly prepared when told to stop midway, and a second preparation finishes that store", async () => {
        const { provisioner, steer, secretStoreOf } = makeInMemoryProvider();
        steer.stopMidway();

        const stopped = await Effect.runPromise(Effect.exit(provisioner.prepare(organization, "secret store")));

        expect(Exit.isFailure(stopped) && Cause.hasInterrupts(stopped.cause)).toBe(true);
        const partly = secretStoreOf(organization.id);
        expect(partly?.addressGiven).toBe(false);

        const resource = await Effect.runPromise(provisioner.prepare(organization, "secret store"));

        expect(resource.address).toBe(partly?.address);
        expect(secretStoreOf(organization.id)?.addressGiven).toBe(true);
    });

    it("makes one resource of each kind, which a removal takes away, and fails to remove as told", async () => {
        const { provisioner, steer, resourcesOf } = makeInMemoryProvider();
        for (const kind of CloudResource.fields.kind.literals) {
            await Effect.runPromise(provisioner.prepare(organization, kind));
        }
        expect([...resourcesOf(organization.id).keys()]).toEqual(CloudResource.fields.kind.literals);

        steer.fail("forbidden");
        const failure = await Effect.runPromise(Effect.flip(provisioner.remove(organization)));
        expect(failure).toMatchObject({ reason: "forbidden" });
        expect(resourcesOf(organization.id).size).toBe(CloudResource.fields.kind.literals.length);

        steer.heal();
        steer.removalTakes(2);
        const answers = [];
        for (let asked = 0; asked < 3; asked += 1) {
            answers.push(await Effect.runPromise(provisioner.remove(organization)));
        }
        expect(answers).toEqual(["still deleting", "still deleting", "gone"]);
        expect(resourcesOf(organization.id).size).toBe(0);
    });

    it("keeps one secret store and changes nothing when an organization is prepared twice", async () => {
        const { provisioner, secretStoreOf } = makeInMemoryProvider();

        const first = await Effect.runPromise(provisioner.prepare(organization, "secret store"));
        const storeAfterFirst = secretStoreOf(organization.id);
        const second = await Effect.runPromise(provisioner.prepare(organization, "secret store"));

        expect(second).toEqual(first);
        expect(secretStoreOf(organization.id)).toEqual(storeAfterFirst);
    });
});
