import { Schema } from "effect";

/** What the model reported for one answer: tokens by kind and the cost the catalog puts on them. */
const AnswerUsage = Schema.Struct({
    input: Schema.Finite,
    output: Schema.Finite,
    cacheRead: Schema.Finite,
    cacheWrite: Schema.Finite,
    totalTokens: Schema.Finite,
    cost: Schema.Finite,
});

/** Why a request failed: the model's own error, which carries the provider's text, or the program was stopped. */
const FailureReason = Schema.Literals(["model error", "stopped"]);

/**
 * Where a request stands. A request is still `running`, `done` with its answer, why it stopped and what it cost, or
 * `failed`, with the provider's own text when the model failed, never `done`. `attempt` is the number of the model call
 * the status comes from: 1 for a call that was never repeated, 2 after the program asked again.
 */
export const RequestStatus = Schema.Union([
    Schema.Struct({ status: Schema.Literal("running"), attempt: Schema.Int }),
    Schema.Struct({
        status: Schema.Literal("done"),
        attempt: Schema.Int,
        answer: Schema.String,
        stopReason: Schema.String,
        usage: AnswerUsage,
    }),
    Schema.Struct({
        status: Schema.Literal("failed"),
        attempt: Schema.Int,
        reason: FailureReason,
        text: Schema.String,
    }),
]);
export type RequestStatus = typeof RequestStatus.Type;

/** A request the program was never given, so it has no status. */
export class RequestUnknown extends Schema.TaggedError<RequestUnknown>()("RequestUnknown", {}) {}
