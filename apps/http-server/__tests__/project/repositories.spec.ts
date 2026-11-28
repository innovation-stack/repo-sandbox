import {
    CodeHostBusyBody,
    CodeHostGoneBody,
    CodeHostNotConnectedBody,
    CodeHostRefusedBody,
    NamedRepositoryList,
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

test.describe("the repositories a project's installation reaches", () => {
    let started: ServerWithBroker;

    test.beforeAll(async () => {
        started = await startServerWithBroker();
    });

    test.afterAll(async () => {
        await started.stop();
    });

    const readsOfTheCodeHost = () => started.broker.calls().filter((call) => /^GET .*\/repositories$/.test(call));

    /** A project of an organization of its own, connected when asked, and the address of its repositories. */
    const projectOf = async (request: APIRequestContext, connected: boolean) => {
        const organization = await createReadyOrganization(request);
        const { slug } = await createProject(request, organization.slug, freshName("Repos"));
        const base = `${started.url}/api/organizations/${organization.slug}/projects/${slug}`;
        if (connected) {
            started.broker.answerChecks("accepted");
            expect((await request.put(`${base}/code-host`, { data: credentials })).status()).toBe(204);
        }
        return `${base}/repositories`;
    };

    test("lists exactly the repositories the code host reaches with their default branches, alphabetical by name ignoring case", async ({
        request,
    }) => {
        const address = await projectOf(request, true);
        started.broker.answerRepositories({
            repositories: [
                { name: "acme/zeta", defaultBranch: "main" },
                { name: "acme/Beta", defaultBranch: "develop" },
                { name: "acme/alpha", defaultBranch: "trunk" },
            ],
        });
        const response = await request.get(address);
        expect(response.status()).toBe(200);
        expect((await decodeBody(NamedRepositoryList, response)).repositories).toEqual([
            { name: "acme/alpha", defaultBranch: "trunk" },
            { name: "acme/Beta", defaultBranch: "develop" },
            { name: "acme/zeta", defaultBranch: "main" },
        ]);
    });

    test("reads the code host again on every request, so a changed installation shows its new set and a repository that left it is gone", async ({
        request,
    }) => {
        const address = await projectOf(request, true);
        started.broker.answerRepositories({
            repositories: [
                { name: "acme/api", defaultBranch: "main" },
                { name: "acme/web", defaultBranch: "main" },
            ],
        });
        const before = (await decodeBody(NamedRepositoryList, await request.get(address))).repositories;
        expect(before.map(({ name }) => name)).toEqual(["acme/api", "acme/web"]);
        started.broker.answerRepositories({
            repositories: [
                { name: "acme/api", defaultBranch: "main" },
                { name: "acme/docs", defaultBranch: "main" },
            ],
        });
        const after = (await decodeBody(NamedRepositoryList, await request.get(address))).repositories;
        expect(after.map(({ name }) => name)).toEqual(["acme/api", "acme/docs"]);
    });

    test("lists all 250 repositories of a large installation, none cut off", async ({ request }) => {
        const address = await projectOf(request, true);
        const reached = Array.from({ length: 250 }, (_, index) => ({
            name: `acme/repo-${String(index).padStart(3, "0")}`,
            defaultBranch: "main",
        }));
        started.broker.answerRepositories({ repositories: reached });
        const response = await request.get(address);
        expect(response.status()).toBe(200);
        expect((await decodeBody(NamedRepositoryList, response)).repositories).toEqual(reached);
    });

    test("answers an empty list, and not a failure, for an installation that reaches no repository", async ({
        request,
    }) => {
        const address = await projectOf(request, true);
        started.broker.answerRepositories({ repositories: [] });
        const response = await request.get(address);
        expect(response.status()).toBe(200);
        expect(await decodeBody(NamedRepositoryList, response)).toEqual({ repositories: [] });
    });

    test("answers 503 CODE_HOST_BUSY and never an empty list when the code host is busy or unreachable", async ({
        request,
    }) => {
        const address = await projectOf(request, true);
        started.broker.answerRepositories("busy");
        const response = await request.get(address);
        expect(response.status()).toBe(503);
        expect(await decodeBody(CodeHostBusyBody, response)).toMatchObject({ code: "CODE_HOST_BUSY" });
    });

    test("answers 422 CODE_HOST_REFUSED and never an empty list when the code host refuses the project's credentials", async ({
        request,
    }) => {
        const address = await projectOf(request, true);
        started.broker.answerRepositories("refused");
        const response = await request.get(address);
        expect(response.status()).toBe(422);
        expect(await decodeBody(CodeHostRefusedBody, response)).toMatchObject({ code: "CODE_HOST_REFUSED" });
    });

    test("answers 422 CODE_HOST_GONE, told apart from a refusal and never an empty list, when the App was uninstalled or suspended", async ({
        request,
    }) => {
        const address = await projectOf(request, true);
        started.broker.answerRepositories("gone");
        const response = await request.get(address);
        expect(response.status()).toBe(422);
        expect(await decodeBody(CodeHostGoneBody, response)).toMatchObject({ code: "CODE_HOST_GONE" });
    });

    test("answers 409 CODE_HOST_NOT_CONNECTED and reads nothing from the code host for a project with no connection", async ({
        request,
    }) => {
        const address = await projectOf(request, false);
        const readsBefore = readsOfTheCodeHost().length;
        const response = await request.get(address);
        expect(response.status()).toBe(409);
        expect(await decodeBody(CodeHostNotConnectedBody, response)).toMatchObject({ code: "CODE_HOST_NOT_CONNECTED" });
        expect(readsOfTheCodeHost()).toHaveLength(readsBefore);
    });

    test("answers a project of another organization exactly as it answers an unknown project and reads nothing from the code host", async ({
        request,
    }) => {
        const second = await createSecondOrganization(request);
        const organization = await createOrganization(request);
        const readsBefore = readsOfTheCodeHost().length;
        const asked = (project: string) =>
            request.get(`${started.url}/api/organizations/${organization.slug}/projects/${project}/repositories`);
        const [theirs, none] = [await asked(second.project.slug), await asked(freshName("missing").toLowerCase())];
        expect(theirs.status()).toBe(404);
        expect(await decodeBody(ProjectNotFoundBody, theirs)).toMatchObject({ code: "PROJECT_NOT_FOUND" });
        expect(theirs.status()).toBe(none.status());
        expect(await theirs.text()).toBe(await none.text());
        expect(readsOfTheCodeHost()).toHaveLength(readsBefore);
    });
});
