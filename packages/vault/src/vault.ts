import { Schema, type Effect, type Redacted } from "effect";

/**
 * @definition Integration key: a key a customer's own project needs to talk to a third party while its code runs in a
 * sandbox; it is not the GitHub App key and not RepoSandbox's own credential.
 */
export const integrationKeyKind = "integration-key";

/**
 * The kind of the one secret the application vault holds for the application itself: the key of its model, the same for
 * every project. It is the secret's whole name, and no project owns it.
 */
export const applicationModelKeyKind = "application-model-key";

/**
 * A kind of secret the vault keeps: a project's, or the application's own, which is read from the application vault and
 * no customer's. Each kind reads its own vault address, so the kinds can split later.
 */
export const SecretKind = Schema.Literals([
    "model-credentials",
    "code-host-key",
    integrationKeyKind,
    applicationModelKeyKind,
]);
export type SecretKind = typeof SecretKind.Type;

/**
 * The name of one integration key among a project's: lowercase letters and digits in groups joined by single dashes, at
 * most 63 characters, so the secret's whole name stays within the 127 characters Key Vault allows.
 */
const IntegrationKeyName = Schema.String.check(Schema.isPattern(/^(?=.{1,63}$)[a-z0-9]+(-[a-z0-9]+)*$/));

/**
 * One secret of one project: the project's id and the kind of secret. The id, never the project's name, is what the
 * secret's name holds, because a name may hold spaces and be reused after its project is deleted, and an id is neither.
 * A project has many integration keys, so that kind alone carries the key's own name, and no other kind does. The
 * application's own key belongs to no project, so that kind alone has none.
 */
export class SecretRef extends Schema.Class<SecretRef>("repo-sandbox/vault/vault/SecretRef")(
    Schema.Struct({
        project: Schema.optional(Schema.String.check(Schema.isUUID(7))).annotate({
            description:
                "The id (a UUIDv7) of the project the secret belongs to; absent for the application's own key.",
        }),
        kind: SecretKind,
        name: Schema.optional(IntegrationKeyName).annotate({
            description: "The integration key's own name; present for an integration key and for no other kind.",
        }),
    })
        .check(
            Schema.makeFilter(
                (ref) =>
                    (ref.kind === integrationKeyKind) === (ref.name !== undefined) ||
                    "only an integration key has a name",
            ),
        )
        .check(
            Schema.makeFilter(
                (ref) =>
                    (ref.kind === applicationModelKeyKind) === (ref.project === undefined) ||
                    "only the application's own key has no project",
            ),
        ),
) {}

/**
 * The name a secret has in the vault, `<project id>-<kind>` and, for an integration key, `-<name>`: letters, digits and
 * dashes only, as Key Vault allows. The application's own key is named for its kind alone.
 * @param ref the project and the kind of secret
 * @returns the secret's name
 */
export const secretNameOf = (ref: SecretRef) =>
    ref.project === undefined
        ? ref.kind
        : ref.name === undefined
          ? `${ref.project}-${ref.kind}`
          : `${ref.project}-${ref.kind}-${ref.name}`;

/** Why the vault refused or could not be reached; each reason has its own fix. */
export const UnavailableReason = Schema.Literals([
    "unauthorized",
    "forbidden",
    "misconfigured",
    "throttled",
    "unreachable",
]);
export type UnavailableReason = typeof UnavailableReason.Type;

/**
 * The vault refused the request or could not be reached. `unauthorized`, `forbidden` and `misconfigured` need a
 * person; `throttled` and `unreachable` were already retried by the provider, and the caller tries again later. It
 * names the secret and never holds its value.
 */
export class VaultUnavailable extends Schema.TaggedError<VaultUnavailable>()("VaultUnavailable", {
    provider: Schema.String,
    reason: UnavailableReason,
    secret: Schema.optional(Schema.String),
    status: Schema.optional(Schema.Int),
    fix: Schema.String,
}) {
    /**
     * One line: which provider, which secret, what it answered, and what to do.
     * @returns the line a log or a person reads
     */
    override get message() {
        const target = this.secret === undefined ? "" : ` for secret ${this.secret}`;
        const answer = this.status === undefined ? this.reason : `${String(this.status)} ${this.reason}`;
        return `The ${this.provider} refused or did not answer${target} (${answer}). Fix: ${this.fix}`;
    }
}

/** The secret asked for does not exist: it was never put, or it was deleted. It names the secret, never its value. */
export class SecretNotFound extends Schema.TaggedError<SecretNotFound>()("SecretNotFound", {
    secret: Schema.String,
    reason: Schema.String,
    fix: Schema.String,
}) {
    /**
     * One line: which secret is missing, why, and what to do.
     * @returns the line a log or a person reads
     */
    override get message() {
        return `The vault has no secret ${this.secret} (${this.reason}). Fix: ${this.fix}`;
    }
}

/** Every failure a provider's operations have; each fails with one of these and nothing else. */
export type VaultError = VaultUnavailable | SecretNotFound;

/**
 * One vault a project's secrets live in. A secret's value is held only as a hidden value, so no log, span or error
 * shows it, and every operation needs nothing from its caller's context.
 */
export type VaultProvider = {
    /**
     * Stores a secret's value, and makes any earlier version unreadable. A name deleted less than 7 days ago is refused as `forbidden`.
     * @param ref the project and the kind of secret
     * @param value the value to keep
     * @returns once the vault has stored it
     */
    readonly put: (ref: SecretRef, value: Redacted.Redacted) => Effect.Effect<void, VaultUnavailable>;
    /**
     * Reads a secret's current value.
     * @param ref the project and the kind of secret
     * @returns the value, or `SecretNotFound` when it was never put or was deleted
     */
    readonly get: (ref: SecretRef) => Effect.Effect<Redacted.Redacted, VaultError>;
    /**
     * Deletes a secret. Idempotent: a secret already gone is deleted.
     * @param ref the project and the kind of secret
     * @returns once the vault no longer answers its value
     */
    readonly delete: (ref: SecretRef) => Effect.Effect<void, VaultUnavailable>;
};
