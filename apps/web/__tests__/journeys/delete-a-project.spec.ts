import { expect as playwrightExpect, test, type Page } from "@playwright/test";
import { createProject, createReadyOrganization, freshName, projectNamesOf } from "../support/data";
import { FramePage, type OpenedOrganization } from "../support/frame";

// A project being deleted is asked again every three seconds, so what follows a change of its stage may take that long.
const expect = playwrightExpect.configure({ timeout: 15_000 });

const dangerZone = (page: Page) => page.getByRole("region", { name: "Danger zone" });
// The organization's own Details stay on the page, so the project's are found in the panel of its tab.
const projectPanel = (page: Page, name: string) => page.getByRole("tabpanel", { name, exact: true });
const confirmation = (page: Page, name: string) =>
    page.getByRole("alertdialog", { name: `Delete project ${name}`, exact: true });

/**
 * Opens the project in its tab from the organization's project list and chooses Delete in its Danger zone.
 * @param page the page to drive
 * @param organization the organization the project is in
 * @param name the project's name
 */
const chooseDelete = async (page: Page, organization: OpenedOrganization, name: string) => {
    const frame = new FramePage(page);
    await frame.openOrganization(organization);
    await frame.openProject(name);
    await dangerZone(page).getByRole("button", { name: "Delete project", exact: true }).click();
    await expect(confirmation(page, name)).toBeVisible();
};

type Stage = "present" | "deleting" | "deletion failed" | "gone";

/**
 * Answers a project's deletion as the server does, a stage at a time under the test's control, since no secret store
 * answers in this run (the server's own removal of the key is proved in the http-server's tests): Delete and Retry move
 * the project to deleting, and the test moves it on to deletion failed or gone, as the project, and the organization's
 * list it is in, answer it from then on.
 * @param page the page to drive
 * @param organization the organization the project is in
 * @param name the project's name
 * @returns the stage the project is at, which the test sets, and how many times Delete and Retry were pressed
 */
const holdDeletion = async (page: Page, organization: OpenedOrganization, name: string) => {
    const slug = name.toLowerCase();
    const base = `**/api/organizations/${organization.slug}/projects`;
    const held = { stage: "present" as Stage, deletes: 0, retries: 0 };
    await page.route(`${base}/${slug}`, async (route) => {
        const method = route.request().method();
        if (method === "DELETE") {
            held.deletes += 1;
            held.stage = "deleting";
            await route.fulfill({ status: 204 });
        } else if (method === "GET" && held.stage === "gone") {
            await route.fulfill({ status: 404, json: { code: "PROJECT_NOT_FOUND" } });
        } else if (method === "GET" && held.stage !== "present") {
            await route.fulfill({ json: { name, slug, status: held.stage } });
        } else {
            await route.fallback();
        }
    });
    await page.route(`${base}/${slug}/deletion`, async (route) => {
        held.retries += 1;
        held.stage = "deleting";
        await route.fulfill({ status: 204 });
    });
    await page.route(base, async (route) => {
        if (route.request().method() !== "GET" || held.stage === "present") {
            await route.fallback();
            return;
        }
        try {
            const response = await route.fetch();
            const body = (await response.json()) as { projects: { name: string; status: string }[] };
            const projects = body.projects
                .filter((project) => held.stage !== "gone" || project.name !== name)
                .map((project) => (project.name === name ? { ...project, status: held.stage } : project));
            await route.fulfill({ response, json: { ...body, projects } });
        } catch {
            // The page dropped the request (a refetch superseded it) while it was in flight: nothing to answer.
        }
    });
    return held;
};

/**
 * Types the project's name in the open confirmation and confirms.
 * @param page the page to drive
 * @param name the project's name
 */
const confirmDelete = async (page: Page, name: string) => {
    const dialog = confirmation(page, name);
    await dialog.getByRole("textbox", { name: "Type the project name to confirm" }).fill(name);
    await dialog.getByRole("button", { name: "Delete project", exact: true }).click();
};

/** The sections a person changes the project with, which a project being deleted does not show. */
const changeableSections = (page: Page) => [
    page.getByRole("region", { name: "Code host" }),
    page.getByRole("region", { name: "Repositories" }),
    dangerZone(page),
];

