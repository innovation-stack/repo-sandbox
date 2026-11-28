import { expect, test, type Page } from "@playwright/test";
import { FramePage } from "../support/frame";

const form = (page: Page) => page.getByRole("dialog", { name: "Create organization", exact: true });
const nameField = (page: Page) => form(page).getByRole("textbox", { name: "Organization name" });
const reason = (page: Page) => form(page).getByRole("alert");
const createControl = (page: Page) => page.getByRole("button", { name: "Create organization", exact: true });
const submit = (page: Page) => form(page).getByRole("button", { name: "Create organization", exact: true });

/**
 * A name no other test or earlier run has used, so a test makes its own data whatever order they run in.
 * @param prefix the readable start of the name
 * @returns a valid name of at most 20 letters and digits
 */
const freshName = (prefix: string) => `${prefix}${Math.random().toString(36).slice(2, 8)}`;

/**
 * Opens the create form, which appears over the application's start, from the start's control.
 * @param page the page to drive
 */
const openForm = async (page: Page) => {
    await page.goto("/");
    await createControl(page).click();
    await expect(form(page)).toBeVisible();
};

test.describe("Create an organization with a name alone", () => {
    test(
        "a valid free name lands the person at the organization's address, made from the name, where its name and the status preparing show",
        { tag: ["@step-1", "@step-3"] },
        async ({ page }) => {
            const frame = new FramePage(page);
            const name = freshName("Customer");
            await openForm(page);
            await frame.expectAccessible();
            await expect(submit(page)).toBeDisabled();
            await nameField(page).fill(name);
            await expect(submit(page)).toBeEnabled();
            await submit(page).click();
            await expect(page).toHaveURL(new RegExp(`/${name.toLowerCase()}$`));
            await expect(form(page)).toHaveCount(0);
            await expect(frame.titled(name)).toBeVisible();
            const details = page.getByRole("region", { name: "Details" });
            await expect(details.getByRole("status")).toContainText("Preparing");
            await expect(page.getByRole("alert")).toHaveCount(0);
            await frame.expectAccessible();
        },
    );

    test(
        "a name another organization has, in other letter case, cannot be created, and the reason shows beside the field and it stays typed",
        { tag: "@step-2" },
        async ({ page, request }) => {
            const existing = freshName("Taken");
            expect((await request.post("/api/organizations", { data: { name: existing } })).status()).toBe(201);
            const frame = new FramePage(page);
            await openForm(page);
            await nameField(page).fill(existing.toLowerCase());
            await nameField(page).blur();
            await expect(reason(page)).toContainText("already exists");
            await expect(submit(page)).toBeDisabled();
            await expect(nameField(page)).toHaveValue(existing.toLowerCase());
            await expect(form(page)).toBeVisible();
            await frame.expectAccessible();
        },
    );

    test(
        "when the server cannot store the organization the form says so above its buttons, stays open and does not leave the start",
        { tag: "@step-3" },
        async ({ page }) => {
            const frame = new FramePage(page);
            // The store failing is not something a run can cause, so the answer is the contract's: 503 with the code.
            await page.route("**/api/organizations", async (route) => {
                if (route.request().method() === "POST") {
                    await route.fulfill({ status: 503, json: { code: "STORAGE_UNAVAILABLE" } });
                } else {
                    await route.fallback();
                }
            });
            await openForm(page);
            await nameField(page).fill(freshName("Unstored"));
            await submit(page).click();
            await expect(reason(page)).toContainText("The organization cannot be created");
            await expect(reason(page)).toContainText("Something went wrong on our side. Try again.");
            await expect(form(page)).toBeVisible();
            await expect(page).toHaveURL(/\/$/);
            await frame.expectAccessible();
        },
    );
});
