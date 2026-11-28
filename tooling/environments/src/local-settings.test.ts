import { Effect } from "effect";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { prepareEnvFile } from "./env-file";
import type { Environment } from "./environments";
import { repoRoot } from "./run-command";

const folder = mkdtempSync(join(tmpdir(), "local-settings-"));
afterAll(() => {
    rmSync(folder, { recursive: true, force: true });
});

/** An environment whose files sit in the test's folder, named from the repository root as a real one is. */
const environmentIn = (name: string, example: string, local?: string): Environment => {
    const examplePath = join(folder, `${name}.example`);
    const localPath = join(folder, `${name}.local`);
    writeFileSync(examplePath, example);
    if (local !== undefined) {
        writeFileSync(localPath, local);
    }
    return {
        name,
        composeFile: "compose.yaml",
        exampleFile: relative(repoRoot, examplePath),
        envFile: relative(repoRoot, localPath),
        azureIdentitiesAndRoles: false,
        ports: {},
        services: "",
        apps: "",
    };
};

const example = "# what it is for\nAPP_ENVIRONMENT=development\nVAULT_ADDRESS=\n";

describe("the local settings file the dev command reads", () => {
    it("is made from the example when missing, and is only read, never changed, when it exists", async () => {
        const fresh = environmentIn("fresh", example);
        const made = await Effect.runPromise(prepareEnvFile(fresh));
        const kept = environmentIn(
            "kept",
            example,
            "APP_ENVIRONMENT=production\nVAULT_ADDRESS=https://vault.example\n",
        );
        const before = readFileSync(join(repoRoot, kept.envFile), "utf8");
        const read = await Effect.runPromise(prepareEnvFile(kept));

        expect(made.created).toBe(true);
        expect(made.env.APP_ENVIRONMENT).toBe("development");
        expect(read.created).toBe(false);
        expect(read.env.VAULT_ADDRESS).toBe("https://vault.example");
        expect(readFileSync(join(repoRoot, kept.envFile), "utf8")).toBe(before);
    });

    it("stops naming a setting the example gives a value that the local file leaves unset", async () => {
        const failure = await Effect.runPromise(
            prepareEnvFile(environmentIn("unset", example, "VAULT_ADDRESS=\n")).pipe(Effect.flip),
        );

        expect(failure.message).toContain("APP_ENVIRONMENT");
        expect(failure.message).toContain("not set");
    });

    it("stops when a setting is documented twice in the example, and reads a setting only the local file sets", async () => {
        const twice = await Effect.runPromise(
            prepareEnvFile(
                environmentIn(
                    "twice",
                    "APP_ENVIRONMENT=development\nAPP_ENVIRONMENT=production\n",
                    "APP_ENVIRONMENT=development\n",
                ),
            ).pipe(Effect.flip),
        );
        const withAddress = await Effect.runPromise(
            prepareEnvFile(
                environmentIn("address", example, "APP_ENVIRONMENT=development\nBROKER_URL=https://broker.example\n"),
            ),
        );

        expect(twice.message).toContain("APP_ENVIRONMENT");
        expect(withAddress.env.BROKER_URL).toBe("https://broker.example");
    });

    it("has a settings example that documents each setting once", () => {
        const keys = readFileSync(join(repoRoot, ".env.example"), "utf8")
            .split("\n")
            .map((line) => /^\s*#?\s*(?:export\s+)?([A-Z][A-Z0-9_]*)=/.exec(line)?.[1])
            .filter((key): key is string => key !== undefined);

        for (const setting of ["APP_ENVIRONMENT", "PROVISIONER_PROVIDER", "AZURE_CLIENT_ID"]) {
            expect(keys).toContain(setting);
        }
        expect(new Set(keys).size).toBe(keys.length);
    });
});
