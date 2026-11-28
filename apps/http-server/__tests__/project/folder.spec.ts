import {
    CodeHostBusyBody,
    CodeHostGoneBody,
    CodeHostRefusedBody,
    FolderCutShortBody,
    FolderGoneBody,
    NamedFolder,
    ProjectNotFoundBody,
} from "@repo-sandbox/http-api/project/group";
import { expect, test, type APIRequestContext } from "@playwright/test";
import {
    createOrganization,
    createProject,
    createReadyOrganization,
    createSecondOrganization,
    freshName,
} from "../support/create";
import { decodeBody } from "../support/decode";
import { startServerWithBroker, type ServerWithBroker } from "../support/server-with-broker";

const credentials = { appId: "412873", installationId: "50219338", privateKey: "SECRETKEYBODY" };

test.describe("one folder of a repository of a project", () => {
    let started: ServerWithBroker;

    test.beforeAll(async () => {
        started = await startServerWithBroker();
    });

    test.afterAll(async () => {
        await started.stop();
    });

    const readsOfFolders = () => started.broker.calls().filter((call) => /^GET .*\/folder$/.test(call));

    /** A connected project of an organization of its own, and the addresses of the project and of a folder of it. */
    const connectedProject = async (request: APIRequestContext) => {
        const organization = await createReadyOrganization(request);
        const { slug } = await createProject(request, organization.slug, freshName("Files"));
        const project = `${started.url}/api/organizations/${organization.slug}/projects/${slug}`;
        started.broker.answerChecks("accepted");
        expect((await request.put(`${project}/code-host`, { data: credentials })).status()).toBe(204);
        const folder = (path?: string) =>
            `${project}/folder?repository=${encodeURIComponent("acme/shop")}${
                path === undefined ? "" : `&folder=${encodeURIComponent(path)}`
            }`;
        return { project, folder };
    };

    test("answers the files and folders directly inside the folder by their own names, folders before files, each alphabetical ignoring case", async ({
        request,
    }) => {
        const { folder } = await connectedProject(request);
        started.broker.answerFolder({
            entries: [
                { path: "src/readme.md", type: "file" },
                { path: "src/Zeta", type: "folder" },
                { path: "src/Apple.ts", type: "file" },
                { path: "src/alpha", type: "folder" },
                { path: "src/README.md", type: "file" },
            ],
        });
        const response = await request.get(folder("src"));
        expect(response.status()).toBe(200);
        expect((await decodeBody(NamedFolder, response)).entries).toEqual([
            { name: "alpha", type: "folder" },
            { name: "Zeta", type: "folder" },
            { name: "Apple.ts", type: "file" },
            { name: "README.md", type: "file" },
            { name: "readme.md", type: "file" },
        ]);
    });

    test("answers no entries, and not a failure, for a repository that tracks nothing on its default branch", async ({
        request,
    }) => {
        const { folder } = await connectedProject(request);
        started.broker.answerFolder({ entries: [] });
        const response = await request.get(folder());
        expect(response.status()).toBe(200);
        expect(await decodeBody(NamedFolder, response)).toEqual({ entries: [] });
    });

    test("answers a failure with its code, and never an empty or shorter folder, when the level cannot be read, the host cut it short or the repository is no longer reached", async ({
        request,
    }) => {
        const { folder } = await connectedProject(request);

        started.broker.answerFolder("busy");
        const busy = await request.get(folder("src"));
        expect(busy.status()).toBe(503);
        expect(await decodeBody(CodeHostBusyBody, busy)).toMatchObject({ code: "CODE_HOST_BUSY" });

        started.broker.answerFolder("refused");
        const refused = await request.get(folder("src"));
        expect(refused.status()).toBe(422);
        expect(await decodeBody(CodeHostRefusedBody, refused)).toMatchObject({ code: "CODE_HOST_REFUSED" });

        started.broker.answerFolder("truncated");
        const cut = await request.get(folder("src"));
        expect(cut.status()).toBe(503);
        expect(await decodeBody(FolderCutShortBody, cut)).toMatchObject({ code: "FOLDER_CUT_SHORT" });

        started.broker.answerFolder("missing");
        const missing = await request.get(folder("src"));
        expect(missing.status()).toBe(422);
        expect(await decodeBody(FolderGoneBody, missing)).toMatchObject({ code: "FOLDER_GONE" });

        started.broker.answerFolder("gone");
        const gone = await request.get(folder("src"));
        expect(gone.status()).toBe(422);
        expect(await decodeBody(CodeHostGoneBody, gone)).toMatchObject({ code: "CODE_HOST_GONE" });
    });

    test("leaves the project and its connection exactly as they were after the first level and a folder were read", async ({
        request,
    }) => {
        const { project, folder } = await connectedProject(request);
        const before = [
            await (await request.get(project)).text(),
            await (await request.get(`${project}/code-host`)).text(),
        ];
        started.broker.answerFolder({
            entries: [
                { path: "src", type: "folder" },
                { path: "README.md", type: "file" },
            ],
        });
        expect((await request.get(folder())).status()).toBe(200);
        started.broker.answerFolder({ entries: [{ path: "src/index.ts", type: "file" }] });
        expect((await request.get(folder("src"))).status()).toBe(200);
        const after = [
            await (await request.get(project)).text(),
            await (await request.get(`${project}/code-host`)).text(),
        ];
        expect(after).toEqual(before);
    });

    test("answers a folder of a project of another organization exactly as it answers an unknown project and reads nothing from the code host", async ({
        request,
    }) => {
        const second = await createSecondOrganization(request);
        const organization = await createOrganization(request);
        const readsBefore = readsOfFolders().length;
        const asked = (project: string) =>
            request.get(
                `${started.url}/api/organizations/${organization.slug}/projects/${project}/folder?repository=${encodeURIComponent("acme/shop")}&folder=src`,
            );
        const [theirs, none] = [await asked(second.project.slug), await asked(freshName("missing").toLowerCase())];
        expect(theirs.status()).toBe(404);
        expect(await decodeBody(ProjectNotFoundBody, theirs)).toMatchObject({ code: "PROJECT_NOT_FOUND" });
        expect(theirs.status()).toBe(none.status());
        expect(await theirs.text()).toBe(await none.text());
        expect(readsOfFolders()).toHaveLength(readsBefore);
    });
});
