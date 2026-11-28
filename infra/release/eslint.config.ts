import { base } from "@repo-sandbox/eslint-config/base";
import { effect } from "@repo-sandbox/eslint-config/effect";
import { importBans, seams } from "@repo-sandbox/eslint-config/imports";
import { vitest } from "@repo-sandbox/eslint-config/vitest";
import { defineConfig } from "eslint/config";

export default defineConfig(
    base(import.meta.dirname),
    importBans({ layer: "release", effect: true }),
    // The Layers table lets main.ts compose db's layers; nothing else in src reaches the database.
    importBans({
        layer: "release",
        effect: true,
        files: ["src/**"],
        ignores: ["src/main.ts"],
        patterns: [seams.database, seams.tests],
    }),
    effect,
    vitest,
);
