import { base } from "@repo-sandbox/eslint-config/base";
import { effect } from "@repo-sandbox/eslint-config/effect";
import { importBans, seams } from "@repo-sandbox/eslint-config/imports";
import { featureSlices } from "@repo-sandbox/eslint-config/slices";
import { vitest } from "@repo-sandbox/eslint-config/vitest";
import { defineConfig } from "eslint/config";

// Only a test steers a vault or a code host, or builds a database of its own.
const testOnly = {
    group: [
        "@repo-sandbox/vault/in-memory-vault",
        "@repo-sandbox/code-host/testing",
        "@repo-sandbox/code-host/testing/*",
        "@repo-sandbox/db/testing",
    ],
    message: "Only a test imports the in-memory vault, the test code hosts and the test database.",
};

export default defineConfig(
    base(import.meta.dirname),
    importBans({ layer: "broker", effect: true }),
    // The Layers table lets main.ts compose db's layers; nothing else in src reaches the database. A file matched by two
    // blocks gets the last one's patterns, so each block lists the seams its files keep.
    importBans({
        layer: "broker",
        effect: true,
        files: ["src/main.ts"],
        patterns: [seams.tests, testOnly],
    }),
    importBans({
        layer: "broker",
        effect: true,
        files: ["src/**"],
        ignores: ["src/main.ts", "src/**/*.test.ts"],
        patterns: [seams.database, seams.tests, testOnly],
    }),
    importBans({
        layer: "broker",
        effect: true,
        files: ["src/features/*/handlers.ts"],
        patterns: [seams.database, seams.tests, seams.domainPorts, testOnly],
    }),
    effect,
    featureSlices(import.meta.dirname),
    vitest,
);
