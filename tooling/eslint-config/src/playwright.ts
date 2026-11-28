import { defineConfig } from "eslint/config";
import playwrightPlugin from "eslint-plugin-playwright";
import type { TSESLint } from "@typescript-eslint/utils";
import { repoSandbox } from "./rules/plugin";
import { type Ban, everywhere } from "./syntax";

/**
 * Every test checks its screen with axe.
 * @param dir the folder holding the specs
 * @returns the config
 */
const accessibilityChecked = (dir: string): TSESLint.FlatConfig.ConfigArray => [
    {
        files: [`${dir}/**/*.spec.ts`],
        plugins: { "repo-sandbox": repoSandbox },
        rules: { "repo-sandbox/checks-accessibility": "error" },
    },
];

/** What one test layer adds to the shared rules for its specs. */
type Options = {
    /** Bans the layer adds, such as api-tests' refusal of undecoded responses. */
    readonly bans?: readonly Ban[];
    /** Whether every test must check its screen with axe (e2e). */
    readonly checksAccessibility?: boolean;
    /** The folder holding the specs, from the layer's root; `specs` when absent. */
    readonly dir?: string;
};

/**
 * Playwright specs: elements found by role and name only. A layer's own bans join the shared ones, since ESLint
 * replaces a rule's options instead of merging them.
 * @param options the layer's own bans, and whether its tests check accessibility
 * @returns the config
 */
export const playwrightFor = (options: Options = {}) => {
    const dir = options.dir ?? "specs";
    return [
        ...defineConfig({
            files: [`${dir}/**/*.spec.ts`],
            extends: [playwrightPlugin.configs["flat/recommended"]],
            rules: {
                "playwright/no-raw-locators": "error",
                "no-restricted-syntax": ["error", ...everywhere, ...(options.bans ?? [])],
            },
        }),
        ...(options.checksAccessibility === true ? accessibilityChecked(dir) : []),
    ];
};