test.describe("A project deleted from its tab", () => {
    test(
        "the Projects tab shows the project deleting, then without it once it is gone, and its tab closes",
        { tag: ["@step-2", "@step-4"] },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const organization = await createReadyOrganization(request);
            for (const name of ["Billing", "Fragile", "Onboarding"]) {
                await createProject(request, organization.slug, name);
            }
            const held = await holdDeletion(page, organization, "Billing");
            await frame.openOrganization(organization);
            await frame.openProject("Billing");
            await dangerZone(page).getByRole("button", { name: "Delete project", exact: true }).click();
            await confirmDelete(page, "Billing");
            await expect(projectPanel(page, "Billing").getByRole("status")).toHaveText("Deleting");
            held.stage = "gone";
            await expect(projectPanel(page, "Billing")).toHaveCount(0);
            await frame.expectTabs(["Projects"]);
            await frame.expectActive("Projects");
            await expect(frame.organizationStep(organization.name)).toBeVisible();
            const projects = page.getByRole("list", { name: "Projects" }).getByRole("listitem");
            await expect(projects).toHaveText([/Fragile/, /Onboarding/]);
            await frame.expectAccessible();
        },
    );
});

test.describe("Delete a project", () => {
    test(
        "asks for a confirmation that names the project and changes nothing until it is confirmed",
        { tag: "@step-1" },
        async ({ page, request }) => {
            const organization = await createReadyOrganization(request);
            const name = freshName("Asked");
            await createProject(request, organization.slug, name);
            await chooseDelete(page, organization, name);
            await expect(confirmation(page, name).getByText("This cannot be undone.", { exact: false })).toBeVisible();
            await new FramePage(page).expectAccessible();
            expect(await projectNamesOf(request, organization.slug)).toContain(name);
        },
    );

    test(
        "keeps the person on the project's page, which shows deleting and offers nothing to change, until the project is gone and its tab closes",
        { tag: ["@step-2", "@step-4"] },
        async ({ page, request }) => {
            const organization = await createReadyOrganization(request);
            const name = freshName("Gone");
            await createProject(request, organization.slug, name);
            const held = await holdDeletion(page, organization, name);
            await chooseDelete(page, organization, name);
            await confirmDelete(page, name);
            const frame = new FramePage(page);
            await expect(projectPanel(page, name).getByRole("status")).toHaveText("Deleting");
            await expect(page.getByRole("region", { name: "Deleting" })).toBeVisible();
            for (const section of changeableSections(page)) {
                await expect(section).toHaveCount(0);
            }
            await expect(page.getByRole("button", { name: "Retry", exact: true })).toHaveCount(0);
            await frame.expectActive(name);
            await frame.expectAccessible();
            expect(held.deletes).toBe(1);

            held.stage = "gone";
            await expect(projectPanel(page, name)).toHaveCount(0);
            await frame.expectTabs(["Projects"]);
            await frame.expectActive("Projects");
            await expect(page.getByRole("link", { name })).toHaveCount(0);
        },
    );

    test(
        "shows deletion failed with Retry and nothing else to change, and Retry shows deleting again until the project is gone",
        { tag: "@step-3" },
        async ({ page, request }) => {
            const organization = await createReadyOrganization(request);
            const name = freshName("Stuck");
            await createProject(request, organization.slug, name);
            const held = await holdDeletion(page, organization, name);
            await chooseDelete(page, organization, name);
            await confirmDelete(page, name);
            const frame = new FramePage(page);
            await expect(page.getByRole("region", { name: "Deleting" })).toBeVisible();

            held.stage = "deletion failed";
            const status = projectPanel(page, name).getByRole("status");
            await expect(status).toHaveText("Deletion failed");
            for (const section of changeableSections(page)) {
                await expect(section).toHaveCount(0);
            }
            await frame.expectAccessible();

            await page.getByRole("button", { name: "Retry", exact: true }).click();
            await expect(status).toHaveText("Deleting");
            expect(held.retries).toBe(1);
            await expect(page.getByRole("button", { name: "Retry", exact: true })).toHaveCount(0);

            held.stage = "gone";
            await expect(projectPanel(page, name)).toHaveCount(0);
            await frame.expectTabs(["Projects"]);
            await expect(page.getByRole("link", { name })).toHaveCount(0);
        },
    );

    test(
        "keeps the project as it was and still listed when the confirmation is cancelled",
        { tag: "@step-1" },
        async ({ page, request }) => {
            const organization = await createReadyOrganization(request);
            const name = freshName("Kept");
            await createProject(request, organization.slug, name);
            await chooseDelete(page, organization, name);
            await confirmation(page, name).getByRole("button", { name: "Cancel", exact: true }).click();
            const frame = new FramePage(page);
            await expect(confirmation(page, name)).toHaveCount(0);
            await frame.expectActive(name);
            await frame.expectAccessible();
            await frame.tab("Projects").click();
            await expect(page.getByRole("link", { name })).toBeVisible();
        },
    );
});
