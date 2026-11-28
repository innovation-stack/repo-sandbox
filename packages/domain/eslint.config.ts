import { base } from "@repo-sandbox/eslint-config/base";
import { effect } from "@repo-sandbox/eslint-config/effect";
import { importBans } from "@repo-sandbox/eslint-config/imports";
import { isomorphic } from "@repo-sandbox/eslint-config/isomorphic";
import { domainSlices } from "@repo-sandbox/eslint-config/slices";
import { inEffectSource, noImportMeta } from "@repo-sandbox/eslint-config/syntax";
import { definitions } from "@repo-sandbox/eslint-config/vocabulary";
import { vitest } from "@repo-sandbox/eslint-config/vitest";
import { defineConfig } from "eslint/config";

export default defineConfig(
    base(import.meta.dirname),
    importBans({ layer: "domain", effect: true }),
    effect,
    isomorphic,
    {
        files: ["src/**"],
        ignores: ["**/*.test.ts"],
        rules: { "no-restricted-syntax": ["error", ...inEffectSource, noImportMeta] },
    },
    domainSlices(import.meta.dirname),
    definitions,
    vitest,
);
