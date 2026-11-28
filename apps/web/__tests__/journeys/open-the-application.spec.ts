import { expect, test, type Page } from "@playwright/test";
import { createOrganization, createProject, createReadyOrganization, freshName } from "../support/data";
import { FramePage } from "../support/frame";

/**
 * Makes the organization's project list answer what a test needs, as the contract words it; nothing else of the
 * product is replaced.
 * @param page the page about to open the organization
 * @param organization the address name of the organization whose list is answered
 * @param answer what the list answers
 */
const answerProjectList = async (page: Page, organization: string, answer: { status: number; json: unknown }) => {
    await page.route(`**/api/organizations/${organization}/projects`, (route) => route.fulfill(answer));
};

test.describe("Every screen shows the frame", () => {
    test(
        "the first page shows a navigation area, a header with the organization's name and a content area",
        { tag: "@step-3" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const organization = await createOrganization(request);
            await frame.openOrganization(organization);
            await frame.expectFrame();
            await expect(frame.organizationStep(organization.name)).toBeVisible();
            const navigation = await frame.boxOf(frame.navigation);
            const trail = await frame.boxOf(frame.trail);
            expect(trail.x).toBeGreaterThanOrEqual(navigation.x + navigation.width);
            await frame.expectAccessible();
        },
    );
});

test.describe("Opening an organization shows its project list", () => {
    test(
        "with no project, a no-data state invites the person to create a first project",
        { tag: "@step-2" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            await frame.openOrganization(await createOrganization(request));
            await expect(page.getByText("No projects yet", { exact: true })).toBeVisible();
            await expect(page.getByText(/Create your first project/)).toBeVisible();
            await expect(page.getByRole("button", { name: "Create project", exact: true })).toBeVisible();
            await expect(page.getByRole("list", { name: "Projects" })).toHaveCount(0);
            await frame.expectAccessible();
        },
    );

    test(
        "when the storage cannot be reached, the project list shows the message for that failure and a Try again control",
        { tag: "@step-2" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const organization = await createOrganization(request);
            // The failure cannot be caused through the real server, so its answer is the one the contract states: 503 with the code.
            await answerProjectList(page, organization.slug, { status: 503, json: { code: "STORAGE_UNAVAILABLE" } });
            await page.goto(`/${organization.slug}`);
            await expect(page.getByText("The projects cannot be shown", { exact: true })).toBeVisible();
            await expect(page.getByText("Something went wrong on our side. Try again.", { exact: true })).toBeVisible();
            await expect(page.getByRole("button", { name: "Try again", exact: true })).toBeVisible();
            await expect(page.getByRole("list", { name: "Projects" })).toHaveCount(0);
            await frame.expectAccessible();
        },
    );
});

test.describe("Opening an organization shows the project list while it loads", () => {
    test(
        "while the projects load, the list shows a loading status in place of the no-data and failed-load states, then the rows",
        { tag: "@step-2" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const organization = await createOrganization(request);
            let release: () => void = () => undefined;
            const held = new Promise<void>((resolve) => {
                release = resolve;
            });
            await page.route(`**/api/organizations/${organization.slug}/projects`, async (route) => {
                await held;
                await route.fulfill({
                    json: {
                        organizationName: organization.name,
                        projects: [{ name: "Alpha", slug: "alpha", status: "needs setup" }],
                    },
                });
            });
            await page.goto(`/${organization.slug}`);
            await expect(page.getByRole("status").filter({ hasText: "Loading the projects" })).toHaveCount(1);
            await expect(page.getByText("No projects yet", { exact: true })).toHaveCount(0);
            await expect(page.getByText("The projects cannot be shown", { exact: true })).toHaveCount(0);
            await frame.expectAccessible();

            release();
            await expect(frame.organizationStep(organization.name)).toBeVisible();
            await expect(page.getByRole("list", { name: "Projects" }).getByRole("listitem")).toHaveCount(1);
            await expect(page.getByRole("status").filter({ hasText: "Loading the projects" })).toHaveCount(0);
        },
    );
});

