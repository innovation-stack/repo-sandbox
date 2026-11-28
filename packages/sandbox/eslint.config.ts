import { base } from "@repo-sandbox/eslint-config/base";
import { effect } from "@repo-sandbox/eslint-config/effect";
import { importBans } from "@repo-sandbox/eslint-config/imports";
import { vitest } from "@repo-sandbox/eslint-config/vitest";
import { defineConfig } from "eslint/config";

const doorBehind = {
    group: ["../sandboxes-at", "../sandboxes-at.ts", "../azure-sandboxes", "../azure-sandboxes.ts"],
    message: "A provider never imports the door that composes it.",
};
const azure = ["@azure/identity"] as const;
const tests = ["**/*.test.ts"];

export default defineConfig(
    base(import.meta.dirname),
    importBans({ layer: "sandbox", effect: true }),
    // Only the Azure provider's door signs in to Azure; a provider never imports the door that composes it.
    importBans({
        layer: "sandbox",
        effect: true,
        allow: azure,
        files: ["src/azure-sandboxes.ts"],
        ignores: tests,
    }),
    importBans({
        layer: "sandbox",
        effect: true,
        files: ["src/providers/**"],
        ignores: tests,
        patterns: [doorBehind],
    }),
    effect,
    vitest,
);
