import { expect, test } from "@playwright/test";
import { spawnSync } from "node:child_process";

/**
 * Starts the server the way `bun run start` does, with exactly these settings, and waits for it to end.
 * @param settings the environment the process gets, by name
 * @returns how it ended and everything it printed
 */
const startWith = (settings: Readonly<Record<string, string>>) => {
    const run = spawnSync("bun", ["--no-env-file", "src/main.ts"], {
        cwd: new URL("../..", import.meta.url).pathname,
        env: {
            PATH: globalThis.process.env.PATH ?? "",
            HOME: globalThis.process.env.HOME ?? "",
            PORT: "0",
            ...settings,
        },
        timeout: 60_000,
        encoding: "utf8",
    });
    return { exitCode: run.status, output: `${run.stdout}${run.stderr}` };
};

const secret = "postgres://repo_sandbox:s3cr3t-p4ss@localhost:5432/repo_sandbox";

test.describe("the server's settings", () => {
    test("stop the start with a message naming the setting and what to do when the environment is missing, and never print a secret", () => {
        const { exitCode, output } = startWith({ DATABASE_URL: secret });
        expect(exitCode).not.toBe(0);
        expect(output).toContain("APP_ENVIRONMENT");
        expect(output).toMatch(/development or production/);
        expect(output).not.toContain("s3cr3t-p4ss");
    });

    test("stop the start the same way when the environment is neither development nor production, without repeating what was set", () => {
        const { exitCode, output } = startWith({ DATABASE_URL: secret, APP_ENVIRONMENT: "stagingish" });
        expect(exitCode).not.toBe(0);
        expect(output).toContain("APP_ENVIRONMENT");
        expect(output).not.toContain("stagingish");
        expect(output).not.toContain("s3cr3t-p4ss");
    });
});
