import { RuleTester } from "@typescript-eslint/rule-tester";
import { afterAll, describe, it } from "vitest";
import { noPlanningIdentifiers } from "./no-planning-identifiers";

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester();

tester.run("no-planning-identifiers", noPlanningIdentifiers, {
    valid: [
        'it("lists only the projects of the organization in scope", () => {});',
        'describe("the project repository", () => {});',
        'test.describe("Choosing a theme applies it at once", () => {});',
        'it.each([1])("keeps step #%s", () => {});',
        'test("keeps @definition tags", { tag: ["@slow"] }, () => {});',
        'const label = "AC-1";',
    ],
    invalid: [
        { code: 'it("AC-2 lists only the projects", () => {});', errors: [{ messageId: "found" }] },
        { code: 'describe("@106 the project repository", () => {});', errors: [{ messageId: "found" }] },
        { code: 'it.each([1])("AC-4 refuses %s", () => {});', errors: [{ messageId: "found" }] },
        { code: "test.describe(`@80 Choosing a theme`, () => {});", errors: [{ messageId: "found" }] },
        {
            code: 'test("x", { tag: ["@AC-2", "@80"] }, () => {});',
            errors: [{ messageId: "found" }, { messageId: "found" }],
        },
    ],
});