test.describe("The screens hold on a narrow window", () => {
    test(
        "on a narrow window the project list, a project's tab, its confirmation window and the create form window fit the width and pass the accessibility check",
        { tag: "@step-3" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const organization = await createReadyOrganization(request);
            const name = freshName("Narrow");
            await createProject(request, organization.slug, name);
            await page.setViewportSize({ width: 375, height: 800 });
            const expectFits = async () => {
                const overflow = await page.evaluate(
                    "document.documentElement.scrollWidth - document.documentElement.clientWidth",
                );
                expect(overflow).toBeLessThanOrEqual(0);
            };

            await frame.openOrganization(organization);
            await expect(page.getByRole("link", { name })).toBeVisible();
            await expectFits();
            await frame.expectAccessible();

            await page.getByRole("link", { name }).click();
            await frame.expectActive(name);
            await expectFits();
            await frame.expectAccessible();

            await page
                .getByRole("region", { name: "Danger zone" })
                .getByRole("button", { name: "Delete project", exact: true })
                .click();
            const confirmation = page.getByRole("alertdialog", { name: `Delete project ${name}`, exact: true });
            await expect(confirmation).toBeVisible();
            await expectFits();
            await frame.expectAccessible();
            await confirmation.getByRole("button", { name: "Cancel", exact: true }).click();

            await expect(confirmation).toHaveCount(0);
            await frame.openOrganization(organization);
            await page.getByRole("button", { name: "Create project", exact: true }).first().click();
            await expect(page.getByRole("dialog", { name: "Create project", exact: true })).toBeVisible();
            await expectFits();
            await frame.expectAccessible();
        },
    );
});

/**
 * Makes the organization at the start's list answer what a test needs, as the contract words it; nothing else of the
 * product is replaced.
 * @param page the page about to open the product
 * @param organizations the organizations the answer holds
 */
const answerOrganizationList = async (
    page: Page,
    organizations: readonly { readonly name: string; readonly slug: string }[],
) => {
    await page.route("**/api/organizations", async (route) => {
        if (route.request().method() === "GET") {
            await route.fulfill({
                json: { organizations: organizations.map((organization) => ({ ...organization, status: "ready" })) },
            });
        } else {
            await route.fallback();
        }
    });
};

test.describe("The start of the application lists the organizations", () => {
    test(
        "opening the application lists the organizations by name, each opening at its own address",
        { tag: "@step-1" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const first = freshName("Listed");
            const second = freshName("Listed");
            expect((await request.post("/api/organizations", { data: { name: first } })).status()).toBe(201);
            expect((await request.post("/api/organizations", { data: { name: second } })).status()).toBe(201);
            await page.goto("/");
            await expect(frame.titled("Organizations")).toBeVisible();
            const list = page.getByRole("main").getByRole("list", { name: "Organizations" });
            for (const name of [first, second]) {
                await expect(list.getByRole("link", { name })).toHaveAttribute("href", `/${name.toLowerCase()}`);
                await expect(
                    list
                        .getByRole("listitem")
                        .filter({ hasText: name })
                        .getByText(/^(Preparing|Ready|Failed)$/),
                ).toBeVisible();
            }
            await frame.expectAccessible();
        },
    );

    test(
        "with no organization the start says there are none and offers Create organization",
        { tag: "@step-1" },
        async ({ page }) => {
            const frame = new FramePage(page);
            await answerOrganizationList(page, []);
            await page.goto("/");
            const content = page.getByRole("main");
            await expect(frame.titled("Organizations")).toBeVisible();
            await expect(content.getByText("No organizations yet", { exact: true })).toBeVisible();
            await expect(content.getByRole("button", { name: "Create organization", exact: true })).toBeVisible();
            await expect(content.getByRole("list", { name: "Organizations" })).toHaveCount(0);
            await frame.expectAccessible();
        },
    );
});
