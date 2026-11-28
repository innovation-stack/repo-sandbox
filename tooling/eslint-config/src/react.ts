import eslintReact from "@eslint-react/eslint-plugin";
import { defineConfig } from "eslint/config";
import jsxA11y from "eslint-plugin-jsx-a11y-x";
import reactHooks from "eslint-plugin-react-hooks";
import type { TSESLint } from "@typescript-eslint/utils";
import { repoSandbox } from "./rules/plugin";

/** Sizes come from the theme: RepoSandbox's spacing steps, and dimensions on the 4px grid. Why: the rule's comment. */
const themeSizes: TSESLint.FlatConfig.ConfigArray = [
    { files: ["**/*.tsx"], plugins: { "repo-sandbox": repoSandbox }, rules: { "repo-sandbox/theme-sizes": "error" } },
];

/** React layers (ui, web). Why: packages/ui/docs/components.md. */
export const react = [
    ...defineConfig(
        {
            files: ["**/*.tsx"],
            extends: [eslintReact.configs["recommended-type-checked"]],
        },
        reactHooks.configs.flat["recommended-latest"],
        // Markup that can't be accessible fails while it's typed: an image without `alt`, a click handler on a `div`.
        // ui's components map to the element they render, so a screen's `<Button>` is checked as a `<button>`.
        // Why: a test finds an element by role and name.
        {
            files: ["**/*.tsx"],
            extends: [jsxA11y.configs.strict],
            settings: { "jsx-a11y-x": { components: { Button: "button" } } },
        },
    ),
    ...themeSizes,
];
