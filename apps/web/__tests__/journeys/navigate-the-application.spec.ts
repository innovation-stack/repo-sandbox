import { expect, test } from "@playwright/test";
import { createOrganization } from "../support/data";
import { FramePage } from "../support/frame";

const wide = { width: 1240, height: 800 };
const narrow = { width: 700, height: 800 };

const widthOf = async (frame: FramePage) => frame.navigationWidth();

test.describe("An open navigation shows an icon and a name, and the choice is remembered", () => {
    test(
        "open it shows an icon and a name, folded it is a rail of icons, and it opens again",
        { tag: "@step-1" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            await page.setViewportSize(wide);
            const organization = await createOrganization(request);
            await frame.openOrganization(organization);
            await expect(frame.foldsNavigation).toBeVisible();
            await expect(frame.organizationName(organization.name)).toBeVisible();
            await expect.poll(() => widthOf(frame)).toBe(240);

            await frame.foldsNavigation.click();
            await expect(frame.opensNavigation).toBeVisible();
            await expect.poll(() => widthOf(frame)).toBe(56);
            await expect(frame.organizationName(organization.name)).toBeHidden();
            await frame.expectAccessible();

            await frame.opensNavigation.click();
            await expect(frame.foldsNavigation).toBeVisible();
            await expect.poll(() => widthOf(frame)).toBe(240);
            await expect(frame.organizationName(organization.name)).toBeVisible();
        },
    );
});

test.describe("A narrow window starts folded and opens as an overlay", () => {
    test(
        "it opens over the page, and closes on Escape and on picking an organization",
        { tag: "@step-1" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const organization = await createOrganization(request);
            await page.setViewportSize(narrow);
            await frame.openOrganization(organization);
            await expect(frame.navigation).toBeHidden();
            await expect(frame.opensNavigation).toBeVisible();

            await frame.opensNavigation.click();
            await expect(frame.navigation).toBeVisible();
            await expect(frame.organizationName(organization.name)).toBeVisible();
            await frame.expectAccessible();

            await page.keyboard.press("Escape");
            await expect(frame.navigation).toBeHidden();
            await expect(frame.opensNavigation).toBeFocused();

            await frame.opensNavigation.click();
            await frame.organizationName(organization.name).click();
            await expect(page).toHaveURL(new URL(`/${organization.slug}`, page.url()).href);
            await expect(frame.navigation).toBeHidden();
        },
    );
});

test.describe("The choice is remembered", () => {
    test(
        "a folded navigation is still a rail after a reload, and an opened one is open",
        { tag: "@step-2" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const organization = await createOrganization(request);
            await page.setViewportSize(wide);
            await frame.openOrganization(organization);
            await frame.foldsNavigation.click();
            await expect.poll(() => frame.navigationWidth()).toBe(56);
            await page.reload();
            await expect(frame.organizationStep(organization.name)).toBeVisible();
            await expect.poll(() => frame.navigationWidth()).toBe(56);

            await frame.opensNavigation.click();
            await expect.poll(() => frame.navigationWidth()).toBe(240);
            await page.reload();
            await expect(frame.organizationStep(organization.name)).toBeVisible();
            await expect.poll(() => frame.navigationWidth()).toBe(240);
            await frame.expectAccessible();
        },
    );
});

test.describe("A key folds and opens the navigation", () => {
    test(
        "Control or Command and B fold and open it on a wide window, and open and close the overlay on a narrow one",
        { tag: "@step-1" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            await page.setViewportSize(wide);
            await frame.openOrganization(await createOrganization(request));
            await expect.poll(() => frame.navigationWidth()).toBe(240);
            await page.keyboard.press("ControlOrMeta+b");
            await expect.poll(() => frame.navigationWidth()).toBe(56);
            await page.keyboard.press("ControlOrMeta+b");
            await expect.poll(() => frame.navigationWidth()).toBe(240);

            await page.setViewportSize(narrow);
            await expect(frame.navigation).toBeHidden();
            // The stylesheet hides the sidebar the moment the window narrows, but the key's handler follows the
            // window only once React has re-rendered; a press in between folds the wide sidebar, so press until the overlay shows.
            await expect(async () => {
                await page.keyboard.press("ControlOrMeta+b");
                await expect(frame.navigation).toBeVisible({ timeout: 500 });
            }).toPass();
            await page.keyboard.press("ControlOrMeta+b");
            await expect(frame.navigation).toBeHidden();
            await frame.expectAccessible();
        },
    );
});
