import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The broker's features, read as text: type-only imports are imports too.

const features = new URL("../src/features/broker/", import.meta.url);

describe("the broker's features", () => {
    it("import nothing of the Azure layer, an Azure SDK or an Azure provider", () => {
        const files = readdirSync(features).filter((file) => file.endsWith(".ts"));
        expect(files.length).toBeGreaterThan(0);
        for (const file of files) {
            const imports = [...readFileSync(new URL(file, features), "utf8").matchAll(/\bfrom\s+"([^"]+)"/g)].map(
                (found) => found[1] ?? "",
            );
            expect(imports.filter((specifier) => specifier.toLowerCase().includes("azure"))).toEqual([]);
        }
    });
});
