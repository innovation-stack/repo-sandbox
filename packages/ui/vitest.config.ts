import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";
import { join } from "node:path";
import { defineConfig } from "vitest/config";

/**
 * The stories that prove a behaviour, run in a real browser (Playwright, on Node): each one's accessibility check and
 * `play`. The acceptance stories run in light; the foundations stories run again in dark, where contrast is what
 * differs. A story that only shows a look is for Storybook and runs nowhere.
 * @param name the Vitest project's name
 * @param theme the `data-theme` the stories render in
 * @param tag the tag a story carries to run in this project
 * @returns the Vitest project
 */
const stories = (name: string, theme: "light" | "dark", tag: string) => ({
    extends: true,
    plugins: [
        storybookTest({
            configDir: join(import.meta.dirname, ".storybook"),
            tags: { include: [tag], exclude: [], skip: [] },
            initialGlobals: { theme, density: "cozy" },
        }),
    ],
    test: {
        name,
        browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium" as const }],
        },
    },
});

// The proof a run leaves for shape-and-deliver: JUnit XML in $EVIDENCE_DIR (CI keeps `test-results/`).
const evidence = process.env.EVIDENCE_DIR ?? "test-results";

export default defineConfig({
    test: {
        passWithNoTests: true,
        reporters: ["default", ["junit", { outputFile: `${evidence}/junit.xml` }]],
        projects: [stories("acceptance", "light", "acceptance"), stories("contrast-dark", "dark", "contrast")],
    },
});
