import { defineConfig } from "eslint/config";

// The packages a browser imports (http-api, ui) run on any JavaScript host, so they name no runtime global and
// import no Node built-in. `import.meta` is banned for them in `no-restricted-syntax` (`noImportMeta`), which each
// layer's own block lists because ESLint replaces that rule's options. Why: the root AGENTS.md's Rules.

const runtimeGlobals = ["process", "Bun", "Buffer", "__dirname", "__filename", "require"];

/** No runtime global and no Node built-in in a package's source; its tests and stories are exempt. */
export const isomorphic = defineConfig({
    files: ["src/**"],
    ignores: ["**/*.test.ts", "**/*.test.tsx", "**/*.stories.tsx"],
    rules: {
        "no-restricted-globals": [
            "error",
            ...runtimeGlobals.map((name) => ({
                name,
                message: "This package runs in the browser too: take the value as a parameter, never from the runtime.",
            })),
        ],
        "import-x/no-nodejs-modules": "error",
    },
});
