import type { TSESLint } from "@typescript-eslint/utils";
import vitestPlugin from "@vitest/eslint-plugin";
import { defineConfig } from "eslint/config";
import { repoSandbox } from "./rules/plugin";

/** A test's title and tags name its behaviour, never its story: see `planning-identifiers.ts`. */
const titles: TSESLint.FlatConfig.ConfigArray = [
    {
        files: ["**/*.test.ts", "**/*.test.tsx", "**/*.spec.ts"],
        plugins: { "repo-sandbox": repoSandbox },
        rules: { "repo-sandbox/no-planning-identifiers": "error" },
    },
];

/** Colocated tests. */
export const vitest = [
    ...defineConfig({
        files: ["**/*.test.ts", "**/*.test.tsx"],
        extends: [vitestPlugin.configs.recommended],
        rules: { "vitest/expect-expect": ["error", { assertFunctionNames: ["expect"] }] },
    }),
    ...titles,
];
