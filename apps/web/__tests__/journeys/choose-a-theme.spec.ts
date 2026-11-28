import { expect, test } from "@playwright/test";
import { createOrganization } from "../support/data";
import { FramePage } from "../support/frame";

const wide = { width: 1240, height: 800 };
const light = "rgb(240, 240, 243)";
const dark = "rgb(8, 9, 10)";

test.describe("Dark is the default", () => {
    test(
        "a person who never chose a theme sees the dark look whatever their system asks for, and Dark is the checked choice",
        { tag: "@step-1" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const organization = await createOrganization(request);
            await page.emulateMedia({ colorScheme: "light" });
            await page.setViewportSize(wide);
            await frame.openOrganization(organization);
            await expect(frame.body).toHaveCSS("background-color", dark);
            await expect.poll(() => frame.themeAttribute()).toBe("dark");

            await frame.themeSwitch.click();
            await expect(frame.themeChoice("Dark")).toHaveAttribute("aria-checked", "true");
            await expect(frame.themeChoice("Light")).toHaveAttribute("aria-checked", "false");
            await expect(frame.themeChoice("System")).toHaveAttribute("aria-checked", "false");
            await frame.expectAccessible();
        },
    );
});

test.describe("Choosing a theme applies it at once", () => {
    test(
        "Dark paints the dark colours and Light the light ones, whatever the system asks for",
        { tag: "@step-1" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const organization = await createOrganization(request);
            await page.emulateMedia({ colorScheme: "dark" });
            await page.setViewportSize(wide);
            await frame.openOrganization(organization);

            await frame.themeSwitch.click();
            await frame.themeChoice("Light").click();
            await expect(frame.body).toHaveCSS("background-color", light);
            await expect.poll(() => frame.themeAttribute()).toBe("light");

            await page.emulateMedia({ colorScheme: "light" });
            await frame.themeSwitch.click();
            await frame.themeChoice("Dark").click();
            await expect(frame.body).toHaveCSS("background-color", dark);
            await expect.poll(() => frame.themeAttribute()).toBe("dark");
            await frame.expectAccessible();
        },
    );
});

test.describe("The choice is kept and shows from the first paint", () => {
    for (const choice of ["Light", "Dark", "System"] as const) {
        test(
            `after a reload the ${choice} choice is shown, and was already applied when the page was parsed`,
            { tag: "@step-2" },
            async ({ page, request }) => {
                const frame = new FramePage(page);
                const organization = await createOrganization(request);
                await page.emulateMedia({ colorScheme: "dark" });
                await page.setViewportSize(wide);
                await frame.openOrganization(organization);
                await frame.themeSwitch.click();
                await frame.themeChoice(choice).click();

                // Only the script in the page's head can set the theme before the app mounts, so what the document holds when
                // parsing ends is what the first paint shows.
                await page.addInitScript(
                    `document.addEventListener("DOMContentLoaded", () => {
                    sessionStorage.setItem("themeWhenParsed", String(document.documentElement.getAttribute("data-theme")));
                });`,
                );
                await page.reload();
                await expect(frame.organizationStep(organization.name)).toBeVisible();
                const parsed: unknown = await page.evaluate('sessionStorage.getItem("themeWhenParsed")');
                // System leaves no attribute, so the CSS follows the system, which is dark here.
                expect(parsed).toBe(choice === "System" ? "null" : choice.toLowerCase());
                await expect(frame.body).toHaveCSS("background-color", choice === "Light" ? light : dark);
                await frame.themeSwitch.click();
                await expect(frame.themeChoice(choice)).toHaveAttribute("aria-checked", "true");
                await frame.expectAccessible();
            },
        );
    }
});

test.describe("System follows the person's system", () => {
    test(
        "with System chosen, the frame turns dark when the system does, with no reload",
        { tag: "@step-2" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const organization = await createOrganization(request);
            await page.emulateMedia({ colorScheme: "light" });
            await page.setViewportSize(wide);
            await frame.openOrganization(organization);
            await frame.themeSwitch.click();
            await frame.themeChoice("System").click();
            await expect.poll(() => frame.themeAttribute()).toBeNull();
            await expect(frame.body).toHaveCSS("background-color", light);

            await page.emulateMedia({ colorScheme: "dark" });
            await expect(frame.body).toHaveCSS("background-color", dark);
            await page.emulateMedia({ colorScheme: "light" });
            await expect(frame.body).toHaveCSS("background-color", light);
            await frame.expectAccessible();
        },
    );
});
