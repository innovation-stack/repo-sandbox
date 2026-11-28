import { defineConfig } from "eslint/config";
import { base } from "./src/base";
import { importBans } from "./src/imports";

export default defineConfig(base(import.meta.dirname), importBans({ layer: "tooling" }));
