import { defineConfig } from "@inlang/paraglide-js";

export default defineConfig({
    outdir: "./src/lib/paraglide",
    strategy: ["baseLocale"],
    emitGitIgnore: false,
    emitPrettierIgnore: false,
    emitReadme: false,
    emitTsDeclarations: true,
});
