import { describe, expect, it } from "vitest";

/** The provisioner started the way `bun run start` does, with exactly these settings, until it ends. */
const startWith = (settings: Readonly<Record<string, string>>) => {
    const run = Bun.spawnSync(["bun", "--no-env-file", "src/main.ts"], {
        cwd: new URL("..", import.meta.url).pathname,
        env: { PATH: globalThis.process.env.PATH ?? "", HOME: globalThis.process.env.HOME ?? "", ...settings },
        timeout: 60_000,
    });
    return { exitCode: run.exitCode, output: `${run.stdout.toString()}${run.stderr.toString()}` };
};

const secret = "postgres://repo_sandbox:s3cr3t-p4ss@localhost:5432/repo_sandbox";

describe("the provisioner's settings", { timeout: 30_000 }, () => {
    it("stop the start with a message naming the setting and what to do when the environment is missing, and never print a secret", () => {
        const { exitCode, output } = startWith({ DATABASE_URL: secret });

        expect(exitCode).not.toBe(0);
        expect(output).toContain("APP_ENVIRONMENT");
        expect(output).toMatch(/development or production/);
        expect(output).not.toContain("s3cr3t-p4ss");
    });

    it("stop the start the same way when the environment is neither development nor production, without repeating what was set", () => {
        const { exitCode, output } = startWith({ DATABASE_URL: secret, APP_ENVIRONMENT: "stagingish" });

        expect(exitCode).not.toBe(0);
        expect(output).toContain("APP_ENVIRONMENT");
        expect(output).not.toContain("stagingish");
        expect(output).not.toContain("s3cr3t-p4ss");
    });

    it("stop the start with a message naming the provider setting and what to do when the provider is missing or unknown, never repeating what was set", () => {
        for (const settings of [{}, { PROVISIONER_PROVIDER: "elsewhere" }]) {
            const { exitCode, output } = startWith({
                DATABASE_URL: secret,
                APP_ENVIRONMENT: "development",
                ...settings,
            });

            expect(exitCode).not.toBe(0);
            expect(output).toContain("PROVISIONER_PROVIDER");
            expect(output).toMatch(/azure or in-memory/);
            expect(output).not.toContain("elsewhere");
            expect(output).not.toContain("s3cr3t-p4ss");
        }
    });
});
