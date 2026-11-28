import { AST_NODE_TYPES, ESLintUtils, type TSESTree } from "@typescript-eslint/utils";
import { planningIdentifierIn } from "../planning-identifiers";

// A test's title says the behaviour it proves, in words. A criterion number or a work item id means something only
// while its story is delivered: the tracker and `git blame` keep that link, and shape-and-deliver credits a test to a
// criterion by its title.

const testFunctions = new Set(["it", "test", "describe", "suite"]);

/**
 * The name a test call starts from: `it` in `it("…")`, `it.each(table)("…")` and `test.describe("…")`.
 * @param callee what the call calls
 * @returns the leftmost identifier's name, or undefined for any other callee
 */
const rootName = (callee: TSESTree.Node): string | undefined => {
    if (callee.type === AST_NODE_TYPES.Identifier) {
        return callee.name;
    }
    if (callee.type === AST_NODE_TYPES.MemberExpression) {
        return rootName(callee.object);
    }
    return callee.type === AST_NODE_TYPES.CallExpression ? rootName(callee.callee) : undefined;
};

/**
 * The text of a string literal or an untagged template literal's fixed parts.
 * @param node an argument or a value
 * @returns its text, or undefined when it is neither
 */
const textOf = (node: TSESTree.Node | undefined) => {
    if (node?.type === AST_NODE_TYPES.Literal && typeof node.value === "string") {
        return node.value;
    }
    return node?.type === AST_NODE_TYPES.TemplateLiteral
        ? node.quasis.map((part) => part.value.cooked).join(" ")
        : undefined;
};

/** The rule: a test title or tag that holds a planning identifier is reported. */
export const noPlanningIdentifiers = ESLintUtils.RuleCreator.withoutDocs<[], "found">({
    meta: {
        type: "problem",
        docs: {
            description: "A test's title and tags name its behaviour, never a criterion number or a work item id.",
        },
        schema: [],
        messages: {
            found: "A test's title or tag holds a planning identifier, the {{name}} {{found}}, that means nothing once its story is delivered: state the behaviour in words.",
        },
    },
    defaultOptions: [],
    create: (context) => {
        const check = (node: TSESTree.Node, text: string | undefined) => {
            const identifier = text === undefined ? undefined : planningIdentifierIn(text);
            if (identifier !== undefined) {
                context.report({ node, messageId: "found", data: identifier });
            }
        };
        return {
            CallExpression: (node) => {
                const name = rootName(node.callee);
                if (name !== undefined && testFunctions.has(name)) {
                    check(node.arguments[0] ?? node, textOf(node.arguments[0]));
                }
            },
            Property: (node) => {
                if (node.key.type === AST_NODE_TYPES.Identifier && node.key.name === "tag") {
                    const values =
                        node.value.type === AST_NODE_TYPES.ArrayExpression ? node.value.elements : [node.value];
                    for (const value of values) {
                        check(value ?? node, textOf(value ?? undefined));
                    }
                }
            },
        };
    },
});
