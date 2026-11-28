import { Effect, type Redacted } from "effect";
import {
    SecretNotFound,
    VaultUnavailable,
    secretNameOf,
    type SecretRef,
    type UnavailableReason,
    type VaultProvider,
} from "../vault";

// A vault that keeps secrets in memory while it runs, for tests. Production's composition never gives
// it to `VaultsAt`: it is reached only through its own entry, `@repo-sandbox/vault/in-memory-vault`.

const provider = "in-memory vault";

/** The fix for each reason the test steered the vault to give. */
const fixes: Readonly<Record<UnavailableReason, string>> = {
    unauthorized: "the test steered the vault to refuse as unauthorized: call `heal` to let calls through",
    forbidden: "the test steered the vault to refuse as forbidden: call `heal` to let calls through",
    misconfigured: "the test steered the vault to be misconfigured: call `heal` to let calls through",
    throttled: "the test steered the vault to be busy: call `heal`, or wait for the set number of calls to pass",
    unreachable:
        "the test steered the vault to be unreachable: call `heal`, or wait for the set number of calls to pass",
};

/** What a test does to make the vault fail, so it can see how its caller answers each reason. */
export type VaultSteering = {
    /**
     * Makes the next calls fail with the reason, `put`, `get` and `delete` alike; the call after them succeeds again.
     * @param reason why the calls fail
     * @param times how many calls fail; every call until `heal` when left out
     */
    readonly fail: (reason: UnavailableReason, times?: number) => void;
    /** Lets every call through again. */
    readonly heal: () => void;
};

/**
 * An empty vault that keeps what is put until it is deleted, and fails as the test steers it. No network is touched.
 * @returns a vault provider, and the steering that makes it fail
 */
export const makeInMemoryVault = (): { readonly vault: VaultProvider; readonly steer: VaultSteering } => {
    const secrets = new Map<string, Redacted.Redacted>();
    let failing: { readonly reason: UnavailableReason; remaining: number } | undefined;
    const steer: VaultSteering = {
        fail: (reason, times = Number.POSITIVE_INFINITY) => {
            failing = { reason, remaining: times };
        },
        heal: () => {
            failing = undefined;
        },
    };
    /** Fails the call when the test steered one to fail, counting it; lets it through otherwise. */
    const admit = (secret: string) =>
        Effect.suspend(() => {
            if (failing === undefined || failing.remaining <= 0) {
                return Effect.void;
            }
            failing.remaining -= 1;
            return Effect.fail(
                new VaultUnavailable({ provider, reason: failing.reason, secret, fix: fixes[failing.reason] }),
            );
        });
    const put = Effect.fn("Vaults.put")(function* (ref: SecretRef, value: Redacted.Redacted) {
        const name = secretNameOf(ref);
        yield* Effect.annotateCurrentSpan({ "repo_sandbox.vault.secret": name });
        yield* admit(name);
        secrets.set(name, value);
    });
    const get = Effect.fn("Vaults.get")(function* (ref: SecretRef) {
        const name = secretNameOf(ref);
        yield* Effect.annotateCurrentSpan({ "repo_sandbox.vault.secret": name });
        yield* admit(name);
        const value = secrets.get(name);
        return (
            value ??
            (yield* new SecretNotFound({
                secret: name,
                reason: "the secret was never put, or it was deleted",
                fix: "put the secret first, and check the project and the kind of secret",
            }))
        );
    });
    const remove = Effect.fn("Vaults.delete")(function* (ref: SecretRef) {
        const name = secretNameOf(ref);
        yield* Effect.annotateCurrentSpan({ "repo_sandbox.vault.secret": name });
        yield* admit(name);
        secrets.delete(name);
    });
    return { vault: { put, get, delete: remove }, steer };
};
