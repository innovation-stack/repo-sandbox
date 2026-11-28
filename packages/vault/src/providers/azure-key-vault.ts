import { AzureCliCredential, ManagedIdentityCredential, type TokenCredential } from "@azure/identity";
import { SecretClient } from "@azure/keyvault-secrets";
import { RetryGaveUp, retryPolicy } from "@repo-sandbox/retry/retry-policy";
import { Data, Duration, Effect, Option, Redacted } from "effect";
import {
    SecretNotFound,
    VaultUnavailable,
    secretNameOf,
    type SecretRef,
    type UnavailableReason,
    type VaultProvider,
} from "../vault";
import type { AzureKeyVaultSettings } from "./azure-key-vault-config";

// Azure Key Vault, authorized by role: the keys role, which lets it get, set and delete a secret and disable a version of
// it, and nothing else. A deleted secret stays unreadable for the vault's retention days and its name cannot be put again
// until they pass: this provider never lists, purges or recovers one.

const provider = "Azure Key Vault";

/** The fix a person needs for each reason the vault gives. */
const fixes: Readonly<Record<UnavailableReason, string>> = {
    unauthorized: "run `az login` (or check the managed identity), then try again",
    forbidden:
        "check the keys role on the vault and that the vault allows your network address; a secret deleted in the last 7 days cannot be put again until an operator recovers it or the 7 days pass",
    misconfigured: "prepare the organization's secret store again: its address is not https on *.vault.azure.net",
    throttled: "nothing: the vault is busy, and the caller tries again later",
    unreachable: "check the vault in the dev stack and your network; the caller tries again later",
};

/**
 * The few calls this provider makes of Key Vault's client. A test stubs them, since no in-memory vault exists; the
 * SDK's own client satisfies it.
 */
export type SecretClientLike = {
    readonly setSecret: (name: string, value: string) => Promise<SecretLike>;
    readonly getSecret: (name: string) => Promise<SecretLike>;
    readonly updateSecretProperties: (
        name: string,
        version: string,
        properties: { readonly enabled: boolean },
    ) => Promise<unknown>;
    readonly beginDeleteSecret: (name: string) => Promise<{ readonly pollUntilDone: () => Promise<unknown> }>;
};

/** What the client answers about a secret: its value and the version that holds it. */
type SecretLike = {
    readonly value?: string | undefined;
    readonly properties: { readonly version?: string | undefined };
};

/**
 * The credential the settings name: the managed identity when `AZURE_CLIENT_ID` is set, else only the person's `az login`, which a deployed service cannot use.
 * @param settings the provider's decoded configuration
 * @returns the credential; no secret is ever read
 */
export const credentialOf = (settings: AzureKeyVaultSettings): TokenCredential =>
    Option.isSome(settings.clientId)
        ? new ManagedIdentityCredential({ clientId: settings.clientId.value })
        : new AzureCliCredential();

/**
 * The HTTP status Key Vault answered, if there was an answer.
 * @param error what the client threw
 * @returns the status, or undefined for a failure with no answer
 */
const statusOf = (error: unknown) =>
    typeof error === "object" && error !== null && "statusCode" in error && typeof error.statusCode === "number"
        ? error.statusCode
        : undefined;

/**
 * Maps what the client threw to the reason a caller acts on. Only the status and the error's name are read, never its
 * message or request, which may carry a value.
 * @param error what the client threw
 * @returns the reason
 */
const reasonOf = (error: unknown): UnavailableReason => {
    const known: Readonly<Record<number, UnavailableReason>> = {
        400: "misconfigured",
        401: "unauthorized",
        403: "forbidden",
        // A deleted name is reserved for the retention days, and no one is to recover it from here.
        409: "forbidden",
        429: "throttled",
    };
    const status = statusOf(error);
    if (status !== undefined) {
        return known[status] ?? "unreachable";
    }
    const name = typeof error === "object" && error !== null && "name" in error ? error.name : undefined;
    return typeof name === "string" && (name.includes("Credential") || name.includes("Authentication"))
        ? "unauthorized"
        : "unreachable";
};

/** Whether a value has a `get` that reads a header, as the SDK's response headers do. */
const hasHeaderGet = (value: unknown): value is { readonly get: (name: string) => unknown } =>
    typeof value === "object" && value !== null && "get" in value && typeof value.get === "function";

/**
 * How long Key Vault asked the caller to wait, from the `retry-after` header of its answer.
 * @param error what the client threw
 * @returns milliseconds, or undefined when the answer asked for none
 */
const askedWaitOf = (error: unknown) => {
    const response = typeof error === "object" && error !== null && "response" in error ? error.response : undefined;
    const headers =
        typeof response === "object" && response !== null && "headers" in response ? response.headers : undefined;
    const seconds = Number((hasHeaderGet(headers) ? headers.get("retry-after") : undefined) ?? "");
    return seconds > 0 ? Math.ceil(seconds * 1000) : undefined;
};

/** What a failed call comes down to: the status, the reason and the wait asked; nothing else the error carried. */
class Answer extends Data.TaggedError("Answer")<{
    readonly status: number | undefined;
    readonly reason: UnavailableReason;
    readonly askedWait: number | undefined;
}> {}

/**
 * Keeps only the status, the reason and the wait asked of what the client threw, so no request or message travels any
 * further.
 * @param error what the client threw
 * @returns the answer
 */
const answerOf = (error: unknown) =>
    new Answer({ status: statusOf(error), reason: reasonOf(error), askedWait: askedWaitOf(error) });

