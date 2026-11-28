import { ProvisionerAlreadyRunning } from "@repo-sandbox/domain/organization/errors";
import { ProvisionerLock } from "@repo-sandbox/domain/organization/ports";
import { Effect, Layer, ManagedRuntime } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DbTest } from "./testing";
import { ProvisionerLockDb } from "./provisioner-lock";

const runtime = ManagedRuntime.make(Layer.provideMerge(ProvisionerLockDb, DbTest));
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

describe("the provisioner lock", () => {
    it("refuses a second holder at once, and is free again once the first has let go", async () => {
        const { whileHeld, afterwards } = await runtime.runPromise(
            Effect.gen(function* () {
                const lock = yield* ProvisionerLock;
                const whileHeld = yield* Effect.scoped(
                    Effect.gen(function* () {
                        yield* lock.acquire;
                        return yield* Effect.scoped(lock.acquire).pipe(Effect.flip);
                    }),
                );
                const afterwards = yield* Effect.scoped(lock.acquire).pipe(Effect.exit);
                return { whileHeld, afterwards };
            }),
        );

        expect(whileHeld).toBeInstanceOf(ProvisionerAlreadyRunning);
        expect(afterwards._tag).toBe("Success");
    });
});
