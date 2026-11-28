import type { QueryClient } from "@tanstack/react-query";
import type { AppRuntime } from "./api-client";

/** What every route's loader and component can reach: one QueryClient, one runtime. */
export type RouterContext = { readonly queryClient: QueryClient; readonly runtime: AppRuntime };
