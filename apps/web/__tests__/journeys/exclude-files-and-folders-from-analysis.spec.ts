import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { chooseRepositories } from "../support/chosen-repository";
import { createProject, createReadyOrganization, freshName } from "../support/data";
import { FramePage } from "../support/frame";

type Entry = { name: string; type: "file" | "folder" };
type Answer = { status: number; json: unknown; delayMs?: number };

/** What the api answers for one level. */
const level = (entries: Entry[], delayMs = 0): Answer => ({ status: 200, json: { entries }, delayMs });

/** What the api answers when the read of a level fails with a code. */
const failed = (status: number, code: string): Answer => ({ status, json: { code } });

const folder = (name: string): Entry => ({ name, type: "folder" });
const file = (name: string): Entry => ({ name, type: "file" });

const dialog = (page: Page) => page.getByRole("dialog");
const tree = (page: Page) => dialog(page).getByRole("tree");
const entry = (page: Page, name: string, kind: "file" | "folder") =>
    tree(page).getByRole("treeitem", { name: new RegExp(`^${name.replaceAll(".", "\\.")}\\s*,\\s*${kind}$`) });
const lines = (page: Page) => tree(page).getByRole("treeitem");
const openButton = (page: Page, repository: string) =>
    page.getByRole("button", { name: new RegExp(`^Open the files of ${repository.replace("/", "\\/")}$`) });
const loadingFolder = (page: Page) => tree(page).getByRole("treeitem", { name: "Loading the folder" });
/** The rows of the chosen repositories, which the open panel makes inert and so hides from the roles. */
const repositoryRows = (page: Page) =>
    page
        .getByRole("list", { name: "Chosen repositories", includeHidden: true })
        .getByRole("listitem", { includeHidden: true });

/**
 * A project of its own in an organization of its own, opened in its tab, whose connection, repositories and levels are
 * answered as the contract states them, since no code host answers in this run (the server's own handling of each
 * answer is proved in the http-server's tests).
 * @param page the page to drive
 * @param request the api client of the test
 * @param repositories the full names of the repositories the installation reaches
 * @param answer what a read of a level answers: the repository, the folder ("" for the first level) and how many times
 * that level was asked for, this one included
 * @returns the levels asked for so far, as `repository:folder`, in order, the project's names and address, and a way to
 * change the repositories reached; the project's exclusions are the server's own, saved and read for real
 */
const openProject = async (
    page: Page,
    request: APIRequestContext,
    repositories: string[],
    answer: (repository: string, folder: string, nth: number) => Answer,
) => {
    const name = freshName("Files");
    const { slug: organization } = await createReadyOrganization(request);
    await createProject(request, organization, name);
    const project = name.toLowerCase();
    await chooseRepositories(organization, project, repositories);
    const base = `/api/organizations/${organization}/projects/${project}`;
    const asked: string[] = [];
    let reached = repositories;
    await page.route(
        (url) => url.pathname === `${base}/code-host`,
        (route) => route.fulfill({ json: { appId: "412873", installationId: "50219338", connected: true } }),
    );
    await page.route(
        (url) => url.pathname === `${base}/repositories`,
        (route) =>
            route.fulfill({
                json: { repositories: reached.map((fullName) => ({ name: fullName, defaultBranch: "main" })) },
            }),
    );
    await page.route(
        (url) => url.pathname === `${base}/folder`,
        async (route) => {
            const query = new URL(route.request().url()).searchParams;
            const repository = query.get("repository") ?? "";
            const path = query.get("folder") ?? "";
            asked.push(`${repository}:${path}`);
            const nth = asked.filter((read) => read === `${repository}:${path}`).length;
            const { delayMs = 0, ...reply } = answer(repository, path, nth);
            if (delayMs > 0) {
                await new Promise((resolve) => setTimeout(resolve, delayMs));
            }
            await route.fulfill(reply);
        },
    );
    await page.goto(`/${organization}/${project}`);
    await new FramePage(page).expectActive(name);
    await expect(repositoryRows(page)).toHaveCount(repositories.length);
    return {
        asked: () => asked,
        organization,
        project,
        name,
        base,
        /** Sets which repositories the installation reaches from the next read of the list on. */
        reach: (next: string[]) => {
            reached = next;
        },
    };
};

