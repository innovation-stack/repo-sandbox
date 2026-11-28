import { relative } from "node:path";
import { ESLintUtils } from "@typescript-eslint/utils";
import { buildGraph, type Graph, type Layout } from "../journeys/graph";

// What a journey links to, checked where the link is written: each term has one `@definition`, each step a test
// tagged `@step-<n>`, each spec and each tag a journey and a step that exist, and something outside the routes marks
// the code that implements it. These reports read other files, so a lint cache keyed on one file's content would replay
// them stale: `journeys:check` runs this rule alone and with no cache.

/** The graph of the run, built once for every file the run lints. */
const graphs = new Map<string, Graph>();

/**
 * The graph of a layout, built on its first use in this process.
 * @param layout the repository
 * @returns the graph
 */
const graphOf = (layout: Layout) => {
    const key = JSON.stringify(layout);
    const known = graphs.get(key);
    if (known !== undefined) {
        return known;
    }
    const built = buildGraph(layout);
    graphs.set(key, built);
    return built;
};

/** The rule: a file holds no broken journey link. */
export const journeyLinks = ESLintUtils.RuleCreator.withoutDocs<[Layout], "broken">({
    meta: {
        type: "problem",
        docs: { description: "A journey's terms, steps, tests and code link up." },
        schema: [
            {
                type: "object",
                properties: { root: { type: "string" }, web: { type: "string" }, domain: { type: "string" } },
                required: ["root", "web", "domain"],
                additionalProperties: false,
            },
        ],
        messages: { broken: "{{ message }} The root AGENTS.md's Rules say how a journey links up." },
    },
    defaultOptions: [{ root: ".", web: ".", domain: "." }],
    create: (context, [layout]) => ({
        Program: () => {
            const file = relative(layout.root, context.filename);
            for (const problem of graphOf(layout).problems.filter((each) => each.file === file)) {
                context.report({
                    loc: { line: problem.line, column: 0 },
                    messageId: "broken",
                    data: { message: problem.message },
                });
            }
        },
    }),
});
