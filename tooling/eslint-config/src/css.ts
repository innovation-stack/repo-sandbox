import css from "@eslint/css";
import { defineConfig } from "eslint/config";
import { tailwind4 } from "tailwind-csstree";

/** The files the JavaScript and TypeScript rules read; a stylesheet gets only the CSS rules. */
const code = ["**/*.ts", "**/*.tsx", "**/*.js", "**/*.mjs"];

/**
 * A layer's config with its stylesheets linted too: valid properties, at-rules and custom-property names, and no
 * `!important`, parsed with Tailwind 4's syntax. A declaration the browser can't parse is dropped without a word, so
 * lint has to read CSS. Every other config is scoped to code files, since JavaScript rules can't read CSS.
 * @param configs the layer's code configs, as it would pass them to `defineConfig`
 * @returns the config
 */
export const withStylesheets = (...configs: Parameters<typeof defineConfig>) =>
    defineConfig(
        // Flattened first: an extended config may not itself extend.
        { files: code, extends: defineConfig(...configs) },
        {
            files: ["**/*.css"],
            plugins: { css },
            language: "css/css",
            languageOptions: { customSyntax: tailwind4 },
            extends: ["css/recommended"],
        },
    );
