import { expect, test, type Page } from "@playwright/test";
import { FramePage } from "../support/frame";

type Status = "preparing" | "ready" | "failed" | "deleting" | "deletion failed";

const details = (page: Page) => page.getByRole("region", { name: "Details" });
const statusArea = (page: Page) => details(page).getByRole("status");

/**
 * A name no other test or earlier run has used, so a test makes its own data whatever order they run in.
 * @param prefix the readable start of the name
 * @returns a valid name of at most 20 letters and digits
 */
const freshName = (prefix: string) => `${prefix}${Math.random().toString(36).slice(2, 8)}`;

/**
 * Makes the api answer the organization's page with the given status and no projects, in the contract's words; the provisioner that
 * moves a status is not part of this run, so the answer is given as the contract states it.
 * @param page the page to drive
 * @param name the organization's name, which is also its address name in lower case
 * @param answer what the api answers now, read again at every ask
 */
const answerWith = async (page: Page, name: string, answer: () => { status: Status; failureReason?: string }) => {
    await page.route(`**/api/organizations/${name.toLowerCase()}`, (route) =>
        route.fulfill({ json: { name, slug: name.toLowerCase(), ...answer() } }),
    );
    await page.route(`**/api/organizations/${name.toLowerCase()}/projects`, (route) =>
        route.fulfill({ json: { organizationName: name, projects: [] } }),
    );
};

test.describe("See an organization's status", () => {
    test(
        "an organization's page shows its status as preparing, ready or failed",
        { tag: "@step-1" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const created = freshName("Fresh");
            expect((await request.post("/api/organizations", { data: { name: created } })).status()).toBe(201);
            await page.goto(`/${created.toLowerCase()}`);
            await expect(frame.titled(created)).toBeVisible();
            await expect(statusArea(page)).toContainText("Preparing");

            const ready = freshName("Ready");
            await answerWith(page, ready, () => ({ status: "ready" }));
            await page.goto(`/${ready.toLowerCase()}`);
            await expect(frame.titled(ready)).toBeVisible();
            await expect(statusArea(page)).toContainText("Ready");

            const failed = freshName("Failed");
            await answerWith(page, failed, () => ({ status: "failed", failureReason: "unknown" }));
            await page.goto(`/${failed.toLowerCase()}`);
            await expect(frame.titled(failed)).toBeVisible();
            await expect(statusArea(page)).toContainText("Failed");
            await frame.expectAccessible();
        },
    );

    test(
        "a failed organization's page shows failed with the reason it failed, in words, and nothing else of the failure",
        { tag: ["@step-1", "@step-3"] },
        async ({ page }) => {
            const frame = new FramePage(page);
            const name = freshName("Broken");
            await answerWith(page, name, () => ({ status: "failed", failureReason: "quota exceeded" }));
            await page.goto(`/${name.toLowerCase()}`);
            await expect(frame.titled(name)).toBeVisible();
            await expect(statusArea(page)).toContainText("Failed");
            await expect(statusArea(page)).toContainText("Reason: The cloud account reached a limit");
            await expect(statusArea(page)).not.toContainText("quota exceeded");
            await frame.expectAccessible();
        },
    );

    for (const removal of [
        {
            status: "deleting",
            answer: { status: "deleting" },
            shown: ["Deleting", "This organization is being removed", "There is nothing to do meanwhile"],
        },
        {
            status: "deletion failed",
            answer: { status: "deletion failed", failureReason: "timeout" },
            shown: [
                "Deletion failed",
                "It took longer than allowed",
                "This organization could not be removed",
                "Delete it again to try again",
            ],
        },
    ] as const) {
        test(
            `an organization's page tells in the catalog's words what is happening and what to do, with no ids, addresses or Azure names, when its status is ${removal.status}`,
            { tag: "@step-3" },
            async ({ page }) => {
                const frame = new FramePage(page);
                const name = freshName("Removal");
                await answerWith(page, name, () => removal.answer);
                await page.goto(`/${name.toLowerCase()}`);
                await expect(frame.titled(name)).toBeVisible();
                for (const text of removal.shown) {
                    await expect(statusArea(page)).toContainText(text);
                }
                await expect(statusArea(page)).not.toContainText(removal.status.replace(" ", "_"));
                await expect(statusArea(page)).not.toContainText(
                    /[0-9a-f]{8}-[0-9a-f]{4}|https?:|azure|vault|\.[a-z]{2,}\b/i,
                );
                await frame.expectAccessible();
            },
        );
    }

    for (const failure of [
        { reason: "configuration missing", words: "This organization has no limits set, so it cannot be prepared" },
        {
            reason: "configuration unreadable",
            words: "This organization's limits could not be read, so it cannot be prepared",
        },
    ] as const) {
        test(
            `a failed organization's page tells in the catalog's words what happened and what to do when its configuration failed: ${failure.reason}`,
            { tag: "@step-3" },
            async ({ page }) => {
                const frame = new FramePage(page);
                const name = freshName("Config");
                await answerWith(page, name, () => ({ status: "failed", failureReason: failure.reason }));
                await page.goto(`/${name.toLowerCase()}`);
                await expect(frame.titled(name)).toBeVisible();
                await expect(statusArea(page)).toContainText("Failed");
                await expect(statusArea(page)).toContainText(failure.words);
                await expect(statusArea(page)).toContainText("Delete it and create it again");
                await expect(statusArea(page)).toContainText("contact the RepoSandbox team if it fails again");
                await expect(statusArea(page)).not.toContainText(failure.reason);
                await expect(statusArea(page)).not.toContainText(/[0-9a-f]{8}-[0-9a-f]{4}|https?:|\.[a-z]{2,}\b/);
                await frame.expectAccessible();
            },
        );
    }

    for (const turn of [
        { word: "Ready", answer: { status: "ready" }, shown: ["Ready"] },
        {
            word: "Failed",
            answer: { status: "failed", failureReason: "unreachable" },
            shown: ["Failed", "Reason: The cloud could not be reached"],
        },
    ] as const) {
        test(
            `an open page of a preparing organization shows the new status when it turns ready or failed, without a manual reload: it turns ${turn.word.toLowerCase()}`,
            { tag: "@step-2" },
            async ({ page }) => {
                const frame = new FramePage(page);
                const name = freshName(turn.word);
                let turned = false;
                await answerWith(page, name, () => (turned ? turn.answer : { status: "preparing" }));
                await page.goto(`/${name.toLowerCase()}`);
                await expect(frame.titled(name)).toBeVisible();
                await expect(statusArea(page)).toContainText("Preparing");
                // A marker the page keeps only while it is the same document: a reload would lose it.
                await page.evaluate("window.openedBefore = true");
                turned = true;
                for (const text of turn.shown) {
                    await expect(statusArea(page)).toContainText(text, { timeout: 20_000 });
                }
                expect(await page.evaluate("window.openedBefore === true")).toBe(true);
                await frame.expectAccessible();
            },
        );
    }
});
