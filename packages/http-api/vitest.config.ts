import { defineConfig } from "vitest/config";

// The proof a run leaves for shape-and-deliver: JUnit XML in $EVIDENCE_DIR (CI keeps `test-results/`).
const evidence = process.env.EVIDENCE_DIR ?? "test-results";

export default defineConfig({
    test: { reporters: ["default", ["junit", { outputFile: `${evidence}/junit.xml` }]] },
});
