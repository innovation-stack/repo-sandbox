import { base } from "@repo-sandbox/eslint-config/base";
import { effect } from "@repo-sandbox/eslint-config/effect";
import { importBans, seams } from "@repo-sandbox/eslint-config/imports";
import { vitest } from "@repo-sandbox/eslint-config/vitest";
import { defineConfig } from "eslint/config";

export default defineConfig(
    base(import.meta.dirname),
    importBans({ layer: "provisioner", effect: true }),
    // The Layers table lets main.ts compose db's layers; nothing else in src reaches the database.
    importBans({
        layer: "provisioner",
        effect: true,
        files: ["src/**"],
        ignores: ["src/main.ts", "src/**/*.test.ts"],
        patterns: [seams.database, seams.tests],
    }),
    // Every call to Azure's management service goes through the door, which applies the guard rails first.
    importBans({
        layer: "provisioner",
        effect: true,
        allow: ["@azure/arm-authorization", "@azure/arm-resources"],
        files: ["src/providers/azure/door.ts"],
        patterns: [seams.database, seams.tests],
    }),
    // Only the clients file signs in to Azure, as the provisioner, and opens the management clients the door is given.
    importBans({
        layer: "provisioner",
        effect: true,
        allow: ["@azure/arm-authorization", "@azure/arm-resources", "@azure/identity"],
        files: ["src/providers/azure/clients.ts"],
        patterns: [seams.database, seams.tests],
    }),
    effect,
    vitest,
);
