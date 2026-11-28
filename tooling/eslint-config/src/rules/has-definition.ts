import { AST_NODE_TYPES, AST_TOKEN_TYPES, ESLintUtils, type TSESTree } from "@typescript-eslint/utils";
import { tagText } from "./jsdoc-tag";

// Every export of a domain layer's model.ts is a business term, and its meaning lives on it as a `@definition`: one
// sentence saying what it is in this product and what it is not.

/**
 * Whether the comments before a node hold a `@definition` with text.
 * @param comments the comments directly before the node
 * @returns true when one block comment carries the tag with text after it
 */
const definesTerm = (comments: readonly TSESTree.Comment[]) =>
    comments.some(
        (comment) => comment.type === AST_TOKEN_TYPES.Block && (tagText(comment.value, "definition") ?? "") !== "",
    );

/** The rule: an export of a model file without a `@definition`, or that exports what it did not define, is reported. */
export const hasDefinition = ESLintUtils.RuleCreator.withoutDocs<[], "missing" | "elsewhere">({
    meta: {
        type: "problem",
        docs: { description: "Every export of a domain model.ts carries a one-sentence `@definition`." },
        schema: [],
        messages: {
            missing:
                "Every export of a domain model.ts is a business term: add a one-sentence `@definition` in the product owner's words, saying what it is and what it is not.",
            elsewhere:
                "A model.ts defines its terms where it exports them, each with its `@definition`: export the declaration itself, not a name or another file.",
        },
    },
    defaultOptions: [],
    create: (context) => ({
        ExportNamedDeclaration: (node) => {
            if (node.declaration === null) {
                context.report({ node, messageId: "elsewhere" });
            } else if (!definesTerm(context.sourceCode.getCommentsBefore(node))) {
                context.report({ node, messageId: "missing" });
            }
        },
        ExportAllDeclaration: (node) => {
            context.report({ node, messageId: "elsewhere" });
        },
        ExportDefaultDeclaration: (node) => {
            if (node.declaration.type === AST_NODE_TYPES.Identifier) {
                context.report({ node, messageId: "elsewhere" });
            } else if (!definesTerm(context.sourceCode.getCommentsBefore(node))) {
                context.report({ node, messageId: "missing" });
            }
        },
    }),
});
