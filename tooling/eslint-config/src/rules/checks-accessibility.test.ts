import { RuleTester } from "@typescript-eslint/rule-tester";
import { afterAll, describe, it } from "vitest";
import { checksAccessibility } from "./checks-accessibility";

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester();

tester.run("checks-accessibility", checksAccessibility, {
    valid: [
        `test("shows the Run", async ({ page }) => { const run = new RunPage(page); await run.open(); await run.expectAccessible(); });`,
        `test("shows the Run", async ({ page }) => { await expectAccessible(page); });`,
        `test.describe("AC-1: the Run", () => { test("x", async ({ page }) => { await home.expectAccessible(); }); });`,
    ],
    invalid: [
        {
            code: `test("shows the Run", async ({ page }) => { await page.goto("/"); });`,
            errors: [{ messageId: "unchecked" }],
        },
        {
            code: `test.describe("AC-1: x", () => { test("y", async ({ page }) => { await page.goto("/"); }); });`,
            errors: [{ messageId: "unchecked" }],
        },
    ],
});
