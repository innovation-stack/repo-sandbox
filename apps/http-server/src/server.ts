import { Api } from "@repo-sandbox/http-api";
import { Cause, Config, Effect, Exit, Layer, Option, Tracer } from "effect";
import {
    FetchHttpClient,
    HttpMiddleware,
    HttpServerError,
    HttpServerRequest,
    type HttpServerResponse,
    HttpTraceContext,
} from "effect/http";
import { HttpApiBuilder, HttpApiScalar } from "effect/http-api";
import { Otlp, OtlpSerialization } from "effect/observability";
import { RateLimiter } from "effect/persistence";
import { AuditLogHandlers } from "./features/audit-log/handlers";
import { OrganizationHandlers } from "./features/organization/handlers";
import { ProjectHandlers } from "./features/project/handlers";
import { SystemHandlers } from "./features/system/handlers";
import { RateLimitLive, RateLimitSettings } from "./rate-limit";

/**
 * The rate limit of every call, counted in this process's memory. The limits come from the environment
 * (`RATE_LIMIT_*`, see `rate-limit.ts`); several server instances would each count alone, and `layerStoreRedis` shares
 * the count between them with no other change.
 */
const Limits = RateLimitLive.pipe(
    Layer.provide([
        RateLimitSettings.fromEnvironment,
        RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
    ]),
);

/**
 * Every route, served from every handler group (the repositories they need are provided by `main.ts`, the one place that reaches the database), plus the OpenAPI document at `/api/openapi.json` and its reference page at
 * `/api/docs`. Both are generated from `Api`, so they can't drift from it, and the page is served here, never from a
 * CDN. It also needs the platform's HTTP services.
 */
export const ApiRoutes = Layer.mergeAll(
    HttpApiBuilder.layer(Api, { openapiPath: "/api/openapi.json" }),
    HttpApiScalar.layer(Api, { path: "/api/docs" }),
).pipe(
    Layer.provide(
        Layer.mergeAll(SystemHandlers, OrganizationHandlers, ProjectHandlers, AuditLogHandlers).pipe(
            Layer.provide(Limits),
        ),
    ),
);

/** Served, never traced: the health check and the pages generated from `Api`. */
const untraced = ["/api/health", "/api/docs", "/api/openapi.json"];

/**
 * The request's trace and its one log, in place of the framework's, which record the address a person sent (its path and
 * query, where a name or a query is customer text): only the method, the status and, once a call has named them,
 * the organization's id and the project's id. A call carries the organization's id on every span and log once it
 * names its organization through `forOrganization`, and none before, so a call whose address names no organization
 * records none; a project's id arrives through `forProject`. A failure answers with its status and no cause, since a
 * cause can hold the customer text that failed to decode.
 */
export const requestRecord = <E, R>(
    app: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R | HttpServerRequest.HttpServerRequest>,
): Effect.Effect<HttpServerResponse.HttpServerResponse, never, R | HttpServerRequest.HttpServerRequest> =>
    Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const work = Effect.gen(function* () {
            const exit = yield* Effect.exit(app);
            if (Exit.isFailure(exit) && Cause.hasInterrupts(exit.cause)) {
                return yield* Effect.interrupt;
            }
            const response = Exit.isSuccess(exit) ? exit.value : HttpServerError.causeResponseStripped(exit.cause)[0];
            // The project's id, when the work named one before it ended: the span running now is the request's.
            const span = yield* Effect.option(Effect.currentSpan);
            const project = Option.flatMap(span, (current) =>
                Option.fromNullishOr(current.attributes.get("project.id")),
            );
            // The organization the work named before it ended.
            const named = Option.flatMap(span, (current) =>
                Option.fromNullishOr(current.attributes.get("organization.id")),
            );
            yield* Effect.annotateCurrentSpan("http.response.status_code", response.status);
            yield* Effect.log("Sent HTTP response").pipe(
                Effect.annotateLogs({
                    "http.method": request.method,
                    "http.status": response.status,
                    ...(Option.isSome(project) ? { "project.id": project.value } : {}),
                    ...(Option.isSome(named) ? { "organization.id": named.value } : {}),
                }),
            );
            return response;
        });
        const traced = untraced.includes(request.url)
            ? work
            : work.pipe(
                  Effect.withSpan(request.method, {
                      kind: "server",
                      parent: Option.getOrUndefined(HttpTraceContext.fromHeaders(request.headers)),
                      attributes: { "http.request.method": request.method },
                  }),
              );
        return yield* traced;
    });

