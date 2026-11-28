import { AST_NODE_TYPES, ESLintUtils, type TSESTree } from "@typescript-eslint/utils";

// Every size a class writes comes from the theme: space inside or between things is a RepoSandbox step (`p-spacing-md`),
// which follows `data-density`; a dimension is a whole step of Tailwind's 4px scale (`w-70`) or a fraction or keyword.
// Tailwind accepts any multiple of 0.25 (`p-3.25` is 13px), so only a rule keeps sizes on RepoSandbox's grid. Arbitrary
// values (`p-[13px]`) are `@shadcn/lint`'s `no-arbitrary-values`.

/** Utilities that space things: they take RepoSandbox's named steps. Longest first, so `gap-x-` wins over `gap-`. */
const spacing = [
    "space-x-",
    "space-y-",
    "gap-x-",
    "gap-y-",
    "gap-",
    "px-",
    "py-",
    "pt-",
    "pr-",
    "pb-",
    "pl-",
    "ps-",
    "pe-",
    "p-",
    "mx-",
    "my-",
    "mt-",
    "mr-",
    "mb-",
    "ml-",
    "ms-",
    "me-",
    "m-",
];

/** Utilities that size or place things: they take whole numeric steps, fractions or keywords. */
const dimensions = [
    "min-w-",
    "min-h-",
    "max-w-",
    "max-h-",
    "translate-x-",
    "translate-y-",
    "inset-x-",
    "inset-y-",
    "inset-",
    "size-",
    "basis-",
    "top-",
    "right-",
    "bottom-",
    "left-",
    "w-",
    "h-",
];

/** Spacing values that are no size: none, one pixel, automatic, or a reversed order. */
const spacingKeywords = new Set(["0", "px", "auto", "reverse"]);

/** The functions whose string arguments are classes. */
const classFunctions = new Set(["cn", "cva", "clsx", "cx", "twMerge"]);

/**
 * Whether a value is a number on Tailwind's scale, such as `6` or `3.25`.
 * @param value the part of the class after its utility
 * @returns true for digits with at most one decimal point
 */
const isNumeric = (value: string) =>
    value !== "" &&
    Array.from(value).every((char) => (char >= "0" && char <= "9") || char === ".") &&
    value.split(".").length <= 2;

/**
 * A class without its variants, its `!` and its sign: `md:hover:-mt-2!` becomes `mt-2`. Variants end at a `:` outside
 * brackets, so an arbitrary variant such as `[&_svg:not(.x)]:size-4` keeps its own colon.
 * @param token one class as written
 * @returns the utility and its value
 */
const utilityOf = (token: string) => {
    let depth = 0;
    let start = 0;
    Array.from(token).forEach((char, at) => {
        if (char === "[" || char === "(") {
            depth += 1;
        } else if (char === "]" || char === ")") {
            depth -= 1;
        } else if (char === ":" && depth === 0) {
            start = at + 1;
        }
    });
    const bare = token.slice(start);
    const unmarked = bare.startsWith("!") ? bare.slice(1) : bare.endsWith("!") ? bare.slice(0, -1) : bare;
    return unmarked.startsWith("-") ? unmarked.slice(1) : unmarked;
};

/** What the rule says, by kind of problem; each names what to write instead. */
const messages = {
    spacing:
        '"{{token}}" is numeric spacing ({{px}}px), which doesn\'t follow density. Use a RepoSandbox step, {{utility}}spacing-<step>, from packages/ui/src/styles/theme.css; a space with no step becomes a token there.',
    grid: '"{{token}}" is off the 4px grid. Use {{lower}} or {{upper}}; a size the design system reuses becomes a token in packages/ui/src/styles/theme.css\'s @theme static.',
} as const;

/** A problem with a class's size: which message, and what it fills in. */
type Problem = { readonly messageId: keyof typeof messages; readonly data: Readonly<Record<string, string>> };

/**
 * What is wrong with a class's size, if anything, and what to write instead.
 * @param token one class as written
 * @returns the problem, or undefined when the class keeps to the theme
 */
