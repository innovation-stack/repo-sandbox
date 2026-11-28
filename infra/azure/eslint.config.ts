import { base } from "@repo-sandbox/eslint-config/base";
import { effect } from "@repo-sandbox/eslint-config/effect";
import { importBans } from "@repo-sandbox/eslint-config/imports";
import { vitest } from "@repo-sandbox/eslint-config/vitest";
import { defineConfig } from "eslint/config";

// The installer is the one place besides the provisioner's door that manages roles and resources, and signs in to Azure.
export default defineConfig(
    base(import.meta.dirname),
    importBans({
        layer: "infra-azure",
        effect: true,
        allow: ["@azure/arm-authorization", "@azure/arm-msi", "@azure/arm-resources", "@azure/identity"],
    }),
    effect,
    vitest,
);
