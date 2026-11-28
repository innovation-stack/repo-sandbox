import { Effect, Exit, Redacted } from "effect";
import { describe, expect, it } from "vitest";
import { makeInMemoryVault } from "./in-memory-vault";
import { SecretNotFound, SecretRef, VaultUnavailable, type UnavailableReason } from "../vault";

const ref = SecretRef.make({ project: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b", kind: "code-host-key" });

describe("makeInMemoryVault", () => {
    it("answers a saved secret with its value, and a removed one as missing", async () => {
        const { vault } = makeInMemoryVault();
        await Effect.runPromise(vault.put(ref, Redacted.make("key-1")));
        expect(Redacted.value(await Effect.runPromise(vault.get(ref)))).toBe("key-1");
        await Effect.runPromise(vault.delete(ref));
        await Effect.runPromise(vault.delete(ref));
        const gone = await Effect.runPromise(Effect.flip(vault.get(ref)));
        expect(gone).toBeInstanceOf(SecretNotFound);
    });

    it("fails exactly the set number of calls, then succeeds", async () => {
        const { vault, steer } = makeInMemoryVault();
        steer.fail("throttled", 2);
        const exits = [];
        for (let call = 0; call < 3; call += 1) {
            exits.push(await Effect.runPromiseExit(vault.put(ref, Redacted.make("key-1"))));
        }
        expect(exits.map(Exit.isFailure)).toEqual([true, true, false]);
    });

    it.each(["throttled", "unreachable", "forbidden", "unauthorized"] as const satisfies readonly UnavailableReason[])(
        "fails every call with %s until healed, never showing the value",
        async (reason) => {
            const { vault, steer } = makeInMemoryVault();
            steer.fail(reason);
            const failure = await Effect.runPromise(Effect.flip(vault.put(ref, Redacted.make("key-1"))));
            expect(failure).toBeInstanceOf(VaultUnavailable);
            expect(failure).toMatchObject({ reason });
            expect(failure.message).not.toContain("key-1");
            steer.heal();
            await Effect.runPromise(vault.put(ref, Redacted.make("key-1")));
        },
    );
});
