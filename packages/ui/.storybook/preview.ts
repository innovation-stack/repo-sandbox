import { withThemeByDataAttribute } from "@storybook/addon-themes";
import type { Decorator, Preview } from "@storybook/react-vite";
import { breakpoints } from "../src/styles/theme-source";
import "./storybook.css";

// The design system's home: every story in RepoSandbox's light and dark themes and both densities, at RepoSandbox's breakpoints;
// it opens in dark and compact, the product's default look.

/**
 * Sets an attribute on the document for the story, from a toolbar global, the way an app would set it.
 * @param attribute the attribute on `<html>`
 * @param global the toolbar global that holds its value
 * @param off the value that removes the attribute
 * @returns the decorator
 */
const withDocumentAttribute =
    (attribute: string, global: string, off: string): Decorator =>
    (Story, context) => {
        const value = String(context.globals[global] ?? off);
        if (value === off) {
            document.documentElement.removeAttribute(attribute);
        } else {
            document.documentElement.setAttribute(attribute, value);
        }
        return Story();
    };

/** RepoSandbox's tiers as viewports, from theme.css: a small phone, then each tier at the width it starts. */
const viewports = Object.fromEntries(
    [{ tier: "xs", min: 360 }, ...breakpoints].map(({ tier, min }) => [
        tier,
        { name: `RepoSandbox ${tier} (${String(min)}px)`, styles: { width: `${String(min)}px`, height: "900px" } },
    ]),
);

const preview: Preview = {
    tags: ["autodocs"],
    parameters: {
        // Every story is an accessibility test, in light and in dark: a violation fails `bun run test`.
        a11y: { test: "error" },
        viewport: { options: viewports },
    },
    globalTypes: {
        density: {
            description: "RepoSandbox's spacing density",
            toolbar: { title: "Density", icon: "component", items: ["compact", "cozy"], dynamicTitle: true },
        },
    },
    initialGlobals: { density: "compact" },
    decorators: [
        withThemeByDataAttribute({
            themes: { light: "light", dark: "dark" },
            defaultTheme: "dark",
            attributeName: "data-theme",
        }),
        withDocumentAttribute("data-density", "density", "compact"),
    ],
};

export default preview;
