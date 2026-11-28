import { PROJECT_NOT_FOUND } from "@repo-sandbox/http-api/error-codes";
import { NamedExclusions, ProjectNotFoundBody } from "@repo-sandbox/http-api/project/group";
import { expect, test, type APIRequestContext } from "@playwright/test";
import {
    createOrganization,
    createProject,
    createReadyOrganization,
    createSecondOrganization,
    freshName,
} from "../support/create";
import { chooseRepositories } from "../support/choose";
import { decodeBody } from "../support/decode";
import { startServerWithBroker, type ServerWithBroker } from "../support/server-with-broker";

const repository = "acme/shop";

/**
 * The paths a project has excluded in a repository, read through its address.
 * @param request the api client of the test
 * @param project the project's address, up to its name
 * @param of the repository's full name
 * @returns the paths, sorted
 */
const excludedIn = async (request: APIRequestContext, project: string, of = repository) => {
    const response = await request.get(`${project}/exclusions?repository=${encodeURIComponent(of)}`);
    expect(response.status()).toBe(200);
    return [...(await decodeBody(NamedExclusions, response)).paths].sort();
};

/**
 * Excludes or includes one path the way a client would.
 * @param request the api client of the test
 * @param project the project's address, up to its name
 * @param path the path
 * @param excluded true to exclude it, false to include it
 */
const change = async (request: APIRequestContext, project: string, path: string, excluded: boolean) => {
    const response = await request.put(`${project}/exclusions`, { data: { repository, path, excluded } });
    expect(response.status()).toBe(204);
};

let started: ServerWithBroker;

test.beforeAll(async () => {
    started = await startServerWithBroker();
});

test.afterAll(async () => {
    await started.stop();
});

/** A project of an organization of its own that has chosen the repository, as the address its exclusions are under. */
const newProject = async (request: APIRequestContext) => {
    const organization = await createReadyOrganization(request);
    const { slug } = await createProject(request, organization.slug, freshName("Excl"));
    const address = `${started.url}/api/organizations/${organization.slug}/projects/${slug}`;
    await chooseRepositories(request, started, address, [repository]);
    return address;
};

test.describe("the exclusions of a project", () => {
    test("keeps a folder alone when it is excluded with files excluded inside it before, and lists nothing inside it once it is included again", async ({
        request,
    }) => {
        const project = await newProject(request);
        expect(await excludedIn(request, project)).toEqual([]);
        await change(request, project, "src/lib/money.ts", true);
        await change(request, project, "src/index.ts", true);
        await change(request, project, "docs", true);
        expect(await excludedIn(request, project)).toEqual(["docs", "src/index.ts", "src/lib/money.ts"]);

        await change(request, project, "src", true);
        expect(await excludedIn(request, project)).toEqual(["docs", "src"]);

        // A path inside the excluded folder keeps nothing, since the folder covers it.
        await change(request, project, "src/lib/other.ts", true);
        expect(await excludedIn(request, project)).toEqual(["docs", "src"]);

        await change(request, project, "src", false);
        expect(await excludedIn(request, project)).toEqual(["docs"]);
        await change(request, project, "docs", false);
        expect(await excludedIn(request, project)).toEqual([]);
    });

    test("answers a folder of a project of another organization exactly as it answers an unknown project, and changes nothing of that organization's exclusions", async ({
        request,
    }) => {
        const second = await createSecondOrganization(request);
        const organization = await createOrganization(request);
        const unknown = `/api/organizations/${organization.slug}/projects/${freshName("missing").toLowerCase()}`;
        const theirs = `/api/organizations/${organization.slug}/projects/${second.project.slug}`;
        const own = `/api/organizations/${second.slug}/projects/${second.project.slug}`;
        const before = await excludedIn(request, own);

        const asked = (project: string) => request.get(`${project}/exclusions?repository=${repository}`);
        const [readTheirs, readNone] = [await asked(theirs), await asked(unknown)];
        expect(readTheirs.status()).toBe(404);
        expect(await decodeBody(ProjectNotFoundBody, readTheirs)).toMatchObject({ code: PROJECT_NOT_FOUND });
        expect(await readTheirs.text()).toBe(await readNone.text());

        const data = { repository, path: "src", excluded: true };
        const [changedTheirs, changedNone] = [
            await request.put(`${theirs}/exclusions`, { data }),
            await request.put(`${unknown}/exclusions`, { data }),
        ];
        expect(changedTheirs.status()).toBe(404);
        expect(await changedTheirs.text()).toBe(await changedNone.text());
        expect(await excludedIn(request, own)).toEqual(before);
    });
});

test.describe("the exclusions of a repository whose default branch changes", () => {
    test("answers the same excluded paths when the repository's default branch is another branch later", async ({
        request,
    }) => {
        const project = await newProject(request);
        const before = await request.get(`${project}/repositories`);
        expect(await before.text()).toContain('"main"');
        await change(request, project, "dist", true);
        await change(request, project, "src/generated.ts", true);
        const excluded = await excludedIn(request, project);
        expect(excluded).toEqual(["dist", "src/generated.ts"]);

        started.broker.answerRepositories({ repositories: [{ name: repository, defaultBranch: "develop" }] });
        const after = await request.get(`${project}/repositories`);
        expect(await after.text()).toContain('"develop"');
        expect(await excludedIn(request, project)).toEqual(excluded);
    });
});
