import { Cause, Effect, Exit, Layer, Tracer } from "effect";

/**
 * The failure a span or the process ends in, kept to its name; an interruption stays an interruption, which holds no
 * text. An exporter or `runMain` writes a failure's message and stack, and a database error's message can quote the
 * value it rejected.
 * @param cause what the span or the run ended in
 */
export const nameOnly = (cause: Cause.Cause<unknown>): Cause.Cause<unknown> => {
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
 * name. The database driver writes the text on every statement span, and a statement is a command.
 * @param span a span the tracer started
 */
const withoutStatementText = (span: Tracer.Span): Tracer.Span =>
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
        Tracer.make({ span: (options) => withoutStatementText(tracer.span(options)), context: tracer.context }),
    ),
);
