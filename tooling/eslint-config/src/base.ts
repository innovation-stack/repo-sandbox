import js from "@eslint/js";
import type { Linter } from "eslint";
import { defineConfig, globalIgnores } from "eslint/config";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";
import { createNodeResolver, importX } from "eslint-plugin-import-x";
import { configs } from "typescript-eslint";
import { everywhere, inSource } from "./syntax";

const houseRules: Linter.RulesRecord = {
    curly: ["error", "all"],
    eqeqeq: ["error", "always"],
    "no-restricted-syntax": ["error", ...everywhere],
};

/**
 * Typed linting from the layer's tsconfig. A layer whose code runs in the browser keeps Bun's types out of its
 * tsconfig, so its config files are typed by the root tsconfig.config.json instead.
 * @param root the layer's folder
 * @returns parser options that type-check each file against the layer's tsconfig
 */
const languageOptionsFor = (root: string) => ({
    parserOptions: {
        projectService: { allowDefaultProject: ["*.config.ts"], defaultProject: "../../tsconfig.config.json" },
        tsconfigRootDir: root,
    },
});

/**
 * The rules every layer shares: the TypeScript presets, the house rules and the configuration bans.
 * @param root the layer's folder (`import.meta.dirname` of its eslint.config.ts), where its tsconfig lives
 * @returns the config
 */
export const base = (root: string) =>
    defineConfig(
        globalIgnores([
            "**/node_modules/**",
            "**/dist/**",
            "**/storybook-static/**",
            "**/*.gen.ts",
            "**/drizzle/**",
            "**/test-results/**",
            "**/playwright-report/**",
        ]),
        {
            linterOptions: { reportUnusedDisableDirectives: "error", reportUnusedInlineConfigs: "error" },
        },
        js.configs.recommended,
        configs.strictTypeChecked,
        configs.stylisticTypeChecked,
        importX.flatConfigs.recommended,
        importX.flatConfigs.typescript,
        {
            languageOptions: languageOptionsFor(root),
            settings: {
                "import-x/resolver-next": [
                    // A layer's tsconfig `paths` (web's `@/`) resolve like a relative path.
                    createTypeScriptImportResolver({ project: root }),
                    createNodeResolver({ extensions: [".ts", ".tsx"] }),
                ],
            },
            rules: {
                // Typed checks no preset turns on.
                "@typescript-eslint/switch-exhaustiveness-check": "error",
                "@typescript-eslint/strict-boolean-expressions": "error",
                "@typescript-eslint/consistent-type-imports": "error",
                // A package is reached through its name and exports, never a relative path into its folder.
                "import-x/no-relative-packages": "error",
                // TypeScript resolves a relative import without its file extension.
                "import-x/extensions": ["error", "ignorePackages", { ts: "never", tsx: "never" }],
                "@typescript-eslint/consistent-type-definitions": ["error", "type"],
                "@typescript-eslint/prefer-readonly": "error",
                "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", ignoreRestSiblings: true }],
                "@typescript-eslint/restrict-template-expressions": [
                    "error",
                    { allowNumber: true, allowBoolean: true },
                ],
                ...houseRules,
                // Config enters only at a composition root.
                "no-restricted-properties": [
                    "error",
                    { object: "process", property: "env", message: "Read configuration through Effect Config." },
                    { object: "Bun", property: "env", message: "Read configuration through Effect Config." },
                ],
                // A cycle check is slow, so it runs in CI only; turbo.json declares CI as lint's input.
                // eslint-disable-next-line no-restricted-properties -- the lint config is not product code
                "import-x/no-cycle": process.env.CI === undefined ? "off" : "error",
            },
        },
        { files: ["src/**"], rules: { "no-restricted-syntax": ["error", ...inSource] } },
        { files: ["src/main.ts", "*.config.ts"], rules: { "no-restricted-properties": "off" } },
    );
