import { base } from "@repo-sandbox/eslint-config/base";
import { importBans } from "@repo-sandbox/eslint-config/imports";
import { defineConfig } from "eslint/config";

export default defineConfig(base(import.meta.dirname), importBans({ layer: "tooling" }));
