import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { createProject, createReadyOrganization, freshName } from "../support/data";
import { FramePage } from "../support/frame";
import { moveOrganizationTo } from "../support/organization-status";

const key = "-----BEGIN RSA PRIVATE KEY-----\nSECRETKEYBODY\n-----END RSA PRIVATE KEY-----";

const codeHost = (page: Page) => page.getByRole("region", { name: "Code host" });
const modal = (page: Page) => page.getByRole("dialog");

/**
 * A project of its own in an organization of its own, which is ready, opened in its tab.
 * @param page the page to drive
 * @param request the api client of the test
 * @returns the project's address name
 */
const openProjectOfAReadyOrganization = async (page: Page, request: APIRequestContext) => {
    const name = freshName("Repo");
    const { slug: organization } = await createReadyOrganization(request);
    await createProject(request, organization, name);
    await page.goto(`/${organization}/${name.toLowerCase()}`);
    await new FramePage(page).expectActive(name);
    return { organization, project: name.toLowerCase() };
};

/**
 * Answers the connection of a project as the contract states it, since no code host answers in this run (the server's own
 * handling of each answer is proved in the http-server's tests): it reads as not
 * connected until a code host accepts the credentials, and then as connected, with the key never in an answer.
 * @param page the page to drive
 * @param organization the organization's address name
 * @param project the project's address name
 * @param outcome what the code host answers when the credentials are submitted
 */
const answerConnection = async (
    page: Page,
    organization: string,
    project: string,
    outcome: () => { status: number; body?: { code: string } },
) => {
    let connected = false;
    await page.route(`**/api/organizations/${organization}/projects/${project}/code-host`, async (route) => {
        if (route.request().method() === "PUT") {
            const { status, body } = outcome();
            connected = status === 204;
            await route.fulfill(body === undefined ? { status } : { status, json: body });
        } else {
            await route.fulfill({
                json: connected
                    ? { appId: "412873", installationId: "50219338", connected: true }
                    : { appId: null, installationId: null, connected: false },
            });
        }
    });
};

/**
 * Opens the modal, enters the credentials and submits them.
 * @param page the page to drive
 */
const submitCredentials = async (page: Page) => {
    await modal(page).getByRole("textbox", { name: "App id" }).fill("412873");
    await modal(page).getByRole("textbox", { name: "Installation id" }).fill("50219338");
    await modal(page).getByRole("textbox", { name: "Private key" }).fill(key);
    await modal(page).getByRole("button", { name: "Connect to GitHub", exact: true }).click();
};