/**
 * The failure a span ends in, kept to its name; an interruption (a client that disconnects) stays an interruption, which
 * holds no text. An exporter writes a failing span's message and stack, and a
 * failure's message can quote the customer text it failed on (a database error quotes the value it rejected).
 * @param cause what the span ended in
 */
const nameOnly = (cause: Cause.Cause<unknown>): Cause.Cause<unknown> => {
    if (Cause.hasInterrupts(cause)) {
        return Cause.interrupt();
    }
    const failure: unknown = Cause.squash(cause);
    const named =
        typeof failure === "object" && failure !== null ? (failure as { _tag?: unknown; name?: unknown }) : {};
    const label = named._tag ?? named.name;
    return Cause.fail({ _tag: typeof label === "string" ? label : "Failure" });
};

/**
 * The span with the attribute for the SQL text of a statement turned off, and a failing end reduced to the failure's
 * name. The database driver writes the text on every statement span, and a statement is a command: it can hold the
 * customer text the statement was made for.
 * @param span a span the tracer started
 */
const withoutCustomerText = (span: Tracer.Span): Tracer.Span =>
    new Proxy(span, {
        get: (target, key) => {
            if (key === "attribute") {
                return (name: string, value: unknown) => {
                    if (name !== "db.query.text") {
                        target.attribute(name, value);
                    }
                };
            }
            if (key === "end") {
                return (endTime: bigint, exit: Exit.Exit<unknown, unknown>) => {
                    target.end(endTime, Exit.isFailure(exit) ? Exit.failCause(nameOnly(exit.cause)) : exit);
                };
            }
            return Reflect.get(target, key) as unknown;
        },
    });

/** The tracer in the context, replaced by one whose spans never hold a statement's SQL text or a failure's message. */
export const QueryTextOff = Layer.effect(Tracer.Tracer)(
    Effect.map(Effect.tracer, (tracer) =>
        Tracer.make({ span: (options) => withoutCustomerText(tracer.span(options)), context: tracer.context }),
    ),
);

/**
 * Traces, logs and metrics over OTLP/HTTP, configured from the standard OTEL_* environment. A signal exports only when
 * `OTEL_EXPORTER_OTLP_ENDPOINT` is set and `OTEL_<SIGNAL>_EXPORTER` includes `otlp`, so tests and CI export nothing.
 * `LOG_TO_CONSOLE=false` keeps logs off stdout where the platform also collects stdout (Azure). The framework's own
 * request span is off, because it records the address; `requestRecord` makes the request's span instead. The spans keep
 * no SQL text and no failure message (`QueryTextOff`).
 */
export const Observability = Layer.mergeAll(
    Layer.unwrap(
        Effect.gen(function* () {
            const toConsole = yield* Config.Boolean("LOG_TO_CONSOLE").pipe(Config.withDefault(true));
            return QueryTextOff.pipe(
                Layer.provideMerge(
                    Otlp.layerFromConfig({
                        resource: { serviceName: "repo-sandbox-api" },
                        loggerMergeWithExisting: toConsole,
                    }),
                ),
            );
        }),
    ),
    Layer.succeed(HttpMiddleware.TracerDisabledWhen)(() => true),
).pipe(Layer.provide([OtlpSerialization.layerProtobuf, FetchHttpClient.layer]));
