import { configDefaults, defineConfig } from "vitest/config";

// The proof a run leaves for shape-and-deliver: JUnit XML in $EVIDENCE_DIR (CI keeps `test-results/`).
const evidence = process.env.EVIDENCE_DIR ?? "test-results";

// A live suite needs the organization `bun run azure:live-check` prepares in Azure, so only that command selects the live
// files, by setting REPO_SANDBOX_LIVE_CHECK; a plain run of the layer leaves them out instead of skipping them.
const live = process.env.REPO_SANDBOX_LIVE_CHECK === "1";

export default defineConfig({
    test: {
        exclude: live ? configDefaults.exclude : [...configDefaults.exclude, "**/*.live.test.ts"],
        reporters: ["default", ["junit", { outputFile: `${evidence}/junit.xml` }]],
    },
});
