import { meta, rules } from "eslint-plugin-storybook";
import type { TSESLint } from "@typescript-eslint/utils";

// The plugin is typed with @typescript-eslint/utils' rule shape, which ESLint 10's own Plugin type rejects.
const plugin: TSESLint.FlatConfig.Plugin = { meta, rules };

// The plugin's own flat preset does not type-check under exactOptionalPropertyTypes, so its rules are listed here.
const storyRules = [
    "await-interactions",
    "context-in-play-function",
    "default-exports",
    "hierarchy-separator",
    "no-redundant-story-name",
    "no-renderer-packages",
    "prefer-pascal-case",
    "story-exports",
    "use-storybook-expect",
    "use-storybook-testing-library",
];

/** Stories. */
export const storybook: TSESLint.FlatConfig.ConfigArray = [
    {
        files: ["**/*.stories.tsx"],
        plugins: { storybook: plugin },
        rules: {
            ...Object.fromEntries(storyRules.map((rule) => [`storybook/${rule}`, "error"])),
            "import-x/no-anonymous-default-export": "off",
            "react-hooks/rules-of-hooks": "off",
        },
    },
    {
        files: [".storybook/main.ts"],
        plugins: { storybook: plugin },
        rules: { "storybook/no-uninstalled-addons": "error" },
    },
];
