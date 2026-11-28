import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { createProject, createReadyOrganization, freshName } from "../support/data";
import { FramePage } from "../support/frame";

type Answer = { status: number; json: unknown };

/** 45 repositories as the api lists them, A to Z: `acme/repo-00` to `acme/repo-44`. */
const names = Array.from({ length: 45 }, (_unused, index) => `acme/repo-${String(index).padStart(2, "0")}`);

const section = (page: Page) => page.getByRole("region", { name: "Repositories", exact: true });
const available = (page: Page) => page.getByRole("list", { name: "Available repositories" }).getByRole("listitem");
const chosenRows = (page: Page) => page.getByRole("list", { name: "Chosen repositories" }).getByRole("listitem");
const tick = (page: Page, name: string) => page.getByRole("checkbox", { name: new RegExp(`^${name} `) });
const ticked = (page: Page) => page.getByRole("checkbox", { checked: true });
const count = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });
const search = (page: Page) => page.getByLabel("Search by name");
const pager = (page: Page) => page.getByRole("navigation", { name: "Pages of repositories" });
const next = (page: Page) => pager(page).getByRole("button", { name: "Next" });
const previous = (page: Page) => pager(page).getByRole("button", { name: "Previous" });
const save = (page: Page) => page.getByRole("button", { name: "Save", exact: true });
const choose = (page: Page) => page.getByRole("button", { name: /^(Choose|Change) repositories$/ });

/** What the api answers for a list of repositories. */
const listed = (repositories: readonly string[]): Answer => ({
    status: 200,
    json: { repositories: repositories.map((name) => ({ name, defaultBranch: "main" })) },
});

/** What the api answers when the read fails with a code. */
const failed = (status: number, code: string): Answer => ({ status, json: { code } });

/**
 * A project of its own in an organization of its own, opened in its tab, whose connection, reachable repositories,
 * chosen repositories and files are answered as the contract states them, since no code host answers in this run (the
 * server's own handling of each answer is proved in the http-server's tests). The chosen set behaves as the api's: a save
 * replaces it whole and a read answers it A to Z.
 * @param page the page to drive
 * @param request the api client of the test
 * @param options whether the project reads as connected, what each read of the reachable repositories answers in turn
 * (the last answers every read after it), and the repositories the project already chose
 * @returns how many times the repositories were asked for, and each set a save sent, in order
 */
const openProject = async (
    page: Page,
    request: APIRequestContext,
    options: { connected?: boolean; answers: Answer[]; chosen?: string[] },
) => {
    const name = freshName("Repo");
    const { slug: organization } = await createReadyOrganization(request);
    await createProject(request, organization, name);
    const project = name.toLowerCase();
    const base = `/api/organizations/${organization}/projects/${project}`;
    let asked = 0;
    let chosen = [...(options.chosen ?? [])];
    const saves: string[][] = [];
    await page.route(
        (url) => url.pathname === `${base}/code-host`,
        (route) =>
            route.fulfill({
                json:
                    options.connected === false
                        ? { appId: null, installationId: null, connected: false }
                        : { appId: "412873", installationId: "50219338", connected: true },
            }),
    );
    await page.route(
        (url) => url.pathname === `${base}/repositories`,
        (route) => {
            asked += 1;
            return route.fulfill(options.answers[Math.min(asked, options.answers.length) - 1] ?? { status: 500 });
        },
    );
    await page.route(
        (url) => url.pathname === `${base}/chosen-repositories`,
        (route) => {
            if (route.request().method() === "PUT") {
                const sent = (route.request().postDataJSON() as { repositories: string[] }).repositories;
                saves.push(sent);
                chosen = [...new Set(sent)].sort((first, second) =>
                    first.localeCompare(second, "en", { sensitivity: "base" }),
                );
                return route.fulfill({ status: 204 });
            }
            return route.fulfill({ json: { repositories: chosen.map((repository) => ({ name: repository })) } });
        },
    );
    await page.route(
        (url) => url.pathname === `${base}/folder`,
        (route) => route.fulfill({ json: { entries: [{ name: "README.md", type: "file" }] } }),
    );
    await page.goto(`/${organization}/${project}`);
    await new FramePage(page).expectActive(name);
    return { asked: () => asked, saves: () => saves };
};

