import { configDefaults, defineConfig } from "vitest/config";

// `__tests__` holds the black-box suite, which Playwright runs.
export default defineConfig({
    test: {
        exclude: [...configDefaults.exclude, "__tests__/**"],
        reporters: ["default", ["junit", { outputFile: `${process.env.EVIDENCE_DIR ?? "test-results"}/unit.xml` }]],
    },
});
