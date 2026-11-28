import { OrganizationId } from "@repo-sandbox/domain/organization/model";
import { forOrganization } from "@repo-sandbox/domain/organization/operations";
import { ProjectId } from "@repo-sandbox/domain/project/model";
import { forProject } from "@repo-sandbox/domain/project/operations";
import { Cause, Effect, Exit, Layer, Logger, References, Schema, Tracer } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import { QueryTextOff, requestRecord } from "./server";

const project = Schema.decodeSync(ProjectId)("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b");
const other = Schema.decodeSync(OrganizationId)("01900000-0000-7000-8000-000000000001");
const typed = "payroll-secret-name";

/**
 * Runs the middleware around `app` for a request whose address and query hold `typed`, and keeps what it recorded.
 * @param app the work of the request
 * @param path the request's address, which holds `typed`
 */
const recorded = async (
    app: Effect.Effect<HttpServerResponse.HttpServerResponse>,
    path = `/api/organizations/${typed}/projects`,
) => {
    const spans: Tracer.NativeSpan[] = [];
    const logs: { readonly message: unknown; readonly cause: Cause.Cause<unknown>; readonly annotations: unknown }[] =
        [];
    const logger = Logger.make((options) => {
        logs.push({
            message: options.message,
            cause: options.cause,
            annotations: options.fiber.getRef(References.CurrentLogAnnotations),
        });
    });
    const tracer = Tracer.make({
        span: (options) => {
            const span = new Tracer.NativeSpan(options);
            spans.push(span);
            return span;
        },
    });
    const request = HttpServerRequest.fromWeb(new Request(`http://localhost${path}?name=${typed}`));
    const response = await Effect.runPromise(
        requestRecord(app).pipe(
            Effect.provideService(HttpServerRequest.HttpServerRequest, request),
            Effect.provide(Logger.layer([logger])),
            Effect.provideService(Tracer.Tracer, tracer),
        ),
    );
    return { response, spans, logs, text: inspect({ spans, logs }, { depth: 10 }) };
};

describe("the request's trace and log", () => {
    it("carry no organization's identifier when the work names none, as a call whose address names no organization", async () => {
        const { spans, logs } = await recorded(
            Effect.withSpan(Effect.log("working"), "repository work").pipe(
                Effect.as(HttpServerResponse.empty({ status: 404 })),
            ),
        );

        expect(spans.map((span) => span.attributes.has("organization.id"))).toEqual([false, false]);
        expect(logs.map((log) => "organization.id" in (log.annotations as Record<string, unknown>))).toEqual([
            false,
            false,
        ]);
    });

    it("carry the identifier of the organization the work named, and none of the address name", async () => {
        const { spans, logs, text } = await recorded(
            Effect.withSpan(Effect.log("working"), "repository work").pipe(
                forOrganization(other),
                Effect.as(HttpServerResponse.empty({ status: 200 })),
            ),
            `/api/organizations/${typed}/projects`,
        );

        expect(spans.map((span) => span.attributes.get("organization.id"))).toEqual([other, other]);
        expect(logs.map((log) => (log.annotations as Record<string, unknown>)["organization.id"])).toEqual([
            other,
            other,
        ]);
        expect(text).not.toContain(typed);
    });

    it("carry the project's identifier too, once the work names a project", async () => {
        const { spans, logs } = await recorded(
            Effect.withSpan(Effect.void, "repository work").pipe(
                forProject(project),
                Effect.as(HttpServerResponse.empty({ status: 200 })),
            ),
        );

        expect(spans.map((span) => span.attributes.get("project.id"))).toEqual([project, project]);
        expect(logs.map((log) => (log.annotations as Record<string, unknown>)["project.id"])).toEqual([project]);
    });

    it.each([
        ["succeeds", Effect.as(Effect.void, HttpServerResponse.empty({ status: 200 }))],
        ["fails with a cause that holds the text", Effect.die(new Error(`could not read ${typed}`))],
    ])("hold nothing a person typed in the address or the query when the request %s", async (_, app) => {
        const { text } = await recorded(app);

        expect(text).not.toContain(typed);
    });
});

describe("the database driver's statement spans", () => {
    it("keep the SQL text off, and the rest of what the driver records on", async () => {
        const spans: Tracer.NativeSpan[] = [];
        const inner = Tracer.make({
            span: (options) => {
                const span = new Tracer.NativeSpan(options);
                spans.push(span);
                return span;
            },
        });
        await Effect.runPromise(
            // What the driver does to the span of each statement it runs.
            Effect.annotateCurrentSpan({
                "db.query.text": `select * from projects where name = '${typed}'`,
                "db.system.name": "postgresql",
            }).pipe(
                Effect.withSpan("statement"),
                Effect.provide(QueryTextOff.pipe(Layer.provide(Layer.succeed(Tracer.Tracer)(inner)))),
            ),
        );

        expect(spans).toHaveLength(1);
        expect(spans[0]?.attributes.has("db.query.text")).toBe(false);
        expect(spans[0]?.attributes.get("db.system.name")).toBe("postgresql");
    });
});

describe("a span that ends in a failure", () => {
    it("is exported with the failure's name and none of the customer text its message holds", async () => {
        const spans: Tracer.NativeSpan[] = [];
        const inner = Tracer.make({
            span: (options) => {
                const span = new Tracer.NativeSpan(options);
                spans.push(span);
                return span;
            },
        });
        await Effect.runPromise(
            // A repository's defect: the database's own message quotes the value it rejected.
            Effect.die(new Error(`duplicate key value violates unique constraint: (name)=(${typed})`)).pipe(
                Effect.withSpan("repository"),
                Effect.exit,
                Effect.provide(QueryTextOff.pipe(Layer.provide(Layer.succeed(Tracer.Tracer)(inner)))),
            ),
        );

        expect(spans).toHaveLength(1);
        const status = spans[0]?.status;
        expect(status?._tag).toBe("Ended");
        expect(
            status?._tag === "Ended" && Exit.isFailure(status.exit) && Cause.squash(status.exit.cause),
        ).toMatchObject({
            _tag: "Error",
        });
        expect(inspect(spans, { depth: 10 })).not.toContain(typed);
    });

    it("keeps its interrupted exit when a client disconnects, never a failure", async () => {
        const spans: Tracer.NativeSpan[] = [];
        const inner = Tracer.make({
            span: (options) => {
                const span = new Tracer.NativeSpan(options);
                spans.push(span);
                return span;
            },
        });
        await Effect.runPromise(
            Effect.interrupt.pipe(
                Effect.withSpan("request"),
                Effect.exit,
                Effect.provide(QueryTextOff.pipe(Layer.provide(Layer.succeed(Tracer.Tracer)(inner)))),
            ),
        );

        const status = spans[0]?.status;
        expect(status?._tag).toBe("Ended");
        expect(
            status?._tag === "Ended" && Exit.isFailure(status.exit) && Cause.hasInterruptsOnly(status.exit.cause),
        ).toBe(true);
    });
});
