import type { RequestKey } from "@repo-sandbox/domain/run/model";
import { retry } from "@repo-sandbox/retry/retry-policy";
import { BACKGROUND_CONTEXT, withAbortSignal, type Context as Cancellation } from "@earendil-works/chord/context";
import {
    AssistantEntry,
    createRegistry,
    Harness,
    LiveDoc,
    type Conversation,
    type ConversationId,
    type Submission,
    type SubmissionId,
} from "@earendil-works/pi-durable";
import { Context, Data, Duration, Effect, Layer, Schema, Semaphore } from "effect";
import { callModelAtSettingPath, modelsOf } from "./model";
import { RequestUnknown, type RequestStatus } from "./request-status";
import { modelSettings, retryWaits, storageFile } from "./settings";
import { openStorage, Requests, type StoredOutcome, type StoredRequest } from "./storage";

/** A request key, as the domain defines it. */
export type Key = typeof RequestKey.Type;

/** The library or its storage failed in a way the program cannot go on from; it holds no prompt, answer or path. */
export class AgentsFailed extends Schema.TaggedError<AgentsFailed>()("AgentsFailed", {}) {}

/** What a caller asks: a prompt, answered once per request key, by an agent working in a folder. */
export type Ask = {
    readonly requestKey: Key;
    readonly prompt: string;
    readonly folder: string;
};

/** The model failed; `retryable` says whether asking again can mend it, as a rate limit or an outage can. */
class ModelFailed extends Data.TaggedError("ModelFailed")<{ readonly text: string; readonly retryable: boolean }> {}

/** How long the program waits for the library to close, so a stop that finds a call hanging still ends. */
const closeWithin = Duration.seconds(10);

/**
 * Whether a model's error text names a failure another try can mend: a rate limit, an overloaded or unavailable service,
 * a time-out. The text is the provider's own, so the test is on its wording and the status codes it repeats.
 * @param text the error text the library reports
 * @returns true when asking again can help
 */
export const isWorthAsking = (text: string) =>
    /\b(429|5\d\d)\b|rate.?limit|too many requests|overloaded|unavailable|timed? ?out|temporar/i.test(text);

/**
 * What the status of a request that ended says, from how its model call ended.
 * @param outcome the stored outcome
 * @param attempt the attempt the outcome comes from
 * @returns the status
 */
const statusOfOutcome = (outcome: StoredOutcome, attempt: number): RequestStatus =>
    outcome.status === "done"
        ? {
              status: "done",
              attempt,
              answer: outcome.answer,
              stopReason: outcome.stopReason,
              usage: outcome.usage,
          }
        : { status: "failed", attempt, reason: outcome.reason, text: outcome.text };

/**
 * @definition Agents service: the program in a sandbox that answers prompts through `pi-durable`, reached only by a command run in the sandbox, since a sandbox has no inbound traffic; not the broker.
 */
export class AgentsService extends Context.Service<
    AgentsService,
    {
        /**
         * Gives the prompt to an agent once for its request key: a key already given is not asked again, and its first
         * request is what the status describes. The agent works in the folder.
         */
        readonly answer: (ask: Ask) => Effect.Effect<RequestStatus, AgentsFailed>;
        /** Where a request stands; `RequestUnknown` for a key the program was never given. */
        readonly statusOf: (key: Key) => Effect.Effect<RequestStatus, RequestUnknown | AgentsFailed>;
    }
