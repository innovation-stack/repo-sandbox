import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = import.meta.dirname;
const files = ["model.ts", "errors.ts", "ports.ts", "operations.ts"];
const isLower = (char: string) => char >= "a" && char <= "z";
const isDigit = (char: string) => char >= "0" && char <= "9";
const isKebab = (name: string) =>
    isLower(name.charAt(0)) &&
    name.split("-").every((part) => part.length > 0 && part.split("").every((char) => isLower(char) || isDigit(char)));
const capabilities = readdirSync(source, { withFileTypes: true }).filter((entry) => entry.isDirectory());

describe("a capability folder", () => {
    it.each(capabilities.map((entry) => entry.name))(
        "%s is a kebab-case noun that holds only the layout's files",
        (name) => {
            expect(isKebab(name)).toBe(true);
            const unexpected = readdirSync(join(source, name)).filter(
                (file) => !files.includes(file) && !file.endsWith(".test.ts"),
            );
            expect(unexpected).toEqual([]);
        },
    );
});
