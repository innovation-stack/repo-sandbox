import { Cause, Effect, Exit, Layer, Tracer } from "effect";
import { describe, expect, it } from "vitest";
import { QueryTextOff } from "./tracer-filter";

const typed = "Acme Secret Name";

const recording = () => {
    const spans: Tracer.NativeSpan[] = [];
    const inner = Tracer.make({
        span: (options) => {
            const span = new Tracer.NativeSpan(options);
            spans.push(span);
            return span;
        },
    });
    return { spans, tracer: QueryTextOff.pipe(Layer.provide(Layer.succeed(Tracer.Tracer)(inner))) };
};

describe("the spans the provisioner exports", () => {
    it("keep a statement's SQL text off and the rest of what the driver records on", async () => {
        const { spans, tracer } = recording();
        await Effect.runPromise(
            Effect.annotateCurrentSpan({
                "db.query.text": `select * from organizations where name = '${typed}'`,
                "db.system.name": "postgresql",
            }).pipe(Effect.withSpan("statement"), Effect.provide(tracer)),
        );

        expect(spans[0]?.attributes.has("db.query.text")).toBe(false);
        expect(spans[0]?.attributes.get("db.system.name")).toBe("postgresql");
    });

    it("end a failure with its name and none of the text its message holds", async () => {
        const { spans, tracer } = recording();
        await Effect.runPromise(
            Effect.die(new Error(`duplicate key value violates unique constraint: (name)=(${typed})`)).pipe(
                Effect.withSpan("repository"),
                Effect.exit,
                Effect.provide(tracer),
            ),
        );

        const status = spans[0]?.status;
        const ended = status?._tag === "Ended" && Exit.isFailure(status.exit);
        expect(ended).toBe(true);
        if (status?._tag !== "Ended" || !Exit.isFailure(status.exit)) {
            return;
        }
        expect(Cause.squash(status.exit.cause)).toMatchObject({ _tag: "Error" });
        expect(
            JSON.stringify(status.exit.cause, (_key, value: unknown) =>
                value instanceof Error ? value.message : value,
            ),
        ).not.toContain(typed);
    });
});
