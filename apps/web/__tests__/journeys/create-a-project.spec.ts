import { expect, test, type Page } from "@playwright/test";
import { createOrganization, createProject, createReadyOrganization, freshName, projectNamesOf } from "../support/data";
import { moveOrganizationTo } from "../support/organization-status";
import { FramePage, type OpenedOrganization } from "../support/frame";

const form = (page: Page) => page.getByRole("dialog", { name: "Create project", exact: true });
const nameField = (page: Page) => form(page).getByRole("textbox", { name: "Project name" });
const reason = (page: Page) => form(page).getByRole("alert");
const projects = (page: Page) => page.getByRole("list", { name: "Projects" }).getByRole("listitem");
const createControl = (page: Page) => page.getByRole("button", { name: "Create project", exact: true });
const submit = (page: Page) => form(page).getByRole("button", { name: "Create project", exact: true });

/**
 * Opens the create form, which appears over the project list, from the list's control.
 * @param page the page to drive
 * @param organization the organization whose page it opens over
 */
const openForm = async (page: Page, organization: OpenedOrganization) => {
    await new FramePage(page).openOrganization(organization);
    await createControl(page).click();
    await expect(form(page)).toBeVisible();
};

test.describe("Create a project with a name alone", () => {
    test(
        "the project list and the invitation to create a first project both open the create form over the list",
        { tag: "@step-1" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const organization = await createReadyOrganization(request);
            // An organization with no project shows the invitation, and one with projects shows the list.
            await frame.openOrganization(organization);
            await expect(projects(page)).toHaveCount(0);
            await createControl(page).click();
            await expect(form(page)).toBeVisible();
            await expect(nameField(page)).toBeVisible();
            await frame.expectAccessible();

            await createProject(request, organization.slug, freshName("Listed"));
            await frame.openOrganization(organization);
            await expect(projects(page)).toHaveCount(1);
            await createControl(page).click();
            await expect(form(page)).toBeVisible();
            await expect(nameField(page)).toBeVisible();
            await frame.expectAccessible();
        },
    );

    test(
        "the form shows the name rules and that a name cannot be changed, so to correct it the project is deleted and created again",
        { tag: ["@step-1", "@step-2"] },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            await openForm(page, await createReadyOrganization(request));
            await expect(form(page).getByText(/1 to 20/)).toBeVisible();
            await expect(
                form(page)
                    .getByText(/letters, digits and spaces/i)
                    .first(),
            ).toBeVisible();
            await expect(form(page).getByText(/A name cannot be changed later/)).toBeVisible();
            await expect(form(page).getByText(/delete the project and create it again/)).toBeVisible();
            await frame.expectAccessible();
        },
    );

    test(
        "a name taken by another project in other letter case cannot be created, and the reason shows beside the field and it stays typed",
        { tag: "@step-2" },
        async ({ page, request }) => {
            const organization = await createReadyOrganization(request);
            const existing = freshName("Billing");
            await createProject(request, organization.slug, existing);
            const typed = existing.toLowerCase();
            const frame = new FramePage(page);
            await openForm(page, organization);
            await nameField(page).fill(typed);
            await nameField(page).blur();
            await expect(reason(page)).toContainText("already exists");
            await expect(submit(page)).toBeDisabled();
            await expect(nameField(page)).toHaveValue(typed);
            await expect(form(page)).toBeVisible();
            await frame.expectAccessible();
            await form(page).getByRole("button", { name: "Cancel", exact: true }).click();
            await expect(form(page)).toHaveCount(0);
            await expect(projects(page).filter({ hasText: existing })).toHaveCount(1);
            await expect(projects(page).filter({ hasText: new RegExp(`^${typed}$`) })).toHaveCount(0);
        },
    );

    test(
        "a valid free name opens the new project in its own tab, titled with its name",
        { tag: "@step-3" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const organization = await createReadyOrganization(request);
            const name = freshName("Reports");
            await openForm(page, organization);
            await nameField(page).fill(name);
            await submit(page).click();
            await expect(form(page)).toHaveCount(0);
            await frame.expectActive(name);
            await expect(
                page.getByRole("region", { name: "Danger zone" }).getByRole("button", { name: "Delete project" }),
            ).toBeVisible();
            await expect(page.getByRole("alert")).toHaveCount(0);
            await frame.expectAccessible();
        },
    );

    test(
        "each created project opens in a tab placed first after the Projects tab, and the tabs already open stay",
        { tag: "@step-3" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const organization = await createReadyOrganization(request);
            const [first, second, third] = [freshName("Alpha"), freshName("Beta"), freshName("Gamma")];
            await openForm(page, organization);
            await nameField(page).fill(first);
            await submit(page).click();
            await frame.expectActive(first);
            for (const name of [second, third]) {
                await frame.tab("Projects").click();
                await createControl(page).click();
                await nameField(page).fill(name);
                await submit(page).click();
                await expect(form(page)).toHaveCount(0);
                await frame.expectActive(name);
            }
            await frame.expectTabs(["Projects", third, second, first]);
            await page.reload();
            await frame.expectTabs(["Projects", third, second, first]);
            await frame.expectActive(third);
            await frame.expectAccessible();
        },
    );

    test(
        "a name of non-Latin letters that the name rules accept is explained on the form and creates nothing",
        { tag: "@step-2" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const organization = await createReadyOrganization(request);
            const typed = "支付系统";
            await openForm(page, organization);
            await nameField(page).fill(typed);
            await submit(page).click();
            await expect(reason(page)).toHaveText("Use at least one letter or digit from the Latin alphabet.");
            await expect(nameField(page)).toHaveValue(typed);
            await expect(form(page)).toBeVisible();
            await expect(page).toHaveURL(new RegExp(`/${organization.slug}$`));
            await frame.expectAccessible();
            expect(await projectNamesOf(request, organization.slug)).not.toContain(typed);
        },
    );

    test(
        "is unavailable while the organization is preparing, and says why",
        { tag: "@step-4" },
        async ({ page, request }) => {
            const organization = await createOrganization(request);
            await new FramePage(page).openOrganization(organization);

            await expect(createControl(page)).toBeDisabled();
            await expect(page.getByText("Projects can be created once the organization is ready.")).toBeVisible();
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "is unavailable while the organization is being deleted, and says why",
        { tag: "@step-4" },
        async ({ page, request }) => {
            const organization = await createReadyOrganization(request);
            await moveOrganizationTo(organization.slug, "deleting");
            await new FramePage(page).openOrganization(organization);

            await expect(createControl(page)).toBeDisabled();
            await expect(
                page.getByText(
                    "Projects cannot be created while the organization is being deleted or its deletion failed.",
                ),
            ).toBeVisible();
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "shows why a create is refused when the page was out of date, and creates nothing",
        { tag: "@step-4" },
        async ({ page, request }) => {
            const organization = await createReadyOrganization(request);
            const name = freshName("Late");
            await openForm(page, organization);
            await moveOrganizationTo(organization.slug, "deleting");

            await nameField(page).fill(name);
            await submit(page).click();

            await expect(reason(page)).toContainText("being deleted or its deletion failed");
            expect(await projectNamesOf(request, organization.slug)).not.toContain(name);
            await new FramePage(page).expectAccessible();
        },
    );
});
