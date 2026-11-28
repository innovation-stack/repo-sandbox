import { base } from "@repo-sandbox/eslint-config/base";
import { effect } from "@repo-sandbox/eslint-config/effect";
import { importBans, seams } from "@repo-sandbox/eslint-config/imports";
import { playwrightFor } from "@repo-sandbox/eslint-config/playwright";
import { featureSlices } from "@repo-sandbox/eslint-config/slices";
import { vitest } from "@repo-sandbox/eslint-config/vitest";
import { defineConfig } from "eslint/config";

// A response is decoded by @repo-sandbox/http-api's schemas, so a test fails when the contract and the server disagree.
const undecoded = {
    selector: "CallExpression[callee.property.name='json']",
    message:
        "Decode the response with decodeBody(<schema>, response) from __tests__/support/decode.ts, so the contract is checked.",
};

export default defineConfig(
    base(import.meta.dirname),
    importBans({ layer: "http-server", effect: true }),
    // The Layers table lets main.ts compose db's layers; nothing else in src reaches the database. A file matched by two
    // blocks gets the last one's patterns, so each block lists the seams its files keep.
    importBans({
        layer: "http-server",
        effect: true,
        files: ["src/**"],
        ignores: ["src/main.ts", "src/**/*.test.ts"],
        patterns: [seams.database, seams.tests],
    }),
    importBans({
        layer: "http-server",
        effect: true,
        files: ["src/features/**"],
        ignores: ["src/**/*.test.ts"],
        patterns: [seams.database, seams.tests, seams.domainPorts],
    }),
    importBans({ layer: "http-server", effect: true, files: ["__tests__/**"], patterns: [seams.source] }),
    effect,
    featureSlices(import.meta.dirname),
    vitest,
    playwrightFor({ dir: "__tests__", bans: [undecoded] }),
);
