import { expect, test, type Page } from "@playwright/test";
import { createOrganization, createProject, createReadyOrganization, freshName } from "../support/data";
import { moveOrganizationTo } from "../support/organization-status";
import { FramePage, type OpenedOrganization } from "../support/frame";

const dangerZone = (page: Page) => page.getByRole("region", { name: "Danger zone" });
const deleteControl = (page: Page) =>
    dangerZone(page).getByRole("button", { name: "Delete organization", exact: true });
const confirmation = (page: Page, name: string) =>
    page.getByRole("alertdialog", { name: `Delete organization ${name}`, exact: true });

/**
 * Opens the organization and chooses Delete in its Danger zone.
 * @param page the page to drive
 * @param organization the organization to open
 * @returns the confirmation that opens
 */
const chooseDelete = async (page: Page, organization: OpenedOrganization) => {
    await new FramePage(page).openOrganization(organization);
    await deleteControl(page).click();
    const dialog = confirmation(page, organization.name);
    await expect(dialog).toBeVisible();
    return dialog;
};

/**
 * Answers the organization's page and its deletion as the server does for an organization that is ready, which no
 * organization of this run is since the provisioner that readies one is not part of this run: the first deletion fails as
 * the server does when its storage is unreachable, the next one succeeds and the organization shows deleting, and once the
 * test says its removal is over the organization is gone from its address and from the list, which then holds no
 * organization.
 * @param page the page to drive
 * @param organization the organization the api answers for
 * @returns how many times Delete was pressed, and a way to end the removal
 */
const answerAsReady = async (page: Page, organization: OpenedOrganization) => {
    const held = { deletes: 0, deleting: false, gone: false, finish: () => (held.gone = true) };
    const own = () => ({
        name: organization.name,
        slug: organization.slug,
        status: held.deleting ? "deleting" : "ready",
    });
    await page.route(`**/api/organizations/${organization.slug}`, async (route) => {
        const method = route.request().method();
        if (method === "DELETE") {
            held.deletes += 1;
            if (held.deletes === 1) {
                await route.fulfill({ status: 503, json: { code: "STORAGE_UNAVAILABLE" } });
            } else {
                held.deleting = true;
                await route.fulfill({ status: 204 });
            }
        } else if (held.gone) {
            await route.fulfill({ status: 404, json: { code: "ORGANIZATION_NOT_FOUND" } });
        } else {
            await route.fulfill({ json: own() });
        }
    });
    await page.route(`**/api/organizations/${organization.slug}/projects`, (route) =>
        route.fulfill({ json: { organizationName: organization.name, projects: [] } }),
    );
    await page.route("**/api/organizations", (route) =>
        route.fulfill({ json: { organizations: held.gone ? [] : [own()] } }),
    );
    return held;
};

