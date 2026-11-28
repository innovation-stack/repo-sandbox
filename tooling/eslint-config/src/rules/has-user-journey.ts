import { AST_NODE_TYPES, AST_TOKEN_TYPES, ESLintUtils, type TSESTree } from "@typescript-eslint/utils";
import { journeyTags } from "../journeys/journey-tag";

// A route that renders a screen (a `component` in its options) names its user journeys with `@user-journey` tags in
// the JSDoc right above its export, in the product owner's words: `@user-journey <id> <Name>` where the journey is
// described, then a line of purpose, `Steps:` numbered 1…n and `Terms:`; `@user-journey <id>` alone where it only
// passes through. That is the one place a journey is described. What it links to is `journey-links`' to check.

/**
 * Whether a call is `createFileRoute(…)({ component: … })`: a route that renders something.
 * @param node a call expression
 * @returns true for a file route whose options have a `component`
 */
const isScreenRoute = (node: TSESTree.CallExpression) =>
    node.callee.type === AST_NODE_TYPES.CallExpression &&
    node.callee.callee.type === AST_NODE_TYPES.Identifier &&
    node.callee.callee.name === "createFileRoute" &&
    node.arguments[0]?.type === AST_NODE_TYPES.ObjectExpression &&
    node.arguments[0].properties.some(
        (property) =>
            property.type === AST_NODE_TYPES.Property &&
            property.key.type === AST_NODE_TYPES.Identifier &&
            property.key.name === "component",
    );

/** The rule: a screen route names its journeys, each well formed, in the JSDoc right above its export. */
export const hasUserJourney = ESLintUtils.RuleCreator.withoutDocs<
    [],
    "unnamed" | "id" | "undescribed" | "unnumbered" | "noTerms" | "referenceWithText"
>({
    meta: {
        type: "problem",
        docs: { description: "Every screen route names its user journeys with well-formed `@user-journey` tags." },
        schema: [],
        messages: {
            unnamed:
                "This screen belongs to a user journey: add `@user-journey <id> <Name>` with its description to the JSDoc right above its export, or `@user-journey <id>` when another route describes it.",
            id: "`{{ head }}` does not start with a journey id: write `@user-journey <id> <Name>`, the id in lower-case words joined by hyphens, as its spec file `__tests__/journeys/<id>.spec.ts` is named.",
            undescribed:
                "The journey `{{ head }}` has no description: after its tag, write a line of purpose, then `Steps:` and `Terms:`.",
            unnumbered:
                "The journey `{{ head }}` needs its steps numbered 1, 2, 3… in order under `Steps:`, one step per number.",
            noTerms:
                "The journey `{{ head }}` names no terms: list the domain terms it uses after `Terms:`, separated by commas, or write `Terms: None`.",
            referenceWithText:
                "`@user-journey {{ head }}` only marks this file as part of a journey: describe the journey once, where it starts, as `@user-journey <id> <Name>`.",
        },
    },
    defaultOptions: [],
    create: (context) => ({
        CallExpression: (node) => {
            if (!isScreenRoute(node)) {
                return;
            }
            const statement = context.sourceCode
                .getAncestors(node)
                .find((ancestor) => ancestor.parent?.type === AST_NODE_TYPES.Program);
            const comment = statement && context.sourceCode.getCommentsBefore(statement).at(-1);
            const tags = comment?.type === AST_TOKEN_TYPES.Block ? journeyTags(comment.value) : [];
            if (tags.every((tag) => tag.id === "")) {
                context.report({ node, messageId: "unnamed" });
                return;
            }
            for (const tag of tags.filter((each) => each.id !== "")) {
                for (const problem of tag.problems) {
                    context.report({ node, messageId: problem, data: { head: `${tag.id} ${tag.name}`.trim() } });
                }
            }
        },
    }),
});
