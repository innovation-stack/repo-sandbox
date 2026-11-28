import { parser } from "typescript-eslint";
import { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import { inSource, noImportMeta } from "./syntax";

const lint = (code: string, bans = inSource) =>
    new Linter()
        .verify(
            code,
            [
                {
                    files: ["**/*.ts"],
                    languageOptions: { parser },
                    rules: { "no-restricted-syntax": ["error", ...bans] },
                },
            ],
            "source.ts",
        )
        .map((message) => message.message);

describe("the import.meta bans", () => {
    it("lets a source file locate itself", () => {
        expect(lint('const a = import.meta.dirname; const b = new URL("./x", import.meta.url);')).toEqual([]);
    });

    it("refuses configuration read from the build", () => {
        expect(lint("const a = import.meta.env.MODE;")).toHaveLength(1);
    });

    it.each(["main", "hot", "glob"])("refuses import.meta.%s in a source file", (name) => {
        expect(lint(`const a = import.meta.${name};`)).toHaveLength(1);
    });

    it("refuses every import.meta in a package a browser imports", () => {
        const bans = [...inSource, noImportMeta];
        expect(lint("const a = import.meta.dirname;", bans)).toHaveLength(1);
        expect(lint("const a = 1;", bans)).toEqual([]);
    });
});
