import { expect, test, type Page } from "@playwright/test";
import { createProject, createReadyOrganization } from "../support/data";
import { FramePage } from "../support/frame";

const oldAddressId = "01900000-0000-7000-8000-0000000000ff";

/** The Danger zone of the named project's tab, which is there once the project's content has arrived. */
const shown = (page: Page, name: string) =>
    page.getByRole("tabpanel", { name, exact: true }).getByRole("region", { name: "Danger zone" });

test.describe("A project opens in a tab of its organization", () => {
    test(
        "a saved address of a project opens the workspace with the project's tab shown, with Delete in its Danger zone",
        { tag: ["@step-1", "@step-2"] },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const organization = await createReadyOrganization(request);
            await createProject(request, organization.slug, "Billing");
            await page.goto(`/${organization.slug}/billing`);
            await frame.expectActive("Billing");
            await expect(
                shown(page, "Billing").getByRole("button", { name: "Delete project", exact: true }),
            ).toBeVisible();
            await frame.expectAccessible();
        },
    );
});

test.describe("Opening a project from the list", () => {
    test(
        "opening a project from the list adds a tab titled with its name, with a loading state until its content arrives, and the Projects tab stays one click away",
        { tag: "@step-1" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const organization = await createReadyOrganization(request);
            await createProject(request, organization.slug, "Claims engine");
            let release: () => void = () => undefined;
            const held = new Promise<void>((resolve) => {
                release = resolve;
            });
            await page.route(`**/api/organizations/${organization.slug}/projects/claims-engine`, async (route) => {
                await held;
                await route.fallback();
            });
            await frame.openOrganization(organization);
            await frame.expectTabs(["Projects"]);
            await page.getByRole("link", { name: "Claims engine" }).click();
            await frame.expectTabs(["Projects", "Claims engine"]);
            await frame.expectActive("Claims engine");
            await expect(frame.titled("Claims engine")).toBeVisible();
            expect(page.url()).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
            await expect(page.getByRole("status").filter({ hasText: "Loading the project" })).toBeVisible();
            await expect(shown(page, "Claims engine")).toHaveCount(0);
            release();
            await expect(shown(page, "Claims engine")).toBeVisible();
            await expect(page.getByRole("status").filter({ hasText: "Loading the project" })).toHaveCount(0);
            await frame.expectAccessible();
            await frame.tab("Projects").click();
            await frame.expectActive("Projects");
            await expect(
                page.getByRole("list", { name: "Projects" }).getByRole("link", { name: "Claims engine" }),
            ).toBeVisible();
            await expect(frame.organizationStep(organization.name)).toBeVisible();
        },
    );
});

test.describe("An unknown organization says so", () => {
    test(
        "an old address by identifier says the address does not exist and leads back to the start",
        { tag: "@step-3" },
        async ({ page }) => {
            const frame = new FramePage(page);
            await page.goto(`/projects/${oldAddressId}`);
            await expect(frame.titled("Address not found")).toBeVisible();
            await expect(page.getByRole("heading")).toHaveCount(1);
            await expect(page.getByText("This address does not exist.", { exact: false })).toBeVisible();
            await expect(page.getByRole("link", { name: "Back to the start" })).toBeVisible();
            await frame.expectAccessible();
            await page.goto(`/${oldAddressId}`);
            await expect(frame.titled("Address not found")).toBeVisible();
            await expect(page.getByRole("link", { name: "Back to the start" })).toBeVisible();
        },
    );
});

test.describe("A project that fails shows its failure in its own tab", () => {
    test(
        "a project that does not exist or cannot be loaded shows the reason and the way to try again in its tab, while the header, the navigation, the project list and the other tabs keep working",
        { tag: "@step-3" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const organization = await createReadyOrganization(request);
            for (const name of ["Billing", "Fragile"]) {
                await createProject(request, organization.slug, name);
            }
            let failing = true;
            await page.route(`**/api/organizations/${organization.slug}/projects/fragile`, async (route) => {
                if (failing) {
                    await route.fulfill({ status: 503, json: { code: "STORAGE_UNAVAILABLE" } });
                } else {
                    await route.fallback();
                }
            });
            const keepsWorking = async (title: string) => {
                await expect(frame.titled(title)).toBeVisible();
                await expect(frame.organizationStep(organization.name)).toBeVisible();
                await expect(frame.navigation).toBeVisible();
            };

            // A project that does not exist: its tab is named as the address names it.
            await page.goto(`/${organization.slug}?open=billing,nothing&tab=nothing`);
            await frame.expectActive("nothing");
            await expect(page.getByText("The project cannot be shown", { exact: true })).toBeVisible();
            await expect(
                page.getByText("This project does not exist or is gone. Go back to the project list to open another."),
            ).toBeVisible();
            await expect(page.getByRole("button", { name: "Try again", exact: true })).toBeVisible();
            await keepsWorking("nothing");
            await frame.expectAccessible();
            await frame.tab("Billing").click();
            await frame.tab("Projects").click();
            await expect(page.getByRole("list", { name: "Projects" }).getByRole("listitem")).toHaveCount(2);

            // A project that cannot be loaded, then loads when tried again.
            await frame.openProject("Fragile");
            await expect(page.getByText("The project cannot be shown", { exact: true })).toBeVisible();
            await expect(page.getByText("Something went wrong on our side. Try again.")).toBeVisible();
            await keepsWorking("Fragile");
            await frame.tab("Billing").click();
            await frame.tab("Fragile").click();
            failing = false;
            await page.getByRole("button", { name: "Try again", exact: true }).click();
            await expect(shown(page, "Fragile")).toBeVisible();
            await expect(page.getByText("The project cannot be shown", { exact: true })).toHaveCount(0);
        },
    );
});
