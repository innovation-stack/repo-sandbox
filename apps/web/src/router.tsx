import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { Layer, ManagedRuntime } from "effect";
import { FetchHttpClient } from "effect/http";
import { ApiClient } from "./lib/api-client";
import { routeTree } from "./routeTree.gen";

// The composition root: one QueryClient and one runtime, handed to every route through router context.
const queryClient = new QueryClient();
const runtime = ManagedRuntime.make(ApiClient.layer.pipe(Layer.provide(FetchHttpClient.layer)));

/** The app's router. */
export const router = createRouter({ routeTree, context: { queryClient, runtime }, defaultPreload: "intent" });

declare module "@tanstack/react-router" {
    // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- module augmentation merges only interfaces
    interface Register {
        router: typeof router;
    }
}