test.describe("Connect a code host", () => {
    test(
        "a project with no connection in a ready organization offers GitHub as the only code host and opens its steps when picked",
        { tag: "@step-1" },
        async ({ page, request }) => {
            await openProjectOfAReadyOrganization(page, request);
            const writes: string[] = [];
            page.on("request", (sent) => {
                if (sent.method() !== "GET") {
                    writes.push(sent.url());
                }
            });
            await expect(codeHost(page).getByText("No code host connected")).toBeVisible();
            const choices = codeHost(page).getByRole("button");
            await expect(choices).toHaveCount(1);
            await expect(choices).toHaveText("Connect to GitHub");
            await choices.click();
            await expect(modal(page).getByRole("textbox", { name: "App id" })).toBeVisible();
            await expect(modal(page).getByRole("textbox", { name: "Installation id" })).toBeVisible();
            await expect(modal(page).getByRole("textbox", { name: "Private key" })).toBeVisible();
            const connect = modal(page).getByRole("button", { name: "Connect to GitHub", exact: true });
            await expect(connect).toBeDisabled();
            await modal(page).getByRole("textbox", { name: "App id" }).fill("412873");
            await modal(page).getByRole("textbox", { name: "Installation id" }).fill("50219338");
            await expect(connect).toBeDisabled();
            await modal(page).getByRole("textbox", { name: "Private key" }).fill(key);
            await expect(connect).toBeEnabled();
            await expect(modal(page).getByRole("link", { name: /Learn more/ })).toHaveAttribute("target", "_blank");
            await new FramePage(page).expectAccessible();
            await modal(page).getByRole("button", { name: "Cancel" }).click();
            await expect(modal(page)).toHaveCount(0);
            await choices.click();
            await expect(modal(page).getByRole("textbox", { name: "App id" })).toHaveValue("");
            await expect(modal(page).getByRole("textbox", { name: "Installation id" })).toHaveValue("");
            await expect(modal(page).getByRole("textbox", { name: "Private key" })).toHaveValue("");
            expect(writes).toEqual([]);
        },
    );

    test(
        "the person who enters the credentials is shown the project as connected to GitHub with the ids",
        { tag: "@step-3" },
        async ({ page, request }) => {
            const { organization, project } = await openProjectOfAReadyOrganization(page, request);
            await answerConnection(page, organization, project, () => ({ status: 204 }));
            await page.reload();
            await codeHost(page).getByRole("button", { name: "Connect to GitHub" }).click();
            await submitCredentials(page);
            await expect(modal(page)).toHaveCount(0);
            await expect(codeHost(page).getByRole("status")).toContainText("GitHub");
            await expect(codeHost(page).getByRole("status")).toContainText("Connected");
            await expect(codeHost(page)).toContainText("412873");
            await expect(codeHost(page)).toContainText("50219338");
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "connecting a project shows it as configured, and disconnecting it as needing setup, in its row of the Projects tab and in its own tab alike",
        { tag: "@step-3" },
        async ({ page, request }) => {
            const frame = new FramePage(page);
            const name = freshName("Repo");
            const { slug: organization } = await createReadyOrganization(request);
            await createProject(request, organization, name);
            const project = name.toLowerCase();
            const base = `**/api/organizations/${organization}/projects`;
            let connected = false;
            const statusOf = () => ({ true: "configured", false: "needs setup" })[`${connected}`];
            // The server's own answers are read as they are; only the code host's side is stood in for, so the status follows the connection.
            await page.route(`${base}/${project}/code-host`, async (route) => {
                const method = route.request().method();
                if (method === "PUT" || method === "DELETE") {
                    connected = method === "PUT";
                    await route.fulfill({ status: 204 });
                } else {
                    await route.fulfill({
                        json: { appId: "412873", installationId: "50219338", connected },
                    });
                }
            });
            await page.route(`${base}/${project}/repositories`, (route) =>
                route.fulfill({ json: { repositories: [{ name: "acme/api", defaultBranch: "main" }] } }),
            );
            await page.route(`${base}/${project}`, async (route) => {
                const answered = await route.fetch();
                const body = (await answered.json()) as object;
                await route.fulfill({ response: answered, json: { ...body, status: statusOf() } });
            });
            await page.route(base, async (route) => {
                const answered = await route.fetch();
                const body = (await answered.json()) as { projects: { slug: string }[] };
                await route.fulfill({
                    response: answered,
                    json: {
                        ...body,
                        projects: body.projects.map((listed) =>
                            listed.slug === project ? { ...listed, status: statusOf() } : listed,
                        ),
                    },
                });
            });

            const inItsRow = async (word: string) => {
                await frame.tab("Projects").click();
                const row = page
                    .getByRole("list", { name: "Projects" })
                    .getByRole("listitem")
                    .filter({ hasText: name });
                await expect(row).toContainText(word);
                await frame.tab(name).click();
            };
            const inItsTab = (word: string) =>
                expect(
                    page
                        .getByRole("tabpanel", { name, exact: true })
                        .getByRole("status")
                        .filter({ hasText: /Needs setup|Configured/ }),
                ).toHaveText(word);

            await page.goto(`/${organization}/${project}`);
            await frame.expectActive(name);
            await inItsTab("Needs setup");
            await inItsRow("Needs setup");

            await codeHost(page).getByRole("button", { name: "Connect to GitHub" }).click();
            await submitCredentials(page);
            await expect(modal(page)).toHaveCount(0);
            await inItsTab("Configured");
            await inItsRow("Configured");

            await codeHost(page).getByRole("button", { name: "Disconnect" }).click();
            await page
                .getByRole("alertdialog", { name: "Disconnect from GitHub" })
                .getByRole("button", { name: "Disconnect", exact: true })
                .click();
            await expect(codeHost(page).getByRole("button", { name: "Connect to GitHub" })).toBeVisible();
            await inItsTab("Needs setup");
            await inItsRow("Needs setup");
            await frame.expectAccessible();
        },
    );

    test(
        "a connected project never shows the private key, not when it is returned to nor in its page",
        { tag: "@step-2" },
        async ({ page, request }) => {
            const { organization, project } = await openProjectOfAReadyOrganization(page, request);
            await answerConnection(page, organization, project, () => ({ status: 204 }));
            await page.reload();
            await codeHost(page).getByRole("button", { name: "Connect to GitHub" }).click();
            await submitCredentials(page);
            await expect(codeHost(page).getByRole("status")).toContainText("Connected");
            await page.goto(`/${organization}`);
            await page.goto(`/${organization}/${project}`);
            await expect(codeHost(page).getByRole("status")).toContainText("Connected");
            await expect(page.getByRole("textbox", { name: "Private key" })).toHaveCount(0);
            await expect(codeHost(page)).toContainText("never shown");
            await expect(page.getByText("SECRETKEYBODY")).toHaveCount(0);
            expect(await page.content()).not.toContain("SECRETKEYBODY");
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "a code host that refuses the credentials or is busy is explained in plain words, the key is emptied and the project stays unconnected",
        { tag: "@step-2" },
        async ({ page, request }) => {
            const { organization, project } = await openProjectOfAReadyOrganization(page, request);
            const answers = [
                { status: 422, body: { code: "CODE_HOST_REFUSED" } },
                { status: 503, body: { code: "CODE_HOST_BUSY" } },
            ];
            let asked = 0;
            await answerConnection(page, organization, project, () => {
                asked += 1;
                return answers[asked - 1] ?? { status: 204 };
            });
            await page.reload();
            await codeHost(page).getByRole("button", { name: "Connect to GitHub" }).click();
            await submitCredentials(page);
            await expect(modal(page).getByRole("alert")).toContainText("GitHub refused the credentials");
            await expect(modal(page).getByRole("alert")).toContainText("Nothing was kept");
            await expect(modal(page).getByRole("textbox", { name: "Private key" })).toHaveValue("");
            await modal(page).getByRole("textbox", { name: "Private key" }).fill(key);
            await modal(page).getByRole("button", { name: "Try again" }).click();
            await expect(modal(page).getByRole("alert")).toContainText("Connecting did not work");
            await expect(modal(page).getByRole("alert")).toContainText("Try again in a minute");
            await expect(modal(page).getByRole("textbox", { name: "Private key" })).toHaveValue("");
            await expect(codeHost(page).getByRole("status")).toHaveCount(0);
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "a project whose deletion started meanwhile is explained when connecting is refused, and nothing is connected",
        { tag: "@step-2" },
        async ({ page, request }) => {
            const { organization, project } = await openProjectOfAReadyOrganization(page, request);
            await answerConnection(page, organization, project, () => ({
                status: 409,
                body: { code: "PROJECT_DELETING" },
            }));
            await page.reload();
            await codeHost(page).getByRole("button", { name: "Connect to GitHub" }).click();
            await submitCredentials(page);

            await expect(modal(page).getByRole("alert")).toContainText("being deleted or its deletion failed");
            await expect(codeHost(page).getByRole("status")).toHaveCount(0);
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "an organization that is still being prepared shows that it is being prepared and offers no way to submit credentials",
        { tag: "@step-1" },
        async ({ page, request }) => {
            // A project exists before its organization is prepared again, since a preparing organization takes none.
            const organization = await createReadyOrganization(request);
            const name = freshName("Wait");
            await createProject(request, organization.slug, name);
            await moveOrganizationTo(organization.slug, "preparing");
            await page.goto(`/${organization.slug}/${name.toLowerCase()}`);
            await expect(codeHost(page).getByText("Your organization is still being prepared")).toBeVisible();
            await expect(page.getByRole("button", { name: "Connect to GitHub" })).toHaveCount(0);
            await expect(page.getByRole("textbox", { name: "Private key" })).toHaveCount(0);
            await new FramePage(page).expectAccessible();
        },
    );
});
