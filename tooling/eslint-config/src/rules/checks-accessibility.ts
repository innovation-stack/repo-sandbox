import { AST_NODE_TYPES, ESLintUtils, type TSESTree } from "@typescript-eslint/utils";

// Every e2e test checks the screen it reaches with axe, in light and dark, through its page object's
// `expectAccessible()`: a screen can fail where each component on it passes.

/**
 * Whether a value from the tree is a call.
 * @param node any value from the tree
 * @returns true for a CallExpression node
 */
const isCall = (node: unknown): node is TSESTree.CallExpression =>
    typeof node === "object" && node !== null && (node as { type?: unknown }).type === AST_NODE_TYPES.CallExpression;

/**
 * The calls under a node, at any depth.
 * @param node the node to read, such as a test's body
 * @returns every call it holds, in order
 */
const callsIn = (node: unknown): readonly TSESTree.CallExpression[] => {
    if (typeof node !== "object" || node === null) {
        return [];
    }
    return [
        ...(isCall(node) ? [node] : []),
        ...Object.entries(node)
            .filter(([key]) => key !== "parent" && key !== "loc" && key !== "range")
            .flatMap(([, child]) => (Array.isArray(child) ? child.flatMap((each) => callsIn(each)) : callsIn(child))),
    ];
};

/**
 * Whether a call is to `expectAccessible`, on its own or on a page object.
 * @param call the call to test
 * @returns true for `expectAccessible(page)` or `home.expectAccessible()`
 */
const isAccessibilityCheck = (call: TSESTree.CallExpression) =>
    (call.callee.type === AST_NODE_TYPES.Identifier && call.callee.name === "expectAccessible") ||
    (call.callee.type === AST_NODE_TYPES.MemberExpression &&
        call.callee.property.type === AST_NODE_TYPES.Identifier &&
        call.callee.property.name === "expectAccessible");

/** The rule: a `test(…)` that never calls `expectAccessible` is reported, naming the fix. */
export const checksAccessibility = ESLintUtils.RuleCreator.withoutDocs<[], "unchecked">({
    meta: {
        type: "problem",
        docs: { description: "Every e2e test checks its screen with axe, through expectAccessible()." },
        schema: [],
        messages: {
            unchecked:
                "This test never checks its screen with axe. Call its page object's expectAccessible() once the screen shows what the test asserts (apps/web/__tests__/support/accessibility.ts).",
        },
    },
    defaultOptions: [],
    create: (context) => ({
        CallExpression: (node) => {
            const isTest = node.callee.type === AST_NODE_TYPES.Identifier && node.callee.name === "test";
            const body = node.arguments.find(
                (argument) =>
                    argument.type === AST_NODE_TYPES.ArrowFunctionExpression ||
                    argument.type === AST_NODE_TYPES.FunctionExpression,
            );
            if (isTest && body !== undefined && !callsIn(body.body).some((call) => isAccessibilityCheck(call))) {
                context.report({ node, messageId: "unchecked" });
            }
        },
    }),
});