/** The levels of a small repository: `docs` and `src` folders and two files at the root, and what is inside the folders. */
const small = (path: string, firstLevelDelay = 0): Answer => {
    switch (path) {
        case "":
            return level([folder("docs"), folder("src"), file("README.md"), file("package.json")], firstLevelDelay);
        case "src":
            return level([folder("lib"), file("index.ts"), file("main.ts")]);
        case "docs":
            return level([file("guide.md")]);
        default:
            return level([]);
    }
};

/** The levels of a repository with `src`, a folder `lib` inside it, and a file in each. */
const nested = (path: string): Answer => {
    switch (path) {
        case "":
            return level([folder("src"), file("README.md")]);
        case "src":
            return level([folder("lib"), file("index.ts")]);
        case "src/lib":
            return level([file("money.ts")]);
        default:
            return level([]);
    }
};

const escaped = (name: string) => name.replaceAll(".", "\\.");
/** A line of the tree by its name, whatever its kind and whether it is excluded. */
const lineOf = (page: Page, name: string) =>
    tree(page).getByRole("treeitem", { name: new RegExp(`^${escaped(name)}\\s*,`) });
/** The mark in front of a line, which excludes or includes it. */
const markOn = (page: Page, name: string) => tree(page).getByRole("button", { name: `Exclude ${name}` });
const excludedMarks = (page: Page) => tree(page).getByRole("button", { pressed: true });
const covered = (page: Page, folder: string) => tree(page).getByText(`Covered by ${folder}`);
const saveFailed = (page: Page) => dialog(page).getByRole("alert").filter({ hasText: "The change was not saved" });

/** The paths the api holds as excluded in a repository of a project, read as a client would. */
const savedIn = async (request: APIRequestContext, base: string, repository: string) => {
    const response = await request.get(`${base}/exclusions?repository=${encodeURIComponent(repository)}`);
    return ((await response.json()) as { paths: string[] }).paths.sort();
};

/** The levels of a repository with a folder of 10,000 files, and `src` with a folder and two files inside. */
const withWide = (path: string): Answer => {
    switch (path) {
        case "":
            return level([folder("docs"), folder("src"), folder("wide"), file("README.md")]);
        case "src":
            return level([folder("lib"), file("index.ts"), file("main.ts")]);
        case "wide":
            return level(
                Array.from({ length: 10000 }, (_unused, index) => file(`file-${String(index).padStart(5, "0")}.ts`)),
            );
        default:
            return level([]);
    }
};

