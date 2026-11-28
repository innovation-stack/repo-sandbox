import { testPorts } from "@repo-sandbox/test-services/ports";
import { defineConfig, devices } from "@playwright/test";

// with-stack has started the server and web on a migrated Postgres, and stops them. Each test's video stays under the
// 10 MB a pull request can attach.
const evidence = process.env.EVIDENCE_DIR ?? "test-results";
const web = `http://localhost:${String(testPorts.web)}`;

export default defineConfig({
    testDir: "__tests__",
    outputDir: `${evidence}/artifacts`,
    forbidOnly: true,
    reporter: [
        ["list"],
        ["json", { outputFile: `${evidence}/report.json` }],
        ["junit", { outputFile: `${evidence}/junit.xml` }],
        ["../../tooling/test-services/src/reporters/proof.ts"],
    ],
    use: {
        ...devices["Desktop Chrome"],
        baseURL: web,
        reducedMotion: "reduce",
        video: { mode: "on", size: { width: 1280, height: 720 } },
    },
});
