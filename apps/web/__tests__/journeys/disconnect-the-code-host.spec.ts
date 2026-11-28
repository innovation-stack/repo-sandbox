import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { createProject, createReadyOrganization, freshName } from "../support/data";
import { FramePage } from "../support/frame";

type Outcome = { readonly status: 204 } | { readonly status: number; readonly code: string };

const removed: Outcome = { status: 204 };
const keyNotRemoved: Outcome = { status: 503, code: "CODE_HOST_KEY_NOT_REMOVED" };
const storageUnavailable: Outcome = { status: 503, code: "STORAGE_UNAVAILABLE" };

const codeHost = (page: Page) => page.getByRole("region", { name: "Code host" });
const confirmation = (page: Page) => page.getByRole("alertdialog", { name: "Disconnect from GitHub" });

/**
 * A project of its own in an organization of its own, connected to GitHub and opened in its tab, whose connection is
 * answered as the contract states it, since no code host answers in this run (the server's own handling of a
 * disconnection is proved in the http-server's tests): it reads as connected until a disconnection is accepted.
 * @param page the page to drive
 * @param request the api client of the test
 * @param outcomes what each disconnection answers, in turn, as a status and, for a failure, its code; the last one answers every one after it
 * @returns how many disconnections were asked for
 */
const openConnectedProject = async (page: Page, request: APIRequestContext, outcomes: Outcome[]) => {
    const name = freshName("Repo");
    const { slug: organization } = await createReadyOrganization(request);
    await createProject(request, organization, name);
    const project = name.toLowerCase();
    const base = `**/api/organizations/${organization}/projects/${project}`;
    let connected = true;
    let asked = 0;
    await page.route(`${base}/code-host`, async (route) => {
        if (route.request().method() === "DELETE") {
            asked += 1;
            const outcome = outcomes[Math.min(asked, outcomes.length) - 1] ?? storageUnavailable;
            connected = connected && outcome.status !== 204;
            await route.fulfill(
                "code" in outcome ? { status: outcome.status, json: { code: outcome.code } } : { status: 204 },
            );
        } else {
            await route.fulfill({
                json: connected
                    ? { appId: "412873", installationId: "50219338", connected: true }
                    : { appId: "412873", installationId: "50219338", connected: false },
            });
        }
    });
    await page.route(`${base}/repositories`, (route) =>
        route.fulfill({ json: { repositories: [{ name: "acme/api", defaultBranch: "main" }] } }),
    );
    await page.goto(`/${organization}/${project}`);
    await new FramePage(page).expectActive(name);
    return { asked: () => asked };
};

test.describe("Disconnect the code host", () => {
    test(
        "choosing to disconnect asks for confirmation that says what goes, what stays, that deleting the project removes everything and that nothing on GitHub changes",
        { tag: "@step-1" },
        async ({ page, request }) => {
            const { asked } = await openConnectedProject(page, request, [removed]);
            await expect(codeHost(page).getByRole("status")).toContainText("Connected");
            await codeHost(page).getByRole("button", { name: "Disconnect" }).click();
            const dialog = confirmation(page);
            await expect(dialog).toBeVisible();
            await expect(dialog).toContainText("RepoSandbox can no longer read your code");
            await expect(dialog).toContainText("RepoSandbox deletes its copy of the private key");
            await expect(dialog).toContainText("What the project holds stays");
            await expect(dialog).toContainText("Deleting the project removes everything it holds");
            await expect(dialog).toContainText("Nothing changes on GitHub");
            expect(asked()).toBe(0);
            await new FramePage(page).expectAccessible();
            await dialog.getByRole("button", { name: "Cancel" }).click();
            await expect(dialog).toHaveCount(0);
            await expect(codeHost(page).getByRole("status")).toContainText("Connected");
            expect(asked()).toBe(0);
        },
    );

    test(
        "confirming disconnects the project: no repositories are shown and Connect to GitHub is offered again",
        { tag: "@step-2" },
        async ({ page, request }) => {
            await openConnectedProject(page, request, [removed]);
            await expect(page.getByRole("region", { name: "Repositories", exact: true })).toBeVisible();
            await codeHost(page).getByRole("button", { name: "Disconnect" }).click();
            await confirmation(page).getByRole("button", { name: "Disconnect", exact: true }).click();
            await expect(confirmation(page)).toHaveCount(0);
            await expect(codeHost(page).getByRole("button", { name: "Connect to GitHub" })).toBeVisible();
            await expect(codeHost(page).getByRole("button", { name: "Disconnect" })).toHaveCount(0);
            await expect(page.getByRole("region", { name: "Repositories", exact: true })).toHaveCount(0);
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "a key that cannot be removed is explained with Try again, the project stays connected, and trying again disconnects it",
        { tag: "@step-2" },
        async ({ page, request }) => {
            const { asked } = await openConnectedProject(page, request, [keyNotRemoved, removed]);
            await codeHost(page).getByRole("button", { name: "Disconnect" }).click();
            await confirmation(page).getByRole("button", { name: "Disconnect", exact: true }).click();
            await expect(confirmation(page).getByRole("alert")).toContainText("nothing was changed");
            await expect(confirmation(page).getByRole("alert")).toContainText("Try again");
            // The open confirmation hides the page behind it from the accessibility tree.
            await expect(
                page
                    .getByRole("region", { name: "Code host", includeHidden: true })
                    .getByRole("status", { includeHidden: true }),
            ).toContainText("Connected");
            await new FramePage(page).expectAccessible();
            await confirmation(page).getByRole("button", { name: "Try again" }).click();
            await expect(confirmation(page)).toHaveCount(0);
            await expect(codeHost(page).getByRole("button", { name: "Connect to GitHub" })).toBeVisible();
            expect(asked()).toBe(2);
        },
    );

    test(
        "a disconnection that could not be finished says the key may already be deleted, with Try again, and trying again finishes it",
        { tag: "@step-2" },
        async ({ page, request }) => {
            const { asked } = await openConnectedProject(page, request, [storageUnavailable, removed]);
            await codeHost(page).getByRole("button", { name: "Disconnect" }).click();
            await confirmation(page).getByRole("button", { name: "Disconnect", exact: true }).click();
            const alert = confirmation(page).getByRole("alert");
            await expect(alert).toContainText("may already have deleted");
            await expect(alert).toContainText("Try again");
            await expect(alert).not.toContainText("nothing was changed");
            await new FramePage(page).expectAccessible();
            await confirmation(page).getByRole("button", { name: "Try again" }).click();
            await expect(confirmation(page)).toHaveCount(0);
            await expect(codeHost(page).getByRole("button", { name: "Connect to GitHub" })).toBeVisible();
            expect(asked()).toBe(2);
        },
    );
});
