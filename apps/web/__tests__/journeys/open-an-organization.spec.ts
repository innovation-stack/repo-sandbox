import { expect, test } from "@playwright/test";
import { createProject, createReadyOrganization } from "../support/data";
import { FramePage } from "../support/frame";

test.describe("Opening an organization from the start", () => {
    test(
        "picking an organization from the list lands at its address and lists its projects",
        { tag: ["@step-1", "@step-2"] },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const organization = await createReadyOrganization(request);
            await createProject(request, organization.slug, "Claims engine");
            await page.goto("/");
            await expect(frame.titled("Organizations")).toBeVisible();
            await page
                .getByRole("main")
                .getByRole("list", { name: "Organizations" })
                .getByRole("link", { name: organization.name })
                .click();
            await expect(page).toHaveURL(new RegExp(`/${organization.slug}$`));
            await expect(frame.organizationStep(organization.name)).toBeVisible();
            await expect(frame.titled(organization.name)).toBeVisible();
            await expect(page.getByRole("list", { name: "Projects" }).getByRole("listitem")).toHaveText([
                /Claims engine/,
            ]);
            await frame.expectAccessible();
        },
    );
});
