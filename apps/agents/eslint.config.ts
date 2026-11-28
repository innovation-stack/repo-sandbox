import { base } from "@repo-sandbox/eslint-config/base";
import { effect } from "@repo-sandbox/eslint-config/effect";
import { importBans, seams } from "@repo-sandbox/eslint-config/imports";
import { vitest } from "@repo-sandbox/eslint-config/vitest";
import { defineConfig } from "eslint/config";

export default defineConfig(
    base(import.meta.dirname),
    importBans({ layer: "agents", effect: true }),
    // Only a test imports the stand-in model, which answers in place of the real one.
    importBans({
        layer: "agents",
        effect: true,
        files: ["src/**"],
        ignores: ["src/testing/**", "src/**/*.test.ts"],
        patterns: [seams.tests, { group: ["**/testing/*"], message: "Only a test imports src/testing/." }],
    }),
    effect,
    vitest,
);
