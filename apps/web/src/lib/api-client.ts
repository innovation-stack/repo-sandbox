import { Api } from "@repo-sandbox/http-api";
import { Context, Effect, Layer, type ManagedRuntime } from "effect";
import { HttpApiClient } from "effect/http-api";
import { webConfig } from "./config";

// The only module that talks to the network: everything else reads server data through Query.

/** The typed client of `@repo-sandbox/http-api`. */
export class ApiClient extends Context.Service<ApiClient, HttpApiClient.ForApi<typeof Api>>()(
    "repo-sandbox/web/lib/api-client/ApiClient",
) {
    /** Needs an `HttpClient`; router.tsx provides it. */
    static readonly layer = Layer.effect(
        ApiClient,
        // Read the page's origin when the layer is built, in the browser, not when this module loads.
        Effect.suspend(() =>
            HttpApiClient.make(Api, {
                baseUrl: webConfig.apiOrigin === "" ? window.location.origin : webConfig.apiOrigin,
            }),
        ),
    );
}

/** The one runtime the app runs Effects with, held in router context. */
export type AppRuntime = ManagedRuntime.ManagedRuntime<ApiClient, never>;
