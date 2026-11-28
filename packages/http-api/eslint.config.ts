import { base } from "@repo-sandbox/eslint-config/base";
import { effect } from "@repo-sandbox/eslint-config/effect";
import { importBans, seams } from "@repo-sandbox/eslint-config/imports";
import { isomorphic } from "@repo-sandbox/eslint-config/isomorphic";
import { httpApiSlices } from "@repo-sandbox/eslint-config/slices";
import { inEffectSource, noImportMeta } from "@repo-sandbox/eslint-config/syntax";
import { vitest } from "@repo-sandbox/eslint-config/vitest";
import { defineConfig } from "eslint/config";

export default defineConfig(
    base(import.meta.dirname),
    importBans({ layer: "http-api", effect: true, patterns: [seams.domainBehind] }),
    effect,
    isomorphic,
    {
        files: ["src/**"],
        ignores: ["**/*.test.ts"],
        rules: { "no-restricted-syntax": ["error", ...inEffectSource, noImportMeta] },
    },
    httpApiSlices(import.meta.dirname),
    vitest,
);
