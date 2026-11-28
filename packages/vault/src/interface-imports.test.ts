import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The vault layer's interface files, read as text: type-only imports are imports too.

const interfaceFiles = ["vault.ts", "vaults-at.ts"];

const importsOf = (file: string) =>
    [...readFileSync(new URL(file, import.meta.url), "utf8").matchAll(/\bfrom\s+"([^"]+)"/g)].map(
        (found) => found[1] ?? "",
    );

describe("the vault layer's interface files", () => {
    it("import nothing of the Azure layer, an Azure SDK or an Azure provider", () => {
        for (const file of interfaceFiles) {
            const imports = importsOf(file);
            expect(imports.length, `${file} imports something`).toBeGreaterThan(0);
            expect(imports.filter((specifier) => specifier.toLowerCase().includes("azure"))).toEqual([]);
        }
    });
});