/**
 * Repeats a call under the shared interactive retry while the vault is busy or does not answer. A refusal that needs a
 * person, and a status that is an answer (404 missing, 409 deleted), end it at once.
 */
const patiently = retryPolicy<Answer>({
    preset: "interactive",
    askedWait: (answer) => answer.askedWait,
    worthRetrying: (answer) =>
        answer.reason === "throttled" ||
        (answer.reason === "unreachable" && (answer.status === undefined || answer.status >= 500)),
});

/**
 * Repeats a call refused with 403 for about a minute: 5, 10, 15 and 30 seconds. A vault that has just become ready may
 * refuse its broker for a moment before its role takes hold, and a wrong or missing role gives the same answer, so
 * that one is told to the caller only after the minute. A 409 (a deleted name) is no such refusal and ends at once.
 */
const untilRoleSettles = retryPolicy<Answer>({
    waits: [5, 10, 15, 30].map((seconds) => Duration.seconds(seconds)),
    worthRetrying: (answer) => answer.status === 403,
});

/**
 * The last answer of a retry that gave up, as an unrepeated call would have failed with it.
 * @param gaveUp the spent retry
 * @returns the answer
 */
const answerOfGivingUp = (gaveUp: RetryGaveUp) => (gaveUp.last instanceof Answer ? gaveUp.last : answerOf(gaveUp.last));

/**
 * The tagged error for a failed call.
 * @param answer what the call came down to
 * @param secret the secret's name
 * @returns the error with the fix for its reason, naming the secret and never its value
 */
const unavailable = (answer: Answer, secret: string) =>
    new VaultUnavailable({ provider, reason: answer.reason, secret, status: answer.status, fix: fixes[answer.reason] });

/**
 * The error for a secret the vault does not have.
 * @param secret the secret's name
 * @returns the error with its reason and fix
 */
const missing = (secret: string) =>
    new SecretNotFound({
        secret,
        reason: "the secret was never put, or it was deleted",
        fix: "put the secret first, and check the project and the kind of secret",
    });

/**
 * The Azure provider for the vault at one address.
 * @param settings the vault's address and the identity that signs in
 * @param openClient opens the client for the address; the SDK's by default
 * @returns the provider's `put`, `get` and `delete`
 */
export const makeAzureKeyVault = (
    settings: AzureKeyVaultSettings,
    openClient: (address: string, credential: TokenCredential) => SecretClientLike = (address, credential) =>
        // The layer retries, so the SDK's own retry is off: stacked, it would double the wait and hide a 429.
        new SecretClient(address, credential, { retryOptions: { maxRetries: 0 } }),
): VaultProvider => {
    const credential = credentialOf(settings);
    const client = openClient(settings.address, credential);
    /**
     * Runs one client call, keeping only its answer's status and reason, and repeats it while that is worth it; once
     * the retry gives up it fails with the last answer, as an unrepeated call would.
     */
    const call = <A>(run: () => Promise<A>) =>
        Effect.tryPromise({ try: run, catch: answerOf }).pipe(
            untilRoleSettles,
            Effect.mapError((failure) => (failure instanceof RetryGaveUp ? answerOfGivingUp(failure) : failure)),
            patiently,
            Effect.mapError((failure) => (failure instanceof RetryGaveUp ? answerOfGivingUp(failure) : failure)),
        );
    const put = Effect.fn("Vaults.put")(function* (ref: SecretRef, value: Redacted.Redacted) {
        const name = secretNameOf(ref);
        yield* Effect.annotateCurrentSpan({ "repo_sandbox.vault.secret": name });
        // The version that holds the value now, if any: once the new value is set it is disabled, so an earlier version
        // is never readable again. A deleted name (409) is refused, never recovered: only an operator recovers it.
        const earlier = yield* call(() => client.getSecret(name)).pipe(
            Effect.map((secret) => secret.properties.version),
            Effect.catchIf(
                (answer) => answer.status === 404,
                () => Effect.void,
            ),
            Effect.mapError((answer) => unavailable(answer, name)),
        );
        yield* Effect.gen(function* () {
            const stored = yield* call(() => client.setSecret(name, Redacted.value(value)));
            if (earlier !== undefined && earlier !== stored.properties.version) {
                yield* call(() => client.updateSecretProperties(name, earlier, { enabled: false }));
            }
        }).pipe(Effect.mapError((answer) => unavailable(answer, name)));
    });
    const get = Effect.fn("Vaults.get")(function* (ref: SecretRef) {
        const name = secretNameOf(ref);
        yield* Effect.annotateCurrentSpan({ "repo_sandbox.vault.secret": name });
        const secret = yield* call(() => client.getSecret(name)).pipe(
            Effect.mapError((answer) => (answer.status === 404 ? missing(name) : unavailable(answer, name))),
        );
        return secret.value === undefined ? yield* missing(name) : Redacted.make(secret.value);
    });
    const remove = Effect.fn("Vaults.delete")(function* (ref: SecretRef) {
        const name = secretNameOf(ref);
        yield* Effect.annotateCurrentSpan({ "repo_sandbox.vault.secret": name });
        yield* call(() => client.beginDeleteSecret(name).then((deletion) => deletion.pollUntilDone())).pipe(
            // Already gone (404) is deleted: the call is idempotent.
            Effect.catchIf(
                (answer) => answer.status === 404,
                () => Effect.void,
            ),
            Effect.mapError((answer) => unavailable(answer, name)),
        );
    });
    return { put, get, delete: remove };
};
