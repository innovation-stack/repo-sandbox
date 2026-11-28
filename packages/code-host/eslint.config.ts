import { base } from "@repo-sandbox/eslint-config/base";
import { effect } from "@repo-sandbox/eslint-config/effect";
import { importBans } from "@repo-sandbox/eslint-config/imports";
import { vitest } from "@repo-sandbox/eslint-config/vitest";
import { defineConfig } from "eslint/config";

export default defineConfig(
    base(import.meta.dirname),
    importBans({ layer: "code-host", effect: true }),
    // Only a test reaches the canned provider; the live layer never does.
    importBans({
        layer: "code-host",
        effect: true,
        files: ["src/**"],
        ignores: ["src/testing/**", "**/*.test.ts"],
        patterns: [{ group: ["**/testing/*"], message: "Only a test imports testing/." }],
    }),
    effect,
    vitest,
);