const sizeProblem = (token: string): Problem | undefined => {
    const utility = utilityOf(token);
    const spacer = spacing.find((prefix) => utility.startsWith(prefix));
    if (spacer !== undefined) {
        const value = utility.slice(spacer.length);
        return isNumeric(value) && !spacingKeywords.has(value)
            ? { messageId: "spacing", data: { token, px: String(Number(value) * 4), utility: spacer } }
            : undefined;
    }
    const sizer = dimensions.find((prefix) => utility.startsWith(prefix));
    const value = sizer === undefined ? "" : utility.slice(sizer.length);
    if (sizer === undefined || !isNumeric(value) || !value.includes(".")) {
        return undefined;
    }
    const whole = Math.floor(Number(value));
    return {
        messageId: "grid",
        data: { token, lower: `${sizer}${String(whole)}`, upper: `${sizer}${String(whole + 1)}` },
    };
};

/** A node of the ESTree, as the walk sees it. */
type Node = { readonly type: string } & Readonly<Record<string, unknown>>;

/**
 * Whether a node is a call to a class function, which the rule reads on its own, so a `className={cn(…)}` is read once.
 * @param node the node to test
 * @returns true for `cn(…)`, `cva(…)` and the like
 */
const isClassCall = (node: Node) => {
    const callee = node.callee as { readonly type?: string; readonly name?: string } | undefined;
    return node.type === "CallExpression" && callee?.type === "Identifier" && classFunctions.has(callee.name ?? "");
};

/**
 * Every string a node holds, at any depth: literals and the fixed parts of template literals.
 * @param node the node to read
 * @param skipClassCalls whether to leave class-function calls to their own visit
 * @returns the strings, in order
 */
const stringsIn = (node: unknown, skipClassCalls: boolean): readonly string[] => {
    if (typeof node !== "object" || node === null) {
        return [];
    }
    const current = node as Node;
    if (skipClassCalls && isClassCall(current)) {
        return [];
    }
    if (current.type === "Literal" && typeof current.value === "string") {
        return [current.value];
    }
    if (current.type === "TemplateElement") {
        const value = current.value as { readonly cooked?: string | null };
        return [value.cooked ?? ""];
    }
    return Object.entries(current)
        .filter(([key]) => key !== "parent" && key !== "loc" && key !== "range")
        .flatMap(([, child]) =>
            Array.isArray(child)
                ? child.flatMap((each) => stringsIn(each, skipClassCalls))
                : stringsIn(child, skipClassCalls),
        );
};

/**
 * The classes in a string: its words, split at any whitespace.
 * @param text a class string as written
 * @returns each class
 */
const classesIn = (text: string) =>
    Array.from(text)
        .map((char) => (char === " " || char === "\n" || char === "\t" ? " " : char))
        .join("")
        .split(" ")
        .filter((token) => token !== "");

/** The rule: report each class whose size isn't the theme's, with what to write. */
export const themeSizes = ESLintUtils.RuleCreator.withoutDocs<[], keyof typeof messages>({
    meta: {
        type: "problem",
        docs: {
            description: "Sizes come from the theme: RepoSandbox's spacing steps, and dimensions on the 4px grid.",
        },
        schema: [],
        messages,
    },
    defaultOptions: [],
    create: (context) => {
        const check = (node: unknown, at: TSESTree.Node, skipClassCalls: boolean) => {
            for (const token of stringsIn(node, skipClassCalls).flatMap((text) => classesIn(text))) {
                const problem = sizeProblem(token);
                if (problem !== undefined) {
                    context.report({ node: at, ...problem });
                }
            }
        };
        return {
            JSXAttribute: (node) => {
                if (node.name.name === "className") {
                    check(node.value, node, true);
                }
            },
            CallExpression: (node) => {
                if (node.callee.type === AST_NODE_TYPES.Identifier && classFunctions.has(node.callee.name)) {
                    check(node.arguments, node, false);
                }
            },
        };
    },
});
