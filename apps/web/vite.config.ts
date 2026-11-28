import { paraglideVitePlugin } from "@inlang/paraglide-js";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

// In development the api runs beside Vite, which proxies /api to it, so both share one origin. In production the ingress routes /api the same way.

export default defineConfig({
    plugins: [
        paraglideVitePlugin({ project: "./project.inlang", outputStructure: "message-modules" }),
        tanstackRouter({ target: "react", autoCodeSplitting: true }),
        react(),
        tailwindcss(),
    ],
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    test: {
        exclude: [...configDefaults.exclude, "__tests__/**"],
        // The proof a run leaves for shape-and-deliver; Playwright writes junit.xml beside it.
        reporters: ["default", ["junit", { outputFile: `${process.env.EVIDENCE_DIR ?? "test-results"}/unit.xml` }]],
    },
    server: { proxy: { "/api": { target: process.env.API_ORIGIN ?? "http://localhost:4000", changeOrigin: false } } },
});
