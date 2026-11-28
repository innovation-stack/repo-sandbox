import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildGraph, ownCodeOf, touching, unusedTerms } from "./graph";

// The repository's own journeys are all linked, so only a repository written to break each link shows that the graph
// reports it.

const root = mkdtempSync(join(tmpdir(), "journey-graph-"));
afterAll(() => {
    rmSync(root, { recursive: true, force: true });
});

const files: Record<string, string> = {
    "domain/src/shop/model.ts": `
/** @definition A Basket is what a person means to buy; it is not an order. */
export const Basket = 1;
/** @definition A Basket line is one thing in a Basket. */
export class BasketLine {}
/** @definition An Order is a Basket that was paid. */
export type Order = { readonly id: string };
`,
    "domain/src/stock/model.ts": `
/** @definition An Order is a request to a supplier. */
export const Order = 2;
`,
    "domain/src/shop/model.test.ts": "",
    "web/src/routes/shop.tsx": `import { BasketPanel } from "@/features/basket/panel";
import { Elsewhere } from "@/features/other/elsewhere";
/**
 * @user-journey fill-a-basket Fill a basket
 * A person keeps what they mean to buy.
 * Steps:
 * 1. They add a thing.
 * 2. They remove it.
 * Terms: Basket, Basket line
 * @user-journey pay Pay
 * A person pays.
 * Steps:
 * 1. They pay.
 * Terms: Order, Receipt
 * @user-journey fill-a-basket Fill a basket again
 * Twice.
 * Steps:
 * 1. Again.
 * Terms: None
 */
export const Route = createFileRoute("/shop")({ component: Shop });
`,
    "web/src/features/basket/panel.tsx": `import { Button } from "@repo-sandbox/ui/components/button";
import { lineOf } from "./line";
/**
 * The basket.
 * @user-journey fill-a-basket
 * @user-journey checkout
 */
export const BasketPanel = 1;
`,
    "web/src/features/basket/line.ts": `export const lineOf = 1;`,
    "web/src/features/other/elsewhere.tsx": `export const Elsewhere = 1;`,
    "web/__tests__/journeys/fill-a-basket.spec.ts": `
test.describe("Fill a basket", () => {
    test("adding shows the thing", { tag: "@step-1" }, async () => {});
    test("an untagged test", async () => {});
    test("a step that is not there", { tag: ["@step-1", "@step-7"] }, async () => {});
});
`,
    "web/__tests__/journeys/refund.spec.ts": `test("a refund", { tag: "@step-1" }, async () => {});`,
};

for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
}

const graph = buildGraph({ root, web: "web", domain: "domain" });
const problems = graph.problems.map((problem) => `${problem.file}:${String(problem.line)} ${problem.message}`);
const reported = (file: string, fragment: string) =>
    problems.some((problem) => problem.startsWith(file) && problem.includes(fragment));

describe("the journey graph", () => {
    it("reads each journey once, with its steps, terms and the files that mark it", () => {
        const basket = graph.journeys.get("fill-a-basket");
        expect(basket?.steps.map((step) => step.n)).toEqual([1, 2]);
        expect(basket?.terms).toEqual(["Basket", "Basket line"]);
        expect(basket?.references.map((each) => each.file)).toEqual(["web/src/features/basket/panel.tsx"]);
        expect(graph.tests.get("fill-a-basket")?.map((test) => test.steps)).toEqual([[1], [], [1, 7]]);
    });

    it("reports every link that does not hold, where it is written", () => {
        expect(reported("web/src/routes/shop.tsx:15", "already described")).toBe(true);
        expect(reported("web/src/features/basket/panel.tsx:6", "No journey is described with the id checkout")).toBe(
            true,
        );
        expect(reported("web/src/routes/shop.tsx:8", "Step 2 of fill-a-basket has no test")).toBe(true);
        expect(reported("web/__tests__/journeys/fill-a-basket.spec.ts:4", "names no step")).toBe(true);
        expect(reported("web/__tests__/journeys/fill-a-basket.spec.ts:5", "has no step 7")).toBe(true);
        expect(reported("web/__tests__/journeys/refund.spec.ts:1", "No journey is described with the id refund")).toBe(
            true,
        );
        expect(reported("web/src/routes/shop.tsx:10", "pay has no spec")).toBe(true);
        expect(reported("web/src/routes/shop.tsx:10", "Nothing marks the code that implements pay")).toBe(true);
        expect(reported("web/src/routes/shop.tsx:10", `"Order" of pay matches`)).toBe(true);
        expect(reported("web/src/routes/shop.tsx:10", `"Receipt" of pay has no`)).toBe(true);
        expect(problems).toHaveLength(10);
    });

    it("bounds a journey's own code to what its marked files import, naming what they share", () => {
        const own = ownCodeOf(graph, graph.journeys.get("fill-a-basket") ?? expect.fail("no journey"));
        expect(own.routes).toEqual(["web/src/routes/shop.tsx"]);
        expect(own.files.map((each) => each.file)).toEqual([
            "web/src/features/basket/line.ts",
            "web/src/features/basket/panel.tsx",
        ]);
        expect(own.shared).toEqual([{ name: "@repo-sandbox/ui", modules: ["components/button"] }]);
    });

    it("names the journeys a change touches, and the terms no journey names", () => {
        expect(touching(graph, ["domain/src/shop/model.test.ts", "web/src/features/basket/line.ts"])).toEqual([
            {
                id: "fill-a-basket",
                why: ["own code web/src/features/basket/line.ts", "term Basket", "term Basket line"],
            },
            { id: "pay", why: ["term Order"] },
        ]);
        expect(unusedTerms(graph).map((each) => each.symbol)).toEqual([]);
    });
});
