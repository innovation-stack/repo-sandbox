import { RuleTester } from "@typescript-eslint/rule-tester";
import { afterAll, describe, it } from "vitest";
import { themeSizes } from "./theme-sizes";

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({ languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } });

const jsx = (className: string) => `const a = <div className="${className}" />;`;

tester.run("theme-sizes", themeSizes, {
    valid: [
        // Space: RepoSandbox's steps, none, a pixel, automatic, a reversed order.
        jsx("p-spacing-md gap-spacing-xs -mt-spacing-s space-y-spacing-lg"),
        jsx("p-0 m-auto gap-px space-x-reverse"),
        // Dimensions: whole steps, fractions, keywords, container sizes.
        jsx("w-70 h-13 size-10 min-h-screen max-w-md w-1/2 w-full basis-1/3 top-0 inset-x-4"),
        // Variants and arbitrary values are not this rule's: arbitrary values are no-arbitrary-values'.
        jsx("md:p-spacing-xl hover:w-70 [&_svg:not(.x)]:size-4 w-[280px] p-[13px]"),
        // Classes that only look like a size.
        jsx("placeholder:text-muted-foreground whitespace-nowrap hidden min-w-0 inset-ring-2"),
        `const a = cn("p-spacing-md", isOpen && "w-70");`,
        `const a = cva("gap-spacing-xs", { variants: { size: { sm: "h-8" } } });`,
    ],
    invalid: [
        { code: jsx("p-6"), errors: [{ messageId: "spacing", data: { token: "p-6", px: "24", utility: "p-" } }] },
        {
            code: jsx("md:-mt-2!"),
            errors: [{ messageId: "spacing", data: { token: "md:-mt-2!", px: "8", utility: "mt-" } }],
        },
        {
            code: jsx("gap-x-3.25"),
            errors: [{ messageId: "spacing", data: { token: "gap-x-3.25", px: "13", utility: "gap-x-" } }],
        },
        {
            code: jsx("w-70.5"),
            errors: [{ messageId: "grid", data: { token: "w-70.5", lower: "w-70", upper: "w-71" } }],
        },
        {
            code: jsx("hover:h-12.5"),
            errors: [{ messageId: "grid", data: { token: "hover:h-12.5", lower: "h-12", upper: "h-13" } }],
        },
        { code: `const a = cn("p-spacing-md", ok && "px-4");`, errors: [{ messageId: "spacing" }] },
        {
            code: `const a = cva("p-2", { variants: { size: { sm: "w-7.5" } } });`,
            errors: [{ messageId: "spacing" }, { messageId: "grid" }],
        },
        // A className that calls cn is read once, by the call.
        { code: `const a = <div className={cn("m-4")} />;`, errors: [{ messageId: "spacing" }] },
    ],
});
