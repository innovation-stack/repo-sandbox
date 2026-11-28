import type { RequestKey } from "@repo-sandbox/domain/run/model";
import { Duration, Effect, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { RequestStatus } from "./request-status";

// What the commands that call the running program use: the same API, over its own address.

type Key = typeof RequestKey.Type;

/** The program did not answer, or answered with something that is not a status. */
class ProgramUnreachable extends Schema.TaggedError<ProgramUnreachable>()("ProgramUnreachable", {}) {}

/**
 * Gives a prompt to the running program.
 * @param port the program's port
 * @param ask the request key, the prompt and the folder
 * @param ask.requestKey the request key
 * @param ask.prompt the prompt
 * @param ask.folder the folder the agent works in
 * @returns where the request stands, or `ProgramUnreachable`
 */
export const askProgram = Effect.fn("RequestsClient.ask")(
    function* (port: number, ask: { readonly requestKey: Key; readonly prompt: string; readonly folder: string }) {
        const client = yield* HttpClient.HttpClient;
        const response = yield* client.execute(
            HttpClientRequest.post(`http://127.0.0.1:${String(port)}/requests`).pipe(
                HttpClientRequest.bodyJsonUnsafe(ask),
            ),
        );
        return yield* HttpClientResponse.schemaBodyJson(RequestStatus)(
            yield* HttpClientResponse.filterStatusOk(response),
        );
    },
    Effect.mapError(() => new ProgramUnreachable()),
);

/**
 * Asks the running program where a request stands.
 * @param port the program's port
 * @param key the request key
 * @returns the status, or `ProgramUnreachable`, which includes a request the program does not know
 */
const statusFromProgram = Effect.fn("RequestsClient.status")(
    function* (port: number, key: Key) {
        const client = yield* HttpClient.HttpClient;
        const response = yield* client.get(`http://127.0.0.1:${String(port)}/requests/${key}`);
        return yield* HttpClientResponse.schemaBodyJson(RequestStatus)(
            yield* HttpClientResponse.filterStatusOk(response),
        );
    },
    Effect.mapError(() => new ProgramUnreachable()),
);

/**
 * Reads a request's status until it is no longer running, or until the time is spent: a command call in a sandbox ends
 * after 600 seconds, so a caller that waits less is told `running` and asks again.
 * @param port the program's port
 * @param key the request key
 * @param within how long to wait
 * @returns the last status read
 */
export const waitForRequest = Effect.fn("RequestsClient.wait")(function* (
    port: number,
    key: Key,
    within: Duration.Duration,
) {
    const deadline = Date.now() + Duration.toMillis(within);
    let status = yield* statusFromProgram(port, key);
    while (status.status === "running" && Date.now() < deadline) {
        yield* Effect.sleep(Duration.seconds(1));
        status = yield* statusFromProgram(port, key);
    }
    return status;
});
