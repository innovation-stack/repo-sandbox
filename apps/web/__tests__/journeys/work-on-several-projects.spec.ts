import { expect, test, type Page } from "@playwright/test";
import { createProject, createReadyOrganization } from "../support/data";
import { FramePage, type OpenedOrganization } from "../support/frame";

/** The Danger zone of the named project's tab, which is there once the project's content has arrived. */
const shown = (page: Page, name: string) =>
    page.getByRole("tabpanel", { name, exact: true }).getByRole("region", { name: "Danger zone" });

const openIcon = (page: Page, name: string) => page.getByRole("button", { name: `Open ${name} in a tab`, exact: true });

/**
 * An organization of its own with projects, opened on its Projects tab.
 * @param page the page to drive
 * @param request the api client of the test
 * @param names the projects' names
 * @returns the organization
 */
const openedWith = async (
    page: Page,
    request: Parameters<typeof createReadyOrganization>[0],
    names: readonly string[],
) => {
    const organization: OpenedOrganization = await createReadyOrganization(request);
    for (const name of names) {
        await createProject(request, organization.slug, name);
    }
    await new FramePage(page).openOrganization(organization);
    return organization;
};

test.describe("Several projects stay open in tabs", () => {
    test(
        "opening a second project shows both tabs and the Projects tab, switches between them, and shows each project's own content",
        { tag: ["@step-1", "@step-2"] },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            await openedWith(page, request, ["Billing", "Fragile"]);
            await frame.openProject("Billing");
            await frame.tab("Projects").click();
            await frame.openProject("Fragile");
            await expect(frame.tabs).toHaveText(["Projects", "Billing", "Fragile"]);
            await expect(shown(page, "Fragile")).toBeVisible();
            await frame.tab("Billing").click();
            await frame.expectActive("Billing");
            await expect(shown(page, "Billing")).toBeVisible();
            await expect(shown(page, "Fragile")).toHaveCount(0);
            await frame.tab("Fragile").click();
            await expect(shown(page, "Fragile")).toBeVisible();
            await expect(shown(page, "Billing")).toHaveCount(0);
            await frame.tab("Projects").click();
            await expect(page.getByRole("list", { name: "Projects" }).getByRole("listitem")).toHaveCount(2);
            await frame.expectAccessible();
        },
    );

    test(
        "a project already open is brought forward by its icon or its link and never gets a second tab, and the icon of another project leaves the person on the current tab",
        { tag: "@step-1" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            await openedWith(page, request, ["Billing", "Fragile"]);
            await frame.openProject("Billing");
            await frame.tab("Projects").click();
            await openIcon(page, "Fragile").click();
            await expect(frame.tabs).toHaveText(["Projects", "Billing", "Fragile"]);
            await frame.expectActive("Projects");
            await openIcon(page, "Fragile").click();
            await frame.expectTabs(["Projects", "Billing", "Fragile"]);
            await frame.expectActive("Fragile");
            await frame.tab("Projects").click();
            await page
                .getByRole("list", { name: "Projects" })
                .getByRole("link", { name: "Billing", exact: true })
                .click();
            await frame.expectTabs(["Projects", "Billing", "Fragile"]);
            await frame.expectActive("Billing");
            await frame.expectAccessible();
        },
    );

    test(
        "closing the active project tab shows the next open tab, or the Projects tab when none is left, and the Projects tab has no close control",
        { tag: "@step-2" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            await openedWith(page, request, ["Alpha", "Bravo", "Charlie"]);
            for (const name of ["Alpha", "Bravo", "Charlie"]) {
                await openIcon(page, name).click();
            }
            await frame.expectTabs(["Projects", "Alpha", "Bravo", "Charlie"]);
            await expect(frame.closeControl("Projects")).toHaveCount(0);
            await expect(frame.closeControls()).toHaveCount(3);
            await frame.tab("Bravo").click();
            await frame.closeControl("Bravo").click();
            await frame.expectTabs(["Projects", "Alpha", "Charlie"]);
            await frame.expectActive("Charlie");
            await expect(shown(page, "Charlie")).toBeVisible();
            await frame.closeControl("Alpha").click();
            await frame.expectTabs(["Projects", "Charlie"]);
            await frame.expectActive("Charlie");
            await frame.closeControl("Charlie").click();
            await frame.expectTabs(["Projects"]);
            await frame.expectActive("Projects");
            await expect(page.getByRole("list", { name: "Projects" }).getByRole("listitem")).toHaveCount(3);
            await frame.expectAccessible();
        },
    );

    test(
        "selecting a tab changes the address, and a reload or the same address elsewhere shows the same tabs with the same one active",
        { tag: "@step-3" },
        async ({ page, request, browser }) => {
            const frame = new FramePage(page);
            await openedWith(page, request, ["Billing", "Fragile"]);
            await openIcon(page, "Billing").click();
            await openIcon(page, "Fragile").click();
            await frame.tab("Billing").click();
            await frame.expectActive("Billing");
            const billingAddress = page.url();
            await frame.tab("Fragile").click();
            await frame.expectActive("Fragile");
            await expect.poll(() => page.url()).not.toBe(billingAddress);
            const address = page.url();

            await page.reload();
            await frame.expectTabs(["Projects", "Billing", "Fragile"]);
            await frame.expectActive("Fragile");
            await expect(shown(page, "Fragile")).toBeVisible();

            const elsewhere = await browser.newContext();
            const other = await elsewhere.newPage();
            await other.goto(address);
            const otherFrame = new FramePage(other);
            await otherFrame.expectTabs(["Projects", "Billing", "Fragile"]);
            await otherFrame.expectActive("Fragile");
            await otherFrame.expectAccessible();
            await elsewhere.close();
        },
    );

    test(
        "the tabs can be reached, switched to and closed with the keyboard alone, and a screen reader hears the tabs and which one is active",
        { tag: "@step-2" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const organization = await createReadyOrganization(request);
            for (const name of ["Billing", "Fragile"]) {
                await createProject(request, organization.slug, name);
            }
            await page.goto(`/${organization.slug}?open=billing,fragile&tab=billing`);
            await frame.expectTabs(["Projects", "Billing", "Fragile"]);
            await expect(frame.tabList).toBeVisible();
            await frame.expectActive("Billing");
            await expect(page.getByRole("tabpanel", { name: "Billing" })).toBeVisible();
            await frame.expectAccessible();

            // The tab strip is reached by the Tab key alone, and only the active tab is a stop of it.
            expect(await frame.tabToActive("Billing")).toBe(true);
            await expect(frame.tab("Billing")).toBeFocused();
            await page.keyboard.press("ArrowRight");
            await expect(frame.tab("Fragile")).toBeFocused();
            await frame.expectActive("Fragile");
            await expect(page.getByRole("tabpanel", { name: "Fragile" })).toBeVisible();
            await page.keyboard.press("Home");
            await expect(frame.tab("Projects")).toBeFocused();
            await frame.expectActive("Projects");
            await page.keyboard.press("End");
            await expect(frame.tab("Fragile")).toBeFocused();
            await frame.expectActive("Fragile");

            // The close control of the active tab is the next stop, and closing leaves the focus on the tab that comes forward.
            await page.keyboard.press("Tab");
            await expect(frame.closeControl("Fragile")).toBeFocused();
            await page.keyboard.press("Enter");
            await frame.expectTabs(["Projects", "Billing"]);
            await frame.expectActive("Billing");
            await expect(frame.tab("Billing")).toBeFocused();

            // Delete closes the tab that has focus.
            await page.keyboard.press("Delete");
            await frame.expectTabs(["Projects"]);
            await frame.expectActive("Projects");
            await expect(frame.tab("Projects")).toBeFocused();
        },
    );
});
