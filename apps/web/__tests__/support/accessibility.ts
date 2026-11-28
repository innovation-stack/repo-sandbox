import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

// A screen can fail where each component on it passes, so every page is checked with axe as people see it: in the
// light theme and in the dark one, each chosen the way the theme switch sets it (the document's `data-theme`), since
// dark is the default and the system's look no longer decides.

/** WCAG 2.2's A and AA criteria, as axe tags them. */
const wcag = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/**
 * Fails, naming each rule and element, when the page as it stands has an accessibility violation in either theme. The
 * theme the page had is put back afterwards.
 * @param page the page, showing the screen to check
 */
export const expectAccessible = async (page: Page) => {
    const kept = await page.locator("html").getAttribute("data-theme");
    // Colours are read as they are, never halfway through a transition that the theme change or the page's own load started.
    const noTransitions = await page.addStyleTag({
        content: "*, ::before, ::after { transition: none !important; animation: none !important; }",
    });
    for (const colorScheme of ["light", "dark"] as const) {
        await page.evaluate(`document.documentElement.setAttribute("data-theme", "${colorScheme}")`);
        // Two frames let the new colours be computed; a cancelled animation (a sheet unmounting) rejects `finished`,
        // and an endless one never settles: settle on either, and stop waiting after a second.
        await page.evaluate(
            `new Promise((resolve) => {
                const stop = setTimeout(resolve, 1000);
                requestAnimationFrame(() => requestAnimationFrame(() => {
                    Promise.allSettled(document.getAnimations().map((animation) => animation.finished)).then(() => {
                        clearTimeout(stop);
                        resolve();
                    });
                }));
            })`,
        );
        const { violations } = await new AxeBuilder({ page }).withTags(wcag).analyze();
        expect(
            violations.flatMap((violation) =>
                violation.nodes.map(
                    (node) => `${colorScheme}: ${violation.id} (${violation.help}) at ${node.target.join(" ")}`,
                ),
            ),
        ).toEqual([]);
    }
    await page.evaluate(
        kept === null
            ? `document.documentElement.removeAttribute("data-theme")`
            : `document.documentElement.setAttribute("data-theme", "${kept}")`,
    );
    await noTransitions.evaluate("(style) => style.remove()");
};
