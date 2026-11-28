import { Api } from "@repo-sandbox/http-api";
import { Health } from "@repo-sandbox/http-api/system/group";
import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

/** `/health`: the server can serve requests. */
export const SystemHandlers = HttpApiBuilder.group(Api, "system", (handlers) =>
    handlers.handle("health", () => Effect.succeed(new Health({ status: "ok" }))),
);
