import { defineConfig } from "eslint/config";
import { inEffectRoot, inEffectSource } from "./syntax";

/**
 * Effect layers: no throw, only `Context.Service`, and layers composed only at the composition roots.
 */
export const effect = defineConfig(
    { files: ["src/**"], rules: { "no-restricted-syntax": ["error", ...inEffectSource] } },
    {
        files: ["src/main.ts", "src/server.ts", "src/testing.ts", "src/client/db.ts", "src/**/*.test.ts"],
        rules: { "no-restricted-syntax": ["error", ...inEffectRoot] },
    },
);
