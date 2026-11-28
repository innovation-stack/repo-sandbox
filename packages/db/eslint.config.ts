import { base } from "@repo-sandbox/eslint-config/base";
import { effect } from "@repo-sandbox/eslint-config/effect";
import { inEffectSource } from "@repo-sandbox/eslint-config/syntax";
import { importBans, seams } from "@repo-sandbox/eslint-config/imports";
import { dbSlices } from "@repo-sandbox/eslint-config/slices";
import { vitest } from "@repo-sandbox/eslint-config/vitest";
import { defineConfig } from "eslint/config";

const owns = ["drizzle-orm", "drizzle-kit"] as const;

export default defineConfig(
    base(import.meta.dirname),
    importBans({ layer: "db", effect: true, allow: owns, patterns: [seams.domainOperations] }),
    effect,
    // Tables name fields in camelCase and columns in snake_case without writing each twice.
    {
        files: ["src/*/schema/**"],
        ignores: ["src/**/*.test.ts"],
        rules: {
            "no-restricted-syntax": [
                "error",
                ...inEffectSource,
                {
                    selector: "CallExpression[callee.name='pgTable']",
                    message:
                        "Declare the table with snakeCase.table(...), so fields are camelCase and columns snake_case.",
                },
            ],
        },
    },
    dbSlices(import.meta.dirname),
    vitest,
);