/**
 * Presses a key until the control holds focus, so a control out of the focus order fails the test instead of being
 * focused by the test.
 * @param page the page to drive
 * @param target the control to reach
 * @param key Tab to go forward, Shift+Tab to go back
 */
const reach = async (page: Page, target: Locator, key: "Tab" | "Shift+Tab") => {
    for (let pressed = 0; pressed < 30; pressed += 1) {
        const focused = await expect(target)
            .toBeFocused({ timeout: 1 })
            .then(
                () => true,
                () => false,
            );
        if (focused) {
            return;
        }
        await page.keyboard.press(key);
    }
    await expect(target).toBeFocused();
};

test.describe("See the repositories the installation reaches", () => {
    test(
        "a connected project whose installation reaches 45 repositories shows the first 20 A to Z with none chosen and moves through the rest 20 at a time",
        { tag: "@step-1" },
        async ({ page, request }) => {
            await openProject(page, request, { answers: [listed(names)] });
            await choose(page).click();
            await expect(available(page)).toHaveCount(20);
            await expect(available(page).first()).toContainText("acme/repo-00");
            await expect(available(page).last()).toContainText("acme/repo-19");
            await expect(ticked(page)).toHaveCount(0);
            await expect(count(page, "0 chosen")).toBeVisible();
            await expect(count(page, "1 to 20 of 45")).toBeVisible();
            await expect(previous(page)).toBeDisabled();
            await next(page).click();
            await expect(available(page)).toHaveCount(20);
            await expect(available(page).first()).toContainText("acme/repo-20");
            await expect(count(page, "21 to 40 of 45")).toBeVisible();
            await next(page).click();
            await expect(available(page)).toHaveCount(5);
            await expect(available(page).last()).toContainText("acme/repo-44");
            await expect(count(page, "41 to 45 of 45")).toBeVisible();
            await expect(next(page)).toBeDisabled();
            await previous(page).click();
            await expect(available(page).first()).toContainText("acme/repo-20");
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "typing in the search shows only the repositories whose name matches, 20 at a time, and clearing it brings the full list back",
        { tag: "@step-1" },
        async ({ page, request }) => {
            await openProject(page, request, { answers: [listed([...names, "acme/docs", "acme/ui-kit"])] });
            await choose(page).click();
            await search(page).fill("REPO-");
            await expect(count(page, "1 to 20 of 45")).toBeVisible();
            await expect(available(page)).toHaveCount(20);
            await expect(section(page).getByText("acme/docs")).toHaveCount(0);
            await next(page).click();
            await expect(count(page, "21 to 40 of 45")).toBeVisible();
            await search(page).fill("repo-4");
            await expect(available(page)).toHaveCount(5);
            await expect(count(page, "1 to 5 of 5")).toBeVisible();
            await expect(available(page).first()).toContainText("acme/repo-40");
            await search(page).fill("zzz");
            await expect(section(page).getByText("No repository matches")).toBeVisible();
            await expect(available(page)).toHaveCount(0);
            await search(page).fill("");
            await expect(count(page, "1 to 20 of 47")).toBeVisible();
            await expect(available(page)).toHaveCount(20);
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "a repository chosen or unchosen stays as made while the person changes page or search, and the count of chosen repositories stays shown",
        { tag: "@step-2" },
        async ({ page, request }) => {
            await openProject(page, request, { answers: [listed(names)] });
            await choose(page).click();
            await tick(page, "acme/repo-00").check();
            await tick(page, "acme/repo-01").check();
            await expect(count(page, "2 chosen")).toBeVisible();
            await next(page).click();
            await tick(page, "acme/repo-20").check();
            await expect(count(page, "3 chosen")).toBeVisible();
            await search(page).fill("repo-0");
            await expect(count(page, "3 chosen")).toBeVisible();
            await tick(page, "acme/repo-01").uncheck();
            await expect(count(page, "2 chosen")).toBeVisible();
            await search(page).fill("");
            await expect(tick(page, "acme/repo-00")).toBeChecked();
            await expect(tick(page, "acme/repo-01")).not.toBeChecked();
            await next(page).click();
            await expect(tick(page, "acme/repo-20")).toBeChecked();
            await expect(count(page, "2 chosen")).toBeVisible();
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "saving makes exactly the chosen repositories the project's repositories, A to Z, and a project with none chosen says so with the way to choose",
        { tag: "@step-3" },
        async ({ page, request }) => {
            const { saves } = await openProject(page, request, { answers: [listed(names)] });
            await expect(section(page).getByText("No repository is chosen")).toBeVisible();
            await choose(page).click();
            await tick(page, "acme/repo-03").check();
            await next(page).click();
            await tick(page, "acme/repo-21").check();
            await previous(page).click();
            await tick(page, "acme/repo-02").check();
            await save(page).click();
            await expect(chosenRows(page)).toHaveCount(3);
            await expect(chosenRows(page)).toHaveText([/acme\/repo-02/, /acme\/repo-03/, /acme\/repo-21/]);
            await expect(count(page, "3 chosen")).toBeVisible();
            await expect(section(page).getByText("acme/repo-04")).toHaveCount(0);
            expect(saves()).toHaveLength(1);
            expect([...(saves()[0] ?? [])].sort()).toEqual(["acme/repo-02", "acme/repo-03", "acme/repo-21"]);
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "the person opens the step again, adds one repository, removes one and saves, and the project's repositories are the new choice",
        { tag: "@step-4" },
        async ({ page, request }) => {
            const { saves } = await openProject(page, request, {
                answers: [listed(names)],
                chosen: ["acme/repo-05", "acme/repo-06"],
            });
            await expect(chosenRows(page)).toHaveText([/acme\/repo-05/, /acme\/repo-06/]);
            await choose(page).click();
            await expect(ticked(page)).toHaveCount(2);
            await expect(count(page, "2 chosen")).toBeVisible();
            await tick(page, "acme/repo-07").check();
            await tick(page, "acme/repo-05").uncheck();
            await save(page).click();
            await expect(chosenRows(page)).toHaveText([/acme\/repo-06/, /acme\/repo-07/]);
            await expect(count(page, "2 chosen")).toBeVisible();
            expect(saves()).toHaveLength(1);
            expect([...(saves()[0] ?? [])].sort()).toEqual(["acme/repo-06", "acme/repo-07"]);
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "the files of a repository the project has not chosen cannot be opened, and once it is chosen they can",
        { tag: "@step-3" },
        async ({ page, request }) => {
            await openProject(page, request, {
                answers: [listed(["acme/api", "acme/docs", "acme/web"])],
                chosen: ["acme/api"],
            });
            await expect(page.getByRole("button", { name: "Open the files of acme/api" })).toBeVisible();
            await expect(section(page).getByText("acme/web")).toHaveCount(0);
            await expect(page.getByRole("button", { name: /^Open the files of acme\/(web|docs)$/ })).toHaveCount(0);
            await choose(page).click();
            await expect(page.getByRole("button", { name: /^Open the files of/ })).toHaveCount(0);
            await tick(page, "acme/web").check();
            await save(page).click();
            await expect(page.getByRole("button", { name: "Open the files of acme/web" })).toBeVisible();
            await expect(page.getByRole("button", { name: "Open the files of acme/docs" })).toHaveCount(0);
            await page.getByRole("button", { name: "Open the files of acme/web" }).click();
            await expect(page.getByRole("dialog").getByRole("heading", { name: "Files of acme/web" })).toBeVisible();
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "with only a keyboard and a screen reader the person searches, moves between pages, chooses, unchooses and saves, and the count is announced as a status",
        { tag: ["@step-1", "@step-2", "@step-3"] },
        async ({ page, request }) => {
            const { saves } = await openProject(page, request, { answers: [listed(names)] });
            await choose(page).focus();
            await page.keyboard.press("Enter");
            await expect(search(page)).toBeFocused();
            await page.keyboard.type("repo-4");
            await expect(count(page, "1 to 5 of 5")).toBeVisible();
            await page.keyboard.press("Tab");
            await expect(tick(page, "acme/repo-40")).toBeFocused();
            await page.keyboard.press("Space");
            await expect(tick(page, "acme/repo-40")).toBeChecked();
            await expect(count(page, "1 chosen")).toBeVisible();
            await page.keyboard.press("Space");
            await expect(tick(page, "acme/repo-40")).not.toBeChecked();
            await expect(count(page, "0 chosen")).toBeVisible();
            await page.keyboard.press("Space");
            await expect(count(page, "1 chosen")).toBeVisible();
            await page.keyboard.press("Shift+Tab");
            await expect(search(page)).toBeFocused();
            await page.keyboard.press("ControlOrMeta+a");
            await page.keyboard.press("Backspace");
            await expect(count(page, "1 to 20 of 45")).toBeVisible();
            await page.keyboard.press("Tab");
            await expect(tick(page, "acme/repo-00")).toBeFocused();
            await reach(page, next(page), "Tab");
            await page.keyboard.press("Enter");
            await expect(count(page, "21 to 40 of 45")).toBeVisible();
            await expect(next(page)).toBeFocused();
            await page.keyboard.press("Shift+Tab");
            await expect(previous(page)).toBeFocused();
            await page.keyboard.press("Enter");
            await expect(count(page, "1 to 20 of 45")).toBeVisible();
            await expect(previous(page)).toBeFocused();
            await page.keyboard.press("Tab");
            await expect(next(page)).toBeFocused();
            await page.keyboard.press("Enter");
            await expect(count(page, "21 to 40 of 45")).toBeVisible();
            await reach(page, tick(page, "acme/repo-25"), "Shift+Tab");
            await page.keyboard.press("Space");
            await expect(tick(page, "acme/repo-25")).toBeChecked();
            await expect(count(page, "2 chosen")).toBeVisible();
            await reach(page, next(page), "Tab");
            await page.keyboard.press("Tab");
            await expect(save(page)).toBeFocused();
            await page.keyboard.press("Enter");
            await expect(chosenRows(page)).toHaveText([/acme\/repo-25/, /acme\/repo-40/]);
            await expect(count(page, "2 chosen")).toBeVisible();
            await expect(page.getByRole("button", { name: "Change repositories" })).toBeFocused();
            expect([...(saves()[0] ?? [])].sort()).toEqual(["acme/repo-25", "acme/repo-40"]);
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "refreshing the list after the installation changed shows the new set of available repositories and a repository that left the installation is gone from the choice",
        { tag: "@step-5" },
        async ({ page, request }) => {
            await openProject(page, request, {
                answers: [listed(["acme/api", "acme/web"]), listed(["acme/api", "acme/docs"])],
            });
            await choose(page).click();
            await expect(available(page)).toHaveCount(2);
            await expect(section(page).getByText("acme/web")).toBeVisible();
            await section(page).getByRole("button", { name: "Refresh" }).click();
            await expect(section(page).getByText("acme/docs")).toBeVisible();
            await expect(section(page).getByText("acme/web")).toHaveCount(0);
            await expect(available(page)).toHaveCount(2);
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "a code host that is busy is explained in plain words with a retry, never as an empty list, and trying again shows the repositories",
        { tag: "@step-1" },
        async ({ page, request }) => {
            await openProject(page, request, {
                answers: [failed(503, "CODE_HOST_BUSY"), listed(["acme/api"])],
            });
            await expect(section(page).getByRole("alert")).toContainText("GitHub did not answer");
            await expect(section(page).getByText("No repository is reached")).toHaveCount(0);
            await section(page).getByRole("button", { name: "Try again" }).click();
            await expect(section(page).getByText("No repository is chosen")).toBeVisible();
            await choose(page).click();
            await expect(section(page).getByText("acme/api")).toBeVisible();
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "a project with no connection shows no repositories to choose and nothing is read from the code host",
        { tag: "@step-1" },
        async ({ page, request }) => {
            const { asked } = await openProject(page, request, { connected: false, answers: [listed(names)] });
            await expect(
                page.getByRole("region", { name: "Code host" }).getByText("No code host connected"),
            ).toBeVisible();
            await expect(section(page)).toHaveCount(0);
            await expect(page.getByRole("button", { name: /^(Choose|Change) repositories$/ })).toHaveCount(0);
            expect(asked()).toBe(0);
            await new FramePage(page).expectAccessible();
        },
    );
});
