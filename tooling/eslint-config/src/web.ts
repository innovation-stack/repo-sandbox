import pluginQuery from "@tanstack/eslint-plugin-query";
import pluginRouter from "@tanstack/eslint-plugin-router";
import { defineConfig } from "eslint/config";
import { inConfigAdapter } from "./syntax";

const transport = "Only src/lib/api-client.ts talks to the network; read server data through Query.";

/** For web: TanStack rules and the network fence. Why: apps/web/docs/server-data.md. */
export const web = defineConfig(
    pluginQuery.configs["flat/recommended"],
    pluginRouter.configs["flat/recommended"],
    { rules: { "@tanstack/query/prefer-query-options": "error" } },
    {
        files: ["src/**"],
        ignores: ["src/lib/api-client.ts"],
        rules: {
            "no-restricted-globals": [
                "error",
                { name: "fetch", message: transport },
                { name: "EventSource", message: transport },
            ],
        },
    },
    { files: ["src/lib/config.ts"], rules: { "no-restricted-syntax": ["error", ...inConfigAdapter] } },
);
