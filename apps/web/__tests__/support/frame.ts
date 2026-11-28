import { expect, type Locator, type Page } from "@playwright/test";
import { expectAccessible } from "./accessibility";

// The application frame: navigation, header (trail, title) and content area.

/** An organization a test opens: its name and the address name its page is at. */
export type OpenedOrganization = { readonly name: string; readonly slug: string };

/** Where a locator sits in the window, in pixels. */
type Box = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

/** The page object of the frame and the screens in it. */
export class FramePage {
    readonly navigation: Locator;
    readonly trail: Locator;
    readonly title: Locator;
    /** The fold button while it offers to fold the navigation, and while it offers to open it. */
    readonly foldsNavigation: Locator;
    readonly opensNavigation: Locator;
    /** The page's body, whose background tells the theme apart. */
    readonly body: Locator;
    /** The theme switch at the foot of the navigation. */
    readonly themeSwitch: Locator;
    /** The workspace's tab list and its tabs, the Projects tab first, then a tab for each open project. */
    readonly tabList: Locator;
    readonly tabs: Locator;
    /** The entry the navigation no longer has. */
    readonly homeLink: Locator;

    readonly page: Page;

    constructor(page: Page) {
        this.page = page;
        this.navigation = page.getByRole("navigation", { name: "Navigation" });
        this.trail = page.getByRole("navigation", { name: "Trail" });
        this.title = page.getByRole("heading", { level: 1 });
        this.foldsNavigation = page.getByRole("button", { name: "Fold the navigation", exact: true });
        this.opensNavigation = page.getByRole("button", { name: "Open the navigation", exact: true });
        this.body = page.locator("body");
        this.themeSwitch = this.navigation.getByRole("button", { name: "Theme", exact: true });
        this.tabList = page.getByRole("tablist", { name: "Open tabs" });
        this.tabs = this.tabList.getByRole("tab");
        this.homeLink = this.navigation.getByRole("link", { name: "Home", exact: true });
    }

    /**
     * The visible name of an organization's entry in the navigation, which a folded navigation hides.
     * @param name the organization's name
     * @returns the locator
     */
    organizationName(name: string): Locator {
        return this.navigation.getByText(name, { exact: true });
    }

    /**
     * How wide the navigation is, with its edge: the panel the navigation sits in, which draws a one pixel line at its
     * right that the landmark inside it does not include.
     * @returns the width in pixels
     */
    async navigationWidth() {
        const box = await this.boxOf(this.navigation.locator("xpath=ancestor::*[@data-slot='sidebar-container']"));
        return box.width;
    }

    /**
     * One of the themes the switch offers, once it is open.
     * @param name Light, Dark or System
     * @returns the choice
     */
    themeChoice(name: "Light" | "Dark" | "System") {
        return this.page.getByRole("menuitemradio", { name, exact: true });
    }

    /**
     * The theme the document asks for: its `data-theme`, or null while the system decides.
     * @returns light, dark or null
     */
    async themeAttribute() {
        return this.page.locator("html").getAttribute("data-theme");
    }

    /**
     * The title of a screen, found by role and name.
     * @param name the title's words
     * @returns the title
     */
    titled(name: string) {
        return this.page.getByRole("heading", { level: 1, name, exact: true });
    }

    /**
     * One tab of the workspace, found by role and name.
     * @param name the tab's title: the project's name, or Projects
     * @returns the tab
     */
    tab(name: string) {
        return this.tabList.getByRole("tab", { name, exact: true });
    }

    /**
     * The control that closes a project's tab.
     * @param name the project's name
     * @returns the close control
     */
    closeControl(name: string) {
        return this.tabList.locator("xpath=..").getByRole("button", { name: `Close ${name}`, exact: true });
    }

    /**
     * Every control that closes a tab, beside the tab list.
     * @returns the close controls
     */
    closeControls() {
        return this.tabList.locator("xpath=..").getByRole("button");
    }

    /**
     * Fails unless the tab is the active one, which a screen reader hears as selected.
     * @param name the tab's title
     */
    async expectActive(name: string) {
        await expect(this.tab(name)).toHaveAttribute("aria-selected", "true");
        await expect(this.page.locator('[role="tab"][aria-selected="true"]')).toHaveCount(1);
    }

    /**
     * Fails unless the workspace shows exactly these tabs, in this order.
     * @param names the titles, the Projects tab first
     */
    async expectTabs(names: readonly string[]) {
        await expect(this.tabs).toHaveText([...names]);
    }

    /**
     * Presses the Tab key from the trail, the last stop before the tabs, until the active tab has the focus, which only
     * the keyboard can ask for. The navigation lists every organization and so has as many stops as the data has, which
     * is why the count starts after it.
     * @param name the active tab's title
     * @returns whether the tab was reached within the stops given
     */
    async tabToActive(name: string) {
        await this.trail.getByRole("link").first().focus();
        for (let stops = 0; stops < 5; stops += 1) {
            await this.page.keyboard.press("Tab");
            if ((await this.page.locator('[role="tab"]:focus', { hasText: name }).count()) === 1) {
                return true;
            }
        }
        return false;
    }

    /**
     * Opens a project from the Projects tab's list by its link and waits until its tab is the active one.
     * @param name the project's name
     */
    async openProject(name: string) {
        await this.page.getByRole("list", { name: "Projects" }).getByRole("link", { name, exact: true }).click();
        await this.expectActive(name);
    }

    /**
     * The organization's name as the trail's current step, which is where an organization's page shows its name.
     * @param name the organization's name
     * @returns the current step
     */
    organizationStep(name: string) {
        return this.trail.locator('[aria-current="page"]').getByText(name, { exact: true });
    }

    /**
     * Opens an organization at its address and waits until its page shows, with its name as the heading and in the trail.
     * @param organization the organization to open
     */
    async openOrganization(organization: OpenedOrganization) {
        await this.page.goto(`/${organization.slug}`);
        await expect(this.page).toHaveURL(new RegExp(`/${organization.slug}$`));
        await expect(this.organizationStep(organization.name)).toBeVisible();
        await expect(this.titled(organization.name)).toBeVisible();
    }

    /** Fails unless the screen shows the frame's three areas. */
    async expectFrame() {
        await expect(this.navigation).toBeVisible();
        await expect(this.trail).toBeVisible();
        await expect(this.title).toBeVisible();
    }

    /**
     * Where a locator sits in the window.
     * @param locator what to measure
     * @returns its box
     */
    async boxOf(locator: Locator): Promise<Box> {
        const box = await locator.boundingBox();
        if (box === null) {
            throw new Error("The element is not on screen, so it cannot be measured.");
        }
        return box;
    }

    /** Fails when the screen has an accessibility violation in the light or the dark theme. */
    async expectAccessible() {
        await expectAccessible(this.page);
    }
}
