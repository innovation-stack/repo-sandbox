import { base } from "@repo-sandbox/eslint-config/base";
import { effect } from "@repo-sandbox/eslint-config/effect";
import { importBans } from "@repo-sandbox/eslint-config/imports";
import { vitest } from "@repo-sandbox/eslint-config/vitest";
import { defineConfig } from "eslint/config";

const doorBehind = {
    group: ["../vaults-at", "../vaults-at.ts"],
    message: "A provider never imports the door that composes it.",
};
const inMemory = {
    group: ["**/in-memory-vault", "**/in-memory-vault.ts", "@repo-sandbox/vault/in-memory-vault"],
    message: "Only a test imports the in-memory vault.",
};
const azure = ["@azure/identity", "@azure/keyvault-secrets"] as const;
const tests = ["**/*.test.ts"];

export default defineConfig(
    base(import.meta.dirname),
    importBans({ layer: "vault", effect: true }),
    // Only a test imports the in-memory vault, and only a provider talks to Azure; a provider never imports the door
    // that composes it. A file matched by two blocks gets the last one's patterns, so each block lists every ban.
    importBans({ layer: "vault", effect: true, files: ["src/**"], ignores: tests, patterns: [inMemory] }),
    importBans({
        layer: "vault",
        effect: true,
        allow: azure,
        files: ["src/providers/**"],
        ignores: tests,
        patterns: [doorBehind, inMemory],
    }),
    importBans({
        layer: "vault",
        effect: true,
        allow: azure,
        files: ["src/providers/**/*.test.ts"],
        patterns: [doorBehind],
    }),
    effect,
    vitest,
);
