import { testPorts } from "@repo-sandbox/test-services/ports";
import { defineConfig } from "@playwright/test";

// with-postgres has started and migrated Postgres and set DATABASE_URL; webServer starts the server on it and stops it.
const evidence = process.env.EVIDENCE_DIR ?? "test-results";
const serverUrl = `http://localhost:${String(testPorts.httpServer)}`;

export default defineConfig({
    testDir: "__tests__",
    outputDir: `${evidence}/artifacts`,
    forbidOnly: true,
    // A server that starts carries on every deletion under way in the shared database, so files that start servers
    // run one after another: another file's server would otherwise settle a project the test is still watching.
    workers: 1,
    reporter: [
        ["list"],
        ["junit", { outputFile: `${evidence}/junit.xml` }],
        ["../../tooling/test-services/src/reporters/proof.ts"],
    ],
    use: { baseURL: serverUrl },
    webServer: {
        command: "bun run start",
        url: `${serverUrl}/api/health`,
        reuseExistingServer: false,
        env: { PORT: String(testPorts.httpServer) },
    },
});