test.describe("Exclude files and folders from analysis", () => {
    test(
        "choosing a repository opens a panel on the right, as tall as the window, headed with the repository and the default branch, and the list of repositories stays as it was",
        { tag: "@step-1" },
        async ({ page, request }) => {
            await openProject(page, request, ["acme/api", "acme/web"], (_repository, path) => small(path));
            await expect(dialog(page)).toHaveCount(0);
            await openButton(page, "acme/api").click();
            await expect(dialog(page).getByRole("heading", { name: "Files of acme/api" })).toBeVisible();
            await expect(dialog(page).getByText("What git tracks on the default branch:")).toBeVisible();
            const viewport = page.viewportSize();
            await expect
                .poll(async () => {
                    const box = await dialog(page).boundingBox();
                    return box === null || viewport === null
                        ? false
                        : Math.abs(box.x + box.width - viewport.width) <= 1 &&
                              Math.abs(box.height - viewport.height) <= 1;
                })
                .toBe(true);
            await expect(repositoryRows(page)).toHaveCount(2);
            await expect(repositoryRows(page)).toHaveText([/acme\/api/, /acme\/web/]);
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "opening a folder shows its own loading state at once and then its files and folders directly inside it, folders before files, while the rest of the tree stays usable",
        { tag: "@step-1" },
        async ({ page, request }) => {
            await openProject(page, request, ["acme/api"], (_repository, path, nth) => {
                if (path === "src" && nth === 1) {
                    return level([folder("lib"), file("index.ts"), file("main.ts")], 900);
                }
                return small(path);
            });
            await openButton(page, "acme/api").click();
            await entry(page, "src", "folder").click();
            await expect(loadingFolder(page).first()).toBeVisible();
            await expect(entry(page, "src", "folder")).toHaveAttribute("aria-expanded", "true");
            await entry(page, "docs", "folder").click();
            await expect(entry(page, "guide.md", "file")).toBeVisible();
            await expect(entry(page, "docs", "folder")).toHaveAttribute("aria-expanded", "true");
            await expect(entry(page, "index.ts", "file")).toBeVisible();
            await expect(loadingFolder(page)).toHaveCount(0);
            await expect(lines(page)).toHaveText([
                "docs, folder",
                "guide.md, file",
                "src, folder",
                "lib, folder",
                "index.ts, file",
                "main.ts, file",
                "README.md, file",
                "package.json, file",
            ]);
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "a folder with 10,000 files directly inside it draws only the rows in view while it is scrolled through, and every file can be reached by keyboard",
        { tag: "@step-1" },
        async ({ page, request }) => {
            const wide = Array.from({ length: 10000 }, (_unused, index) =>
                file(`file-${String(index).padStart(5, "0")}.ts`),
            );
            await openProject(page, request, ["acme/api"], (_repository, path) =>
                path === "" ? level([folder("wide"), file("README.md")]) : level(wide),
            );
            await openButton(page, "acme/api").click();
            await entry(page, "wide", "folder").click();
            await expect(entry(page, "file-00000.ts", "file")).toBeVisible();
            await tree(page).focus();
            for (let press = 0; press < 20; press += 1) {
                await page.keyboard.press("ArrowDown");
            }
            await page.keyboard.press("End");
            await expect(entry(page, "file-09999.ts", "file")).toBeVisible();
            await page.keyboard.press("Home");
            await tree(page).hover();
            for (let wheel = 0; wheel < 10; wheel += 1) {
                await page.mouse.wheel(0, 4000);
            }
            await lines(page).nth(3).click();
            expect(await lines(page).count()).toBeLessThan(100);
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "a repository that tracks nothing shows the no-data state with its icon and a short explanation",
        { tag: "@step-1" },
        async ({ page, request }) => {
            await openProject(page, request, ["acme/empty"], () => level([]));
            await openButton(page, "acme/empty").click();
            await expect(dialog(page).getByText("Nothing is tracked")).toBeVisible();
            await expect(dialog(page).getByText(/tracks no file on its default branch/)).toBeVisible();
            const icon: boolean = await page.evaluate(
                `document.querySelector('[role="dialog"] [data-slot="empty-icon"] svg') !== null`,
            );
            expect(icon).toBe(true);
            await expect(lines(page)).toHaveCount(0);
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "a level that cannot be read, that the host cut short or that the installation no longer reaches shows an error for that level with a retry, never an empty folder, while every other level keeps working",
        { tag: "@step-1" },
        async ({ page, request }) => {
            const { asked } = await openProject(page, request, ["acme/api", "acme/gone"], (repository, path, nth) => {
                if (repository === "acme/gone") {
                    return failed(422, "CODE_HOST_GONE");
                }
                if (path === "src") {
                    return nth === 1 ? failed(503, "CODE_HOST_BUSY") : level([file("index.ts")]);
                }
                if (path === "docs") {
                    return failed(503, "FOLDER_CUT_SHORT");
                }
                return small(path);
            });
            await openButton(page, "acme/api").click();
            await entry(page, "src", "folder").click();
            await expect(tree(page).getByRole("alert")).toContainText("GitHub did not answer");
            await entry(page, "docs", "folder").click();
            await expect(
                tree(page).getByRole("alert").filter({ hasText: "GitHub cut this folder short" }),
            ).toBeVisible();
            await expect(tree(page).getByText("Nothing is tracked")).toHaveCount(0);
            await expect(entry(page, "README.md", "file")).toBeVisible();
            await tree(page)
                .getByRole("alert")
                .filter({ hasText: "GitHub did not answer" })
                .getByRole("button", { name: "Try again" })
                .click();
            await expect(entry(page, "index.ts", "file")).toBeVisible();
            expect(asked().filter((read) => read === "acme/api:src")).toHaveLength(2);
            await page.keyboard.press("Escape");
            await expect(dialog(page)).toHaveCount(0);
            await openButton(page, "acme/gone").click();
            await expect(dialog(page).getByRole("alert")).toContainText("The repository can no longer be reached");
            await expect(dialog(page).getByRole("alert")).toContainText("no longer includes this repository");
            await expect(dialog(page).getByText("Nothing is tracked")).toHaveCount(0);
            await dialog(page).getByRole("button", { name: "Try again" }).click();
            await expect.poll(() => asked().filter((read) => read === "acme/gone:").length).toBe(2);
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "the panel opens from the list, moves through its entries and opens and closes folders by keyboard alone, keeps the keyboard inside, returns focus to the repository, and a screen reader hears each entry's name, kind and whether a folder is open",
        { tag: ["@step-1", "@step-2"] },
        async ({ page, request }) => {
            await openProject(page, request, ["acme/api", "acme/web"], (_repository, path) => small(path));
            const opener = openButton(page, "acme/web");
            await opener.focus();
            await page.keyboard.press("Enter");
            await expect(dialog(page).getByRole("heading", { name: "Files of acme/web" })).toBeVisible();
            await expect(tree(page)).toHaveAccessibleName("Files of acme/web");
            await expect(entry(page, "docs", "folder")).toHaveAttribute("aria-expanded", "false");
            await expect(entry(page, "README.md", "file")).not.toHaveAttribute("aria-expanded", /.*/);
            await focusTree(page);
            await expect(entry(page, "docs", "folder")).toHaveAttribute("aria-selected", "true");
            await page.keyboard.press("ArrowDown");
            await expect(entry(page, "src", "folder")).toHaveAttribute("aria-selected", "true");
            await page.keyboard.press("ArrowRight");
            await expect(entry(page, "src", "folder")).toHaveAttribute("aria-expanded", "true");
            await expect(entry(page, "index.ts", "file")).toBeVisible();
            await page.keyboard.press("ArrowDown");
            await expect(entry(page, "lib", "folder")).toHaveAttribute("aria-selected", "true");
            await page.keyboard.press("ArrowLeft");
            await expect(entry(page, "src", "folder")).toHaveAttribute("aria-selected", "true");
            await page.keyboard.press("ArrowLeft");
            await expect(entry(page, "src", "folder")).toHaveAttribute("aria-expanded", "false");
            for (let press = 0; press < 8; press += 1) {
                await page.keyboard.press("Tab");
                await expect.poll(() => focusIsInsidePanel(page)).toBe(true);
            }
            for (let press = 0; press < 8; press += 1) {
                await page.keyboard.press("Shift+Tab");
                await expect.poll(() => focusIsInsidePanel(page)).toBe(true);
            }
            await page.keyboard.press("Escape");
            await expect(dialog(page)).toHaveCount(0);
            await expect(opener).toBeFocused();
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "a file or folder is excluded with one click on the mark in front of it and included with one click, each shown at once with no reason asked and no confirmation, before the save is answered",
        { tag: "@step-2" },
        async ({ page, request }) => {
            const { base } = await openProject(page, request, ["acme/api"], (_repository, path) => small(path));
            await page.route(
                (url) => url.pathname === `${base}/exclusions`,
                async (route) => {
                    if (route.request().method() === "PUT") {
                        await new Promise((resolve) => setTimeout(resolve, 1500));
                    }
                    await route.fallback();
                },
            );
            await openButton(page, "acme/api").click();
            await expect(markOn(page, "README.md")).toHaveAttribute("aria-pressed", "false");
            await markOn(page, "README.md").click();
            await expect(markOn(page, "README.md")).toHaveAttribute("aria-pressed", "true", { timeout: 500 });
            await expect(lineOf(page, "README.md")).toHaveAccessibleName(/README\.md\s*,\s*file\s*,\s*excluded/);
            await markOn(page, "docs").click();
            await expect(markOn(page, "docs")).toHaveAttribute("aria-pressed", "true", { timeout: 500 });
            await expect(dialog(page)).toHaveCount(1);
            await expect(page.getByRole("alertdialog")).toHaveCount(0);
            await expect(dialog(page).getByRole("textbox")).toHaveCount(0);
            await markOn(page, "README.md").click();
            await expect(markOn(page, "README.md")).toHaveAttribute("aria-pressed", "false", { timeout: 500 });
            await expect(entry(page, "README.md", "file")).toBeVisible();
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "a folder excluded shows the red mark on everything inside it at once, opened before or not, even with 10,000 files in it, and including the folder clears the marks inside",
        { tag: "@step-2" },
        async ({ page, request }) => {
            await openProject(page, request, ["acme/api"], (_repository, path) => withWide(path));
            await openButton(page, "acme/api").click();
            await entry(page, "src", "folder").click();
            await expect(entry(page, "index.ts", "file")).toBeVisible();
            await markOn(page, "src").click();
            await expect(covered(page, "src")).toHaveCount(3);
            await expect(lineOf(page, "index.ts")).toHaveAccessibleName(
                /index\.ts\s*,\s*file\s*,\s*excluded, covered by the folder src/,
            );

            await markOn(page, "wide").click();
            await lineOf(page, "wide").click();
            await expect(lineOf(page, "file-00000.ts")).toBeVisible();
            const wideFiles = tree(page).getByRole("treeitem", { name: /^file-/ });
            const drawn = await wideFiles.count();
            expect(drawn).toBeGreaterThan(5);
            expect(await lines(page).count()).toBeLessThan(100);
            await expect(covered(page, "wide")).toHaveCount(drawn);
            await expect(markOn(page, "file-00000.ts")).toHaveCount(0);
            await tree(page).focus();
            await page.keyboard.press("End");
            await expect(lineOf(page, "file-09999.ts")).toHaveAccessibleName(
                /file-09999\.ts\s*,\s*file\s*,\s*excluded, covered by the folder wide/,
            );
            await expect(covered(page, "wide").last()).toBeVisible();

            await page.keyboard.press("Home");
            await markOn(page, "wide").click();
            await expect(covered(page, "wide")).toHaveCount(0);
            await markOn(page, "src").click();
            await expect(covered(page, "src")).toHaveCount(0);
            await expect(excludedMarks(page)).toHaveCount(0);
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "what was excluded still shows as excluded after the panel is closed and opened again and after the project's tab is left and opened again",
        { tag: "@step-5" },
        async ({ page, request }) => {
            const { organization, project, base } = await openProject(
                page,
                request,
                ["acme/api"],
                (_repository, path) => small(path),
            );
            await openButton(page, "acme/api").click();
            await markOn(page, "docs").click();
            await markOn(page, "README.md").click();
            await expect.poll(() => savedIn(request, base, "acme/api")).toEqual(["README.md", "docs"]);

            await page.keyboard.press("Escape");
            await expect(dialog(page)).toHaveCount(0);
            await openButton(page, "acme/api").click();
            await expect(markOn(page, "docs")).toHaveAttribute("aria-pressed", "true");
            await expect(markOn(page, "README.md")).toHaveAttribute("aria-pressed", "true");
            await expect(markOn(page, "src")).toHaveAttribute("aria-pressed", "false");

            await page.goto(`/${organization}`);
            await page.goto(`/${organization}/${project}`);
            await expect(repositoryRows(page)).toHaveCount(1);
            await openButton(page, "acme/api").click();
            await expect(markOn(page, "docs")).toHaveAttribute("aria-pressed", "true");
            await expect(markOn(page, "README.md")).toHaveAttribute("aria-pressed", "true");
            await expect(markOn(page, "src")).toHaveAttribute("aria-pressed", "false");
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "a change that cannot be saved returns its mark to what was saved, shows an error with a retry above the tree, and the retry makes the change again",
        { tag: "@step-5" },
        async ({ page, request }) => {
            const { base } = await openProject(page, request, ["acme/api"], (_repository, path) => small(path));
            let puts = 0;
            await page.route(
                (url) => url.pathname === `${base}/exclusions`,
                async (route) => {
                    if (route.request().method() !== "PUT") {
                        await route.fallback();
                        return;
                    }
                    puts += 1;
                    if (puts === 1) {
                        await route.fulfill({ status: 503, json: { code: "STORAGE_UNAVAILABLE" } });
                    } else {
                        await route.fallback();
                    }
                },
            );
            await openButton(page, "acme/api").click();
            await markOn(page, "README.md").click();
            await expect(saveFailed(page)).toContainText("README.md");
            await expect(markOn(page, "README.md")).toHaveAttribute("aria-pressed", "false");
            await expect(entry(page, "README.md", "file")).toBeVisible();
            expect(await savedIn(request, base, "acme/api")).toEqual([]);

            await saveFailed(page).getByRole("button", { name: "Try again" }).click();
            await expect(markOn(page, "README.md")).toHaveAttribute("aria-pressed", "true");
            await expect(saveFailed(page)).toHaveCount(0);
            await expect.poll(() => savedIn(request, base, "acme/api")).toEqual(["README.md"]);
            expect(puts).toBe(2);
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "a repository the installation does not reach shows none of its exclusions and none is asked for, and when it is reached again the same exclusions show",
        { tag: "@step-5" },
        async ({ page, request }) => {
            const { organization, project, base, reach } = await openProject(
                page,
                request,
                ["acme/api", "acme/web"],
                (_repository, path) => small(path),
            );
            const readFor: string[] = [];
            await page.route(
                (url) => url.pathname === `${base}/exclusions`,
                async (route) => {
                    if (route.request().method() === "GET") {
                        readFor.push(new URL(route.request().url()).searchParams.get("repository") ?? "");
                    }
                    await route.fallback();
                },
            );
            await openButton(page, "acme/api").click();
            await markOn(page, "docs").click();
            await expect.poll(() => savedIn(request, base, "acme/api")).toEqual(["docs"]);
            await page.keyboard.press("Escape");

            reach(["acme/web"]);
            readFor.length = 0;
            await page.goto(`/${organization}`);
            await page.goto(`/${organization}/${project}`);
            await expect(repositoryRows(page)).toHaveCount(2);
            await expect(openButton(page, "acme/api")).toHaveCount(0);
            await openButton(page, "acme/web").click();
            await expect(markOn(page, "src")).toHaveAttribute("aria-pressed", "false");
            await expect(excludedMarks(page)).toHaveCount(0);
            expect(readFor).not.toContain("acme/api");
            await page.keyboard.press("Escape");

            reach(["acme/api", "acme/web"]);
            await page.goto(`/${organization}`);
            await page.goto(`/${organization}/${project}`);
            await expect(repositoryRows(page)).toHaveCount(2);
            await openButton(page, "acme/api").click();
            await expect(markOn(page, "docs")).toHaveAttribute("aria-pressed", "true");
            await expect(markOn(page, "src")).toHaveAttribute("aria-pressed", "false");
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "a folder with something excluded inside it shows as partly excluded, opened or not, a click or X on it includes everything inside, and a further click excludes the folder",
        { tag: "@step-3" },
        async ({ page, request }) => {
            const { base } = await openProject(page, request, ["acme/api"], (_repository, path) => nested(path));
            await openButton(page, "acme/api").click();
            await entry(page, "src", "folder").click();
            await markOn(page, "index.ts").click();
            await expect(markOn(page, "src")).toHaveAttribute("aria-pressed", "mixed");
            await expect(lineOf(page, "src")).toHaveAccessibleName(/src\s*,\s*folder\s*,\s*partly excluded/);
            await expect(markOn(page, "lib")).toHaveAttribute("aria-pressed", "false");
            await expect.poll(() => savedIn(request, base, "acme/api")).toEqual(["src/index.ts"]);
            await expect(excludedMarks(page)).toHaveCount(1);
            await new FramePage(page).expectAccessible();

            await lineOf(page, "src").click();
            await expect(markOn(page, "src")).toHaveAttribute("aria-pressed", "mixed");

            await tree(page).focus();
            await page.keyboard.press("Home");
            await page.keyboard.press("x");
            await expect(markOn(page, "src")).toHaveAttribute("aria-pressed", "false");
            await expect.poll(() => savedIn(request, base, "acme/api")).toEqual([]);

            await entry(page, "src", "folder").click();
            await markOn(page, "index.ts").click();
            await expect(markOn(page, "src")).toHaveAttribute("aria-pressed", "mixed");
            await markOn(page, "src").click();
            await expect(markOn(page, "src")).toHaveAttribute("aria-pressed", "false");
            await expect.poll(() => savedIn(request, base, "acme/api")).toEqual([]);
            await markOn(page, "src").click();
            await expect(markOn(page, "src")).toHaveAttribute("aria-pressed", "true");
            await expect(covered(page, "src")).toHaveCount(2);
            await expect.poll(() => savedIn(request, base, "acme/api")).toEqual(["src"]);
        },
    );

    test(
        "excluding the last included thing of an opened folder excludes the folder and each folder above it with nothing left included, and never for a folder not opened",
        { tag: "@step-4" },
        async ({ page, request }) => {
            const { base } = await openProject(page, request, ["acme/api"], (_repository, path) => nested(path));
            await openButton(page, "acme/api").click();
            await entry(page, "src", "folder").click();
            await entry(page, "lib", "folder").click();
            await markOn(page, "money.ts").click();
            await expect(markOn(page, "lib")).toHaveAttribute("aria-pressed", "true");
            await expect(covered(page, "lib")).toHaveCount(1);
            await expect(markOn(page, "src")).toHaveAttribute("aria-pressed", "mixed");
            await expect.poll(() => savedIn(request, base, "acme/api")).toEqual(["src/lib"]);

            await markOn(page, "index.ts").click();
            await expect(markOn(page, "src")).toHaveAttribute("aria-pressed", "true");
            await expect(covered(page, "src")).toHaveCount(3);
            await expect.poll(() => savedIn(request, base, "acme/api")).toEqual(["src"]);
            await expect(markOn(page, "README.md")).toHaveAttribute("aria-pressed", "false");
            await new FramePage(page).expectAccessible();
        },
    );

    test(
        "an exclusion of a file the repository no longer has still shows its folder as partly excluded",
        { tag: "@step-3" },
        async ({ page, request }) => {
            const { base } = await openProject(page, request, ["acme/api"], (_repository, path) => small(path));
            await request.put(`${base}/exclusions`, {
                data: { repository: "acme/api", path: "docs/removed.md", excluded: true },
            });
            await openButton(page, "acme/api").click();
            await expect(markOn(page, "docs")).toHaveAttribute("aria-pressed", "mixed");
            await expect(markOn(page, "src")).toHaveAttribute("aria-pressed", "false");
            await new FramePage(page).expectAccessible();
        },
    );
});

/** Presses Tab from the panel's first stop until the tree has the keyboard, which only the keyboard can ask for. */
const focusTree = async (page: Page) => {
    for (let stops = 0; stops < 6; stops += 1) {
        const onTree: boolean = await page.evaluate(`document.activeElement?.getAttribute("role") === "tree"`);
        if (onTree) {
            return;
        }
        await page.keyboard.press("Tab");
    }
    await expect(tree(page)).toBeFocused();
};

/** Whether the element with the keyboard is inside the panel; the focus guards that wrap the keyboard back are not. */
const focusIsInsidePanel = async (page: Page) => {
    const inside: boolean = await page.evaluate(`document.activeElement?.closest('[role="dialog"]') != null`);
    return inside;
};
