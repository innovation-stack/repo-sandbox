import { Context, Schema } from "effect";
import { HttpApiMiddleware, HttpApiSchema } from "effect/http-api";
import { RATE_LIMITED } from "./error-codes";

/**
 * The kinds of call a limit is set for. A call is a `read` or a `write` by its method unless its endpoint says
 * otherwise; `code-host` is a call that spends the customer's code host quota, and `exempt` is never limited.
 */
export const RateLimitClasses = ["read", "write", "code-host", "exempt"] as const;

/** One kind of call a limit is set for. */
export type RateLimitClass = (typeof RateLimitClasses)[number];

/**
 * The kind of call an endpoint is, when it is not the one its method says. The limits of a kind are configuration of
 * the server, never a number on an endpoint.
 */
export class RateLimited extends Context.Service<RateLimited, RateLimitClass>()(
    "repo-sandbox/http-api/middleware/RateLimited",
) {}

/** What any call answers with 429 once its caller is over the limit: the code of the refusal and nothing a person would read. */
export class RateLimitedBody extends Schema.Class<RateLimitedBody>(
    "repo-sandbox/http-api/groups/organization/RateLimitedBody",
)(
    Schema.Struct({
        code: Schema.Literal(RATE_LIMITED).annotate({
            description:
                "Always `RATE_LIMITED`: the caller made more calls of this kind than allowed. The `Retry-After` header says how many seconds to wait.",
        }),
    }).annotate({ description: "The refusal of a call made over the limit for its kind, with its code." }),
) {}

/** The middleware every endpoint goes through: it counts the call against the limit of its kind. The server provides it. */
export class RateLimit extends HttpApiMiddleware.Service<RateLimit>()("repo-sandbox/http-api/middleware/RateLimit", {
    error: RateLimitedBody.pipe(HttpApiSchema.status(429)),
}) {}
