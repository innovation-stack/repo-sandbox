import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { ExclusionPath } from "./model";

const accepted = (path: string) => () => Schema.decodeSync(ExclusionPath)(path);

describe("an exclusion path", () => {
    it.each(["README.md", "src/lib/money.ts", "docs/with space/né.md", "a".repeat(4096)])("accepts %j", (path) => {
        expect(accepted(path)).not.toThrow();
    });

    it.each(["", "/src", "src/", "src//lib", "src/./lib", "../src", "src/..", "a\u0000b", "a\nb", "a".repeat(4097)])(
        "refuses %j",
        (path) => {
            expect(accepted(path)).toThrow();
        },
    );
});
