import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";
import { RateLimited } from "../middleware/rate-limited";

/** What `/health` answers while the api can serve requests. */
export class Health extends Schema.Class<Health>("repo-sandbox/http-api/groups/system/Health")(
    Schema.Struct({
        status: Schema.Literal("ok").annotate({ description: "Always `ok`: an answer at all means the api is up." }),
    }).annotate({ description: "What `/api/health` answers while the api can serve requests." }),
) {}

/** Endpoints about the api itself, at the root of the client: `client.health()`. */
export class SystemGroup extends HttpApiGroup.make("system", { topLevel: true })
    .add(
        HttpApiEndpoint.get("health", "/health", { success: Health })
            .annotate(RateLimited, "exempt")
            .annotateMerge(
                OpenApi.annotations({
                    summary: "Check the api is up",
                    description: "Answers while the api can serve requests, and is never traced.",
                }),
            ),
    )
    .annotateMerge(OpenApi.annotations({ title: "System", description: "The api itself." })) {}
