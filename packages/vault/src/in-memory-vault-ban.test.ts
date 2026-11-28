import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const ban = "Only a test imports the in-memory vault.";
const source = 'import { makeInMemoryVault } from "./in-memory-vault";\nexport const vault = makeInMemoryVault;\n';
const eslint = new ESLint({ cwd: new URL("..", import.meta.url).pathname });

const bansFor = async (filePath: string) => {
    const [result] = await eslint.lintText(source, { filePath });
    return (result?.messages ?? []).map((message) => message.message).filter((message) => message.includes(ban));
};

describe("the vault's lint", () => {
    it("refuses the door and a provider importing the in-memory vault, and lets a test import it", async () => {
        expect(await bansFor("src/vaults-at.ts")).toHaveLength(1);
        expect(await bansFor("src/providers/azure-key-vault.ts")).toHaveLength(1);
        expect(await bansFor("src/providers/azure-key-vault.test.ts")).toHaveLength(0);
    }, 60_000);
});
