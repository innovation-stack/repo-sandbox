import { expect, test } from "vitest";
import { brokenRules } from "./name-rules";

test("each rule of the domain's project name maps to its own reason", () => {
    expect(brokenRules("Billing 2")).toEqual([]);
    expect(brokenRules("")).toEqual(["empty", "characters"]);
    expect(brokenRules("x".repeat(21))).toEqual(["tooLong"]);
    expect(brokenRules("a-b")).toEqual(["characters"]);
    expect(brokenRules(" a")).toEqual(["spaces"]);
    expect(brokenRules("é".repeat(20))).toEqual([]);
    expect(brokenRules("e\u0301".repeat(20))).toEqual([]);
});
