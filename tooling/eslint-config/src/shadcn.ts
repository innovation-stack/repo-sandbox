import { plugin as shadcn } from "@shadcn/lint";
import { defineConfig } from "eslint/config";

/** Every rule of @shadcn/lint 0.2.1. */
const rules = [
    "no-restyle",
    "no-raw-colors",
    "no-arbitrary-values",
    "no-inline-styles",
    "no-unknown-classes",
    "require-static-classes",
] as const;

/**
 * For ui and web: every class is one the theme generates, with no raw colour, arbitrary value or inline style, and a
 * screen may size and place a component but not restyle it (`no-restyle` allows layout, shadcn's recommended setting).
 * Each layer's theme is read through its `components.json`. The CLI's own files are exempt through
 * `primitivesAsWritten`, never by folder.
 */
export const shadcnLint = defineConfig(
    {
        files: ["**/*.tsx"],
        plugins: { shadcn },
        settings: {
            shadcn: { note: "The theme's classes are in packages/ui/src/styles/theme.css." },
        },
        rules: {
            ...Object.fromEntries(rules.map((rule) => [`shadcn/${rule}`, "error"])),
            "shadcn/no-restyle": ["error", { allow: ["layout"] }],
            "shadcn/no-arbitrary-values": [
                "error",
                {
                    message:
                        "{{className}} hardcodes a value. A one-off dimension is a whole numeric step (w-70); space is a RepoSandbox step (p-spacing-md); a size the design system reuses becomes a token in packages/ui/src/styles/theme.css's @theme static.",
                },
            ],
        },
    },
    // A Foundations page paints each token by its variable, which only an inline style can name.
    { files: ["src/foundations/**"], rules: { "shadcn/no-inline-styles": "off" } },
);

/**
 * The files shadcn's CLI wrote, accepted as written: its structural arbitrary values, the components it wraps, its
 * dynamic classes. Every other file in ui's `src/components/` is held like a screen.
 * @param names each primitive's file name in `src/components/`, without `.tsx`, as `shadcn add` wrote it
 * @returns the config
 */
export const primitivesAsWritten = (names: readonly string[]) =>
    defineConfig({
        files: names.map((name) => `src/components/${name}.tsx`),
        rules: {
            "shadcn/no-restyle": "off",
            "shadcn/no-arbitrary-values": "off",
            "shadcn/require-static-classes": "off",
            "repo-sandbox/theme-sizes": "off",
        },
    });