>()("repo-sandbox/agents/AgentsService") {
    /**
     * The service over the program's SQLite file and the model the settings name: opens the file, resumes every request
     * a stopped program left unfinished, and closes the library when its scope ends. Settings come from the
     * environment through Effect Config; one the program cannot start with, such as a provider the library does not
     * know, fails the layer with `ApplicationSettingInvalid` naming it.
     */
    static readonly layer = Layer.effect(
        AgentsService,
        Effect.gen(function* () {
            const model = yield* modelSettings;
            const models = yield* modelsOf(model);
            callModelAtSettingPath(model.setting);
            const waits = yield* retryWaits;
            const file = yield* storageFile;
            const storage = yield* openStorage(file).pipe(Effect.mapError(() => new AgentsFailed()));

            /** Runs one library call that can be cancelled, the library's cancellation following the effect's. */
            const call = <A>(use: (cancellation: Cancellation) => Promise<A>) =>
                Effect.tryPromise({
                    try: (signal) => use(withAbortSignal(signal, BACKGROUND_CONTEXT)),
                    catch: () => new AgentsFailed(),
                });

            // One conversation per request, so a request has its own context; the library runs a request left unfinished by
            // a stopped program again by itself once `resume` starts it, and answers a repeated request id with the first
            // submission. `retry.maxRetries` is 1 so that a model call cut off by a stop is asked once more, and no more:
            // the repository's retry policy below does the waiting, and the two do not multiply.
            const harness = yield* Effect.acquireRelease(
                call((cancellation) =>
                    Harness.open(
                        storage,
                        {
                            models,
                            registry: createRegistry(),
                            settings: { retry: { maxRetries: 1, baseDelayMs: 1000 } },
                        },
                        cancellation,
                    ),
                ),
                (opened) =>
                    call((cancellation) => opened.close(cancellation)).pipe(Effect.timeout(closeWithin), Effect.ignore),
            );

            /** Reads a request as the file keeps it. */
            const stored = (key: Key) =>
                call((cancellation) => harness.snapshot(Requests, cancellation)).pipe(
                    Effect.map((requests) => requests?.byKey[key]),
                );

            /** The highest attempt of a model call seen for each request since this program started. */
            const seen = new Map<string, number>();

            const statusOf = Effect.fn("AgentsService.statusOf")(function* (key: Key) {
                const request = yield* stored(key);
                if (request === undefined) {
                    return yield* new RequestUnknown();
                }
                const attempt = Math.max(request.attempt, seen.get(key) ?? 0, 1);
                return request.outcome === null
                    ? ({ status: "running", attempt } satisfies RequestStatus)
                    : statusOfOutcome(request.outcome, attempt);
            });

            /** The conversation of a request, and the input it is answering now. */
            const handlesOf = Effect.fn("AgentsService.handlesOf")(function* (request: StoredRequest) {
                const conversation = yield* call((cancellation) =>
                    harness.conversation(request.conversation, cancellation),
                );
                const submission = yield* call((cancellation) => harness.submission(request.submission, cancellation));
                if (conversation === undefined || submission === undefined) {
                    return yield* new AgentsFailed();
                }
                return { conversation, submission };
            });

            /** Records the input a request is answering now, and the attempt seen, in one commit with the library's own. */
            const record = (key: Key, change: (request: StoredRequest) => StoredRequest) =>
                call((cancellation) =>
                    harness.commit(async (tx) => {
                        const requests = await tx.doc(Requests);
                        const known = requests.byKey[key];
                        if (known !== undefined) {
                            requests.byKey[key] = change(known);
                        }
                    }, cancellation),
                );

            /**
             * The answer to a request from the model, or the model's failure. A request whose last input the model could
             * not answer is asked again as a continue, which answers the same prompt over its unchanged context.
             */
            const askOnce = Effect.fn("AgentsService.askOnce")(function* (key: Key) {
                const request = yield* stored(key);
                if (request === undefined) {
                    return yield* new AgentsFailed();
                }
                const { conversation, submission } = yield* handlesOf(request);
                const before = yield* call((cancellation) => submission.status(cancellation));
                const waiting: Submission =
                    before.status === "unanswered" && before.reason === "model_error"
                        ? yield* again(key, conversation)
                        : submission;
                const settled = yield* call((cancellation) => waiting.wait(cancellation));
                if (settled.type === "input" && settled.status === "done") {
                    const answered = yield* call((cancellation) =>
                        harness.commit((tx) => tx.entry(AssistantEntry, settled.answer), cancellation),
                    );
                    const message = answered?.model?.[0];
                    if (message?.role !== "assistant") {
                        return yield* new AgentsFailed();
                    }
                    return {
                        status: "done",
                        answer: message.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join(""),
                        stopReason: message.stopReason,
                        usage: {
                            input: message.usage.input,
                            output: message.usage.output,
                            cacheRead: message.usage.cacheRead,
                            cacheWrite: message.usage.cacheWrite,
                            totalTokens: message.usage.totalTokens,
                            cost: message.usage.cost.total,
                        },
                    } satisfies StoredOutcome;
                }
                const reason = settled.status === "unanswered" ? settled.reason : "not an input";
                const text =
                    settled.status === "unanswered" && typeof settled.detail === "string" ? settled.detail : "";
                if (reason === "model_error") {
                    return yield* new ModelFailed({ text, retryable: isWorthAsking(text) });
                }
                return { status: "failed", reason: "stopped", text: reason } satisfies StoredOutcome;
            });

            /** Asks the model again to answer what a failed run left, recording the new input with the request. */
            const again = (key: Key, conversation: Conversation) =>
                call((cancellation) =>
                    harness.commit(async (tx) => {
                        const id: SubmissionId = await conversation.submit(tx, { type: "continue" });
                        const requests = await tx.doc(Requests);
                        const known = requests.byKey[key];
                        if (known !== undefined) {
                            requests.byKey[key] = { ...known, submission: id };
                        }
                        return id;
                    }, cancellation),
                ).pipe(
                    Effect.flatMap((id) => call((cancellation) => harness.submission(id, cancellation))),
                    Effect.flatMap((made) =>
                        made === undefined ? Effect.fail(new AgentsFailed()) : Effect.succeed(made),
                    ),
                );

            /**
             * Follows one request to its end: watches the attempt of its model call, asks again under the repository's
             * retry policy while the failure is one another try can mend, and stores how it ended.
             */
            const follow = Effect.fn("AgentsService.follow")(function* (key: Key) {
                const request = yield* stored(key);
                if (request?.outcome !== null) {
                    return;
                }
                const watched = yield* call((cancellation) =>
                    harness.observeDoc(
                        LiveDoc,
                        request.conversation,
                        {
                            advance: (change) => {
                                const attempt = change.kind === "value" ? change.value.generation?.attempt : undefined;
                                if (attempt !== undefined) {
                                    seen.set(key, Math.max(seen.get(key) ?? 0, attempt));
                                }
                            },
                            end: () => undefined,
                        },
                        cancellation,
                    ),
                );
                yield* Effect.addFinalizer(() => Effect.sync(() => watched?.detach()));
                const attempt = watched?.value.generation?.attempt;
                if (attempt !== undefined) {
                    seen.set(key, Math.max(seen.get(key) ?? 0, attempt));
                }
                const outcome: StoredOutcome = yield* retry(askOnce(key), {
                    waits,
                    worthRetrying: (failure) => failure._tag === "ModelFailed" && failure.retryable,
                }).pipe(
                    Effect.catchTag("ModelFailed", (failed) =>
                        Effect.succeed({ status: "failed", reason: "model error", text: failed.text } as const),
                    ),
                    Effect.catchTag("RetryGaveUp", (gaveUp) =>
                        Effect.succeed({
                            status: "failed",
                            reason: "model error",
                            text: gaveUp.last instanceof ModelFailed ? gaveUp.last.text : "",
                        } as const),
                    ),
                );
                yield* record(key, (known) => ({
                    ...known,
                    attempt: Math.max(known.attempt, seen.get(key) ?? 0),
                    outcome,
                }));
            }, Effect.scoped);

            const scope = yield* Effect.scope;

            /** Follows a request in the background of the layer's scope, the failure of one logged by its name only. */
            const followInBackground = (key: Key) =>
                follow(key).pipe(
                    Effect.catch((failure) =>
                        Effect.logError("A request could not be followed to its end.").pipe(
                            Effect.annotateLogs({ "request.key": key, failure: failure._tag }),
                        ),
                    ),
                    Effect.forkIn(scope),
                );

            // Requests are given one at a time: a key given twice at once makes one conversation.
            const oneAtATime = yield* Semaphore.make(1);

            const answer = Effect.fn("AgentsService.answer")(function* (ask: Ask) {
                const known = yield* stored(ask.requestKey);
                if (known === undefined) {
                    const created = yield* call((cancellation) =>
                        harness.createConversation(
                            {
                                ownership: { kind: "ownerless" },
                                agent: {
                                    model: { provider: model.setting.provider, modelId: model.setting.model },
                                    cwd: ask.folder,
                                },
                            },
                            cancellation,
                        ),
                    );
                    yield* call((cancellation) =>
                        harness.commit(async (tx) => {
                            const submission = await created.submit(tx, {
                                type: "input",
                                content: ask.prompt,
                                requestId: ask.requestKey,
                            });
                            const requests = await tx.doc(Requests);
                            requests.byKey[ask.requestKey] = {
                                conversation: created.id satisfies ConversationId,
                                submission,
                                attempt: 0,
                                outcome: null,
                            };
                        }, cancellation),
                    );
                    yield* followInBackground(ask.requestKey);
                }
                return yield* statusOf(ask.requestKey).pipe(Effect.mapError(() => new AgentsFailed()));
            }, oneAtATime.withPermits(1));

            // A program stopped with requests unfinished continues them: the library resumes each run, and each is
            // followed again to its end.
            yield* Effect.sync(() => {
                harness.resume();
            });
            const unfinished = yield* call((cancellation) => harness.snapshot(Requests, cancellation));
            yield* Effect.forEach(
                Object.entries(unfinished?.byKey ?? {}).filter(([, request]) => request.outcome === null),
                ([key]) => followInBackground(key as Key),
                { discard: true },
            );

            return AgentsService.of({ answer, statusOf });
        }),
    );
}
