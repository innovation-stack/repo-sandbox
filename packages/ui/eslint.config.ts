import { base } from "@repo-sandbox/eslint-config/base";
import { withStylesheets } from "@repo-sandbox/eslint-config/css";
import { importBans } from "@repo-sandbox/eslint-config/imports";
import { isomorphic } from "@repo-sandbox/eslint-config/isomorphic";
import { react } from "@repo-sandbox/eslint-config/react";
import { primitivesAsWritten, shadcnLint } from "@repo-sandbox/eslint-config/shadcn";
import { uiSlices } from "@repo-sandbox/eslint-config/slices";
import { storybook } from "@repo-sandbox/eslint-config/storybook";
import { inSource, noImportMeta } from "@repo-sandbox/eslint-config/syntax";
import { vitest } from "@repo-sandbox/eslint-config/vitest";

/**
 * The files `shadcn add` wrote, kept as the CLI writes them. A new `add` lists every file its dry run names, here, in
 * the same change.
 */
const shadcnPrimitives = [
    "badge",
    "button",
    "input",
    "label",
    "separator",
    "sheet",
    "sidebar",
    "skeleton",
    "tooltip",
    "dropdown-menu",
    "empty",
    "item",
    "table",
    "kbd",
    "dialog",
    "input-group",
    "textarea",
    "alert-dialog",
    "checkbox",
];

export default withStylesheets(
    base(import.meta.dirname),
    importBans({
        layer: "ui",
        allow: ["@assistant-ui/*"],
        files: ["src/**"],
        patterns: [
            {
                group: ["@tanstack/*", "effect", "effect/*"],
                message: "ui is presentational: data and callbacks arrive as props.",
            },
            {
                group: ["./*.stories", "./*.stories.tsx", "../*/*.stories.tsx"],
                message: "Nothing imports a story: move what both need into the component, or a sibling file.",
            },
        ],
    }),
    isomorphic,
    {
        files: ["src/**"],
        ignores: ["**/*.test.ts", "**/*.test.tsx", "**/*.stories.tsx"],
        rules: { "no-restricted-syntax": ["error", ...inSource, noImportMeta] },
    },
    react,
    shadcnLint,
    uiSlices(import.meta.dirname),
    storybook,
    vitest,
    primitivesAsWritten(shadcnPrimitives),
);
