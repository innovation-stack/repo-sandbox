import { describe, expect, it } from "vitest";
import { keysSetTwice } from "./env-file";

describe("the settings example", () => {
    it("documents each key once, a commented example not counting", () => {
        expect(keysSetTwice("A=1\n# B=2\nC=\n")).toEqual([]);
    });

    it("names a key it sets twice", () => {
        expect(keysSetTwice("A=1\nB=2\nA=3\n")).toEqual(["A"]);
    });
});
