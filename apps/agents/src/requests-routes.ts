import { RequestKey } from "@repo-sandbox/domain/run/model";
import { Effect, Layer, Schema } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { AgentsService } from "./agents-service";
import { RequestStatus } from "./request-status";

/** What a caller sends to have a prompt answered: its request key, the prompt and the folder the agent works in. */
const AskBody = Schema.Struct({ requestKey: RequestKey, prompt: Schema.String, folder: Schema.String });

const statusResponse = HttpServerResponse.schemaJson(RequestStatus);

/**
 * The program's API: `POST /requests` gives a prompt to an agent and answers with where the request stands, `GET
 * /requests/:key` says where a request stands. It is served on the sandbox's own address and reached only by a command
 * run in the sandbox. Answers carry no prompt: a call that cannot be read is answered with a status and no body, and a
 * request that cannot be found with 404.
 */
export const RequestsRoutes = Layer.mergeAll(
    HttpRouter.add(
        "POST",
        "/requests",
        Effect.gen(function* () {
            const ask = yield* HttpServerRequest.schemaBodyJson(AskBody);
            const status = yield* (yield* AgentsService).answer(ask);
            return yield* statusResponse(status);
        }).pipe(
            Effect.catch((failure) =>
                Effect.succeed(HttpServerResponse.empty({ status: failure._tag === "AgentsFailed" ? 500 : 400 })),
            ),
        ),
    ),
    HttpRouter.add(
        "GET",
        "/requests/:key",
        Effect.gen(function* () {
            const { key } = yield* HttpRouter.schemaPathParams(Schema.Struct({ key: RequestKey }));
            const status = yield* (yield* AgentsService).statusOf(key);
            return yield* statusResponse(status);
        }).pipe(
            Effect.catch((failure) =>
                Effect.succeed(
                    HttpServerResponse.empty({
                        status: failure._tag === "RequestUnknown" ? 404 : failure._tag === "AgentsFailed" ? 500 : 400,
                    }),
                ),
            ),
        ),
    ),
);
