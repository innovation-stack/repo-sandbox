// A stand-in for the model's endpoint, for the checks that cannot make the real model do what they need: answer with
// the rate limit for as long as it is asked, or answer slowly enough to be stopped in the middle of. It speaks the one
// call the library makes to an Azure OpenAI deployment (the Responses API, streamed) and nothing else.

/** What the stand-in does with every call it receives. */
export type StandInBehaviour =
    | { readonly kind: "answers"; readonly text: string; readonly afterMs?: number }
    | { readonly kind: "rate limited"; readonly text: string };

/** A running stand-in: where it listens, how often it was called, and how to stop it. */
export type StandInModel = {
    /** The endpoint to give the program as its model's base URL; the library adds `/responses`. */
    readonly baseUrl: string;
    /** How many calls the stand-in has received. */
    readonly asked: () => number;
    /** The path each call went to and the model its body named, in the order received. */
    readonly calls: () => readonly { readonly path: string; readonly model: string | undefined }[];
    readonly stop: () => void;
};

const events = (text: string) => {
    const message = { type: "message", id: "msg_1", role: "assistant", status: "completed" };
    const part = { type: "output_text", text, annotations: [] };
    return [
        { type: "response.created", response: { id: "resp_1", object: "response", status: "in_progress", output: [] } },
        {
            type: "response.output_item.added",
            output_index: 0,
            item: { ...message, status: "in_progress", content: [] },
        },
        {
            type: "response.content_part.added",
            item_id: "msg_1",
            output_index: 0,
            content_index: 0,
            part: { ...part, text: "" },
        },
        { type: "response.output_text.delta", item_id: "msg_1", output_index: 0, content_index: 0, delta: text },
        { type: "response.output_text.done", item_id: "msg_1", output_index: 0, content_index: 0, text },
        { type: "response.content_part.done", item_id: "msg_1", output_index: 0, content_index: 0, part },
        { type: "response.output_item.done", output_index: 0, item: { ...message, content: [part] } },
        {
            type: "response.completed",
            response: {
                id: "resp_1",
                object: "response",
                status: "completed",
                output: [{ ...message, content: [part] }],
                usage: {
                    input_tokens: 9,
                    output_tokens: 3,
                    total_tokens: 12,
                    input_tokens_details: { cached_tokens: 0 },
                    output_tokens_details: { reasoning_tokens: 0 },
                },
            },
        },
    ];
};

/**
 * Starts the stand-in on a free port of this machine's own address.
 * @param behaviour what every call is answered with
 * @returns the running stand-in
 */
export const startStandInModel = (behaviour: StandInBehaviour): StandInModel => {
    let received = 0;
    const calls: { path: string; model: string | undefined }[] = [];
    const server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch: async (request) => {
            received += 1;
            const asked: unknown = await request.json().catch(() => undefined);
            calls.push({
                path: new URL(request.url).pathname,
                model:
                    typeof asked === "object" && asked !== null && "model" in asked && typeof asked.model === "string"
                        ? asked.model
                        : undefined,
            });
            if (behaviour.kind === "rate limited") {
                return Response.json(
                    { error: { code: "429", message: behaviour.text } },
                    { status: 429, headers: { "retry-after-ms": "10" } },
                );
            }
            if (behaviour.afterMs !== undefined) {
                await Bun.sleep(behaviour.afterMs);
            }
            const body = events(behaviour.text)
                .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
                .join("");
            return new Response(body, { headers: { "content-type": "text/event-stream" } });
        },
    });
    return {
        baseUrl: `http://127.0.0.1:${String(server.port)}/openai/v1`,
        asked: () => received,
        calls: () => calls,
        stop: () => {
            void server.stop(true);
        },
    };
};
