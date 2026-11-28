import { RATE_LIMITED } from "@repo-sandbox/http-api/error-codes";
import { RateLimit, RateLimited, type RateLimitClass } from "@repo-sandbox/http-api/rate-limited";
import { Config, Context, Duration, Effect, Layer, Option } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { RateLimiter } from "effect/persistence";

/** The limit of one kind of call: how many calls a caller may make within the window; a call refills the bucket as time passes. */
type Limit = { readonly limit: number; readonly window: Duration.Duration };

/** What the limits come from: the environment, with these defaults for a kind of call whose limit is not set. */
const defaults = {
    read: { limit: 300, window: Duration.minutes(1) },
    write: { limit: 60, window: Duration.minutes(1) },
    "code-host": { limit: 30, window: Duration.minutes(1) },
} as const satisfies Record<Exclude<RateLimitClass, "exempt">, Limit>;

/**
 * The environment name of a kind's setting, such as `RATE_LIMIT_CODE_HOST_LIMIT`.
 * @param kind the kind of call
 * @param setting the part of the limit it sets
 * @returns the name of the environment variable
 */
const variable = (kind: keyof typeof defaults, setting: "LIMIT" | "WINDOW") =>
    `RATE_LIMIT_${kind.toUpperCase().replace("-", "_")}_${setting}`;

/**
 * The limit of one kind, read from its environment variables over its defaults.
 * @param kind the kind of call
 * @returns the configuration of the kind's limit
 */
const limitOf = (kind: keyof typeof defaults) =>
    Config.all({
        limit: Config.Int(variable(kind, "LIMIT")).pipe(Config.withDefault(defaults[kind].limit)),
        window: Config.Duration(variable(kind, "WINDOW")).pipe(Config.withDefault(defaults[kind].window)),
    });

/** The rate limiting settings: off with `RATE_LIMIT_ENABLED=false`, and a forwarded address trusted only with `RATE_LIMIT_TRUST_PROXY=true`. */
export class RateLimitSettings extends Context.Service<
    RateLimitSettings,
    {
        readonly enabled: boolean;
        readonly trustProxy: boolean;
        readonly limits: Record<keyof typeof defaults, Limit>;
    }
>()("repo-sandbox/http-server/RateLimitSettings") {
    /** The settings read from the environment. */
    static readonly fromEnvironment = Layer.effect(
        RateLimitSettings,
        Effect.gen(function* () {
            return {
                enabled: yield* Config.Boolean("RATE_LIMIT_ENABLED").pipe(Config.withDefault(true)),
                trustProxy: yield* Config.Boolean("RATE_LIMIT_TRUST_PROXY").pipe(Config.withDefault(false)),
                limits: {
                    read: yield* limitOf("read"),
                    write: yield* limitOf("write"),
                    "code-host": yield* limitOf("code-host"),
                },
            };
        }),
    );
}

/** What counting a call came to: it was counted, it is over the limit, or the store could not say. */
type Counted =
    | { readonly outcome: "counted"; readonly consumed: RateLimiter.ConsumeResult }
    | { readonly outcome: "refused"; readonly retryAfter: Duration.Duration }
    | { readonly outcome: "unchecked" };

/**
 * The kind of call an endpoint is: what it says, else a read for a method that only reads and a write for the rest.
 * @param annotations the annotations of the group and the endpoint, the endpoint's over the group's
 * @param method the call's method
 * @returns the kind of call
 */
const classOf = (annotations: Context.Context<never>, method: string): RateLimitClass =>
    Option.getOrElse(Context.getOption(annotations, RateLimited), () =>
        ["GET", "HEAD", "OPTIONS"].includes(method) ? "read" : "write",
    );

/**
 * Who is calling: the address the connection came from, or, when the server sits behind a proxy it trusts, the first
 * address the proxy forwarded.
 * @param request the call
 * @param trustProxy whether a forwarded address is believed
 * @returns the caller's address, or `unknown` when the connection has none
 */
const callerOf = (request: HttpServerRequest.HttpServerRequest, trustProxy: boolean) => {
    const forwarded = trustProxy ? request.headers["x-forwarded-for"]?.split(",")[0]?.trim() : undefined;
    return forwarded !== undefined && forwarded !== ""
        ? forwarded
        : Option.getOrElse(request.remoteAddress, () => "unknown");
};

/**
 * The organization a call's address names, so a kind of call that spends a shared quota is counted for the
 * organization as well as for the caller.
 * @param url the call's address
 * @returns the organization's address name, or undefined when the address names none
 */
const organizationOf = (url: string) => /^\/api\/organizations\/([^/?]+)/.exec(url)?.[1];

/**
 * The limit headers every answer carries once a call is counted.
 * @param limit how many calls the window allows
 * @param remaining how many are left
 * @param resetAfter how long until the bucket is full again
 * @returns the headers
 */
const headersOf = (limit: number, remaining: number, resetAfter: Duration.Duration) => ({
    "ratelimit-limit": String(limit),
    "ratelimit-remaining": String(Math.max(0, remaining)),
    "ratelimit-reset": String(Math.ceil(Duration.toSeconds(resetAfter))),
});

/**
 * The middleware that counts each call against the limit of its kind, per caller and, for a kind that spends the code
 * host's quota, per organization. A call over the limit is answered 429 with `Retry-After` and the code `RATE_LIMITED`
 * and goes no further. A store that cannot answer lets the call through, so a fault in the limiter never takes the api
 * down; the log counts those and names nothing of the caller.
 */
export const RateLimitLive = Layer.effect(
    RateLimit,
    Effect.gen(function* () {
        const settings = yield* RateLimitSettings;
        const limiter = yield* RateLimiter.RateLimiter;
        return (httpEffect, { endpoint, group }) =>
            Effect.gen(function* () {
                const kind = classOf(Context.merge(group.annotations, endpoint.annotations), endpoint.method);
                if (!settings.enabled || kind === "exempt") {
                    return yield* httpEffect;
                }
                const request = yield* HttpServerRequest.HttpServerRequest;
                const { limit, window } = settings.limits[kind];
                const organization = kind === "code-host" ? organizationOf(request.url) : undefined;
                const key = [kind, organization ?? "", callerOf(request, settings.trustProxy)].join("|");
                const counted = yield* limiter
                    .consume({ algorithm: "token-bucket", onExceeded: "fail", window, limit, key })
                    .pipe(
                        Effect.map((consumed): Counted => ({ outcome: "counted", consumed })),
                        Effect.catch((error): Effect.Effect<Counted> =>
                            error.reason._tag === "RateLimitExceeded"
                                ? Effect.succeed({ outcome: "refused", retryAfter: error.reason.retryAfter })
                                : Effect.logWarning("Rate limit store unavailable").pipe(
                                      Effect.as<Counted>({ outcome: "unchecked" }),
                                  ),
                        ),
                    );
                if (counted.outcome === "refused") {
                    return HttpServerResponse.jsonUnsafe(
                        { code: RATE_LIMITED },
                        {
                            status: 429,
                            headers: {
                                "retry-after": String(Math.max(1, Math.ceil(Duration.toSeconds(counted.retryAfter)))),
                            },
                        },
                    );
                }
                const response = yield* httpEffect;
                return counted.outcome === "counted"
                    ? HttpServerResponse.setHeaders(
                          response,
                          headersOf(counted.consumed.limit, counted.consumed.remaining, counted.consumed.resetAfter),
                      )
                    : response;
            });
    }),
);