test.describe("Delete an organization", () => {
    test(
        "says how many projects to delete first and offers no Delete while the organization has a project",
        { tag: "@step-1" },
        async ({ page, request }) => {
            const organization = await createReadyOrganization(request);
            await createProject(request, organization.slug, freshName("Billing"));
            await new FramePage(page).openOrganization(organization);

            await expect(dangerZone(page)).toContainText("Projects to delete first: 1");
            await expect(deleteControl(page)).toBeDisabled();
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "opens a confirmation that names the organization and says it cannot be undone, enables Delete organization only for the exact name, and keeps everything when cancelled or escaped",
        { tag: "@step-1" },
        async ({ page, request }) => {
            const organization = await createReadyOrganization(request);
            const dialog = await chooseDelete(page, organization);
            await expect(dialog.getByText("This cannot be undone.", { exact: false })).toBeVisible();
            const typed = dialog.getByRole("textbox", { name: "Type the organization name to confirm" });
            const confirm = dialog.getByRole("button", { name: "Delete organization", exact: true });

            await expect(confirm).toBeDisabled();
            await typed.fill(organization.name.toLowerCase());
            await expect(confirm).toBeDisabled();
            await typed.fill(`${organization.name} `);
            await expect(confirm).toBeDisabled();
            await typed.fill(organization.name);
            await expect(confirm).toBeEnabled();
            await new FramePage(page).expectAccessible();

            await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
            await expect(dialog).toHaveCount(0);
            await deleteControl(page).click();
            await expect(dialog).toBeVisible();
            await page.keyboard.press("Escape");
            await expect(dialog).toHaveCount(0);
            await new FramePage(page).expectActive("Projects");
            expect((await request.get(`/api/organizations/${organization.slug}`)).status()).toBe(200);
        },
    );

    test(
        "offers no Delete while the organization is preparing and says when it comes, then offers it once it is ready",
        { tag: "@step-1" },
        async ({ page, request }) => {
            const organization = await createOrganization(request);
            const frame = new FramePage(page);
            await frame.openOrganization(organization);

            await expect(deleteControl(page)).toBeDisabled();
            await expect(dangerZone(page).getByText("It can be deleted once it is ready or has failed.")).toBeVisible();
            await frame.expectAccessible();

            await moveOrganizationTo(organization.slug, "ready");
            await frame.openOrganization(organization);
            await expect(deleteControl(page)).toBeEnabled();
        },
    );

    test(
        "shows a failed deletion in the confirmation and tries again when Delete is pressed again, then shows the organization deleting on its page, and leaves the person on the list of organizations without it, which shows its empty state, once its removal is over",
        { tag: ["@step-2", "@step-3", "@step-4"] },
        async ({ page }) => {
            const name = freshName("Ready");
            const opened: OpenedOrganization = { name, slug: name.toLowerCase() };
            const held = await answerAsReady(page, opened);
            await new FramePage(page).openOrganization(opened);
            await expect(dangerZone(page)).toBeVisible();
            await expect(dangerZone(page)).not.toContainText("Projects to delete first");
            const dialog = await chooseDelete(page, opened);
            await dialog.getByRole("textbox", { name: "Type the organization name to confirm" }).fill(opened.name);
            await dialog.getByRole("button", { name: "Delete organization", exact: true }).click();

            await expect(dialog.getByRole("alert")).toContainText("The organization cannot be deleted");
            await expect(dialog.getByRole("alert")).toContainText("Something went wrong on our side. Try again.");
            await expect(page).toHaveURL(new RegExp(`/${opened.slug}$`));
            await dialog.getByRole("button", { name: "Try again", exact: true }).click();

            await expect(dialog).toHaveCount(0);
            await expect(page).toHaveURL(new RegExp(`/${opened.slug}$`));
            await expect(page.getByRole("region", { name: "Details" }).getByRole("status")).toContainText("Deleting");
            await expect(deleteControl(page)).toBeDisabled();
            held.finish();

            await expect(page).toHaveURL(/\/$/, { timeout: 20_000 });
            await expect(page.getByText("No organizations yet")).toBeVisible();
            await expect(page.getByRole("link", { name: opened.name, exact: true })).toHaveCount(0);
            expect(held.deletes).toBe(2);
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "deletes a ready organization through the real server, which shows it deleting on its page with its name still reserved",
        { tag: "@step-2" },
        async ({ page, request }) => {
            const organization = await createOrganization(request);
            await moveOrganizationTo(organization.slug, "ready");
            const dialog = await chooseDelete(page, organization);
            await dialog
                .getByRole("textbox", { name: "Type the organization name to confirm" })
                .fill(organization.name);
            await dialog.getByRole("button", { name: "Delete organization", exact: true }).click();

            await expect(page.getByRole("region", { name: "Details" }).getByRole("status")).toContainText("Deleting");
            await expect(page).toHaveURL(new RegExp(`/${organization.slug}$`));
            await expect(deleteControl(page)).toBeDisabled();
            expect((await request.get(`/api/organizations/${organization.slug}`)).status()).toBe(200);
            const again = await request.post("/api/organizations", { data: { name: organization.name } });
            expect(again.status()).toBe(409);
            await new FramePage(page).expectAccessible();
        },
    );
});
