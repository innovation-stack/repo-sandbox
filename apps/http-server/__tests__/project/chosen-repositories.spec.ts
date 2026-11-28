import { AuditLogPage } from "@repo-sandbox/http-api/audit-log/group";
import { REPOSITORY_NOT_CHOSEN, REPOSITORY_NOT_REACHED } from "@repo-sandbox/http-api/error-codes";
import {
    NamedChosenRepositoryList,
    NamedExclusions,
    RepositoryNotChosenBody,
    RepositoryNotReachedBody,
} from "@repo-sandbox/http-api/project/group";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { chooseRepositories } from "../support/choose";
import { createProject, createReadyOrganization, freshName } from "../support/create";
import { decodeBody } from "../support/decode";
import { keepOrphanExclusion } from "../support/orphan-exclusion";
import { startServerWithBroker, type ServerWithBroker } from "../support/server-with-broker";

const reached = ["acme/shop", "acme/Api", "acme/web"];

test.describe("the repositories a project analyses", () => {
    let started: ServerWithBroker;

    test.beforeAll(async () => {
        started = await startServerWithBroker();
    });

    test.afterAll(async () => {
        await started.stop();
    });

    /** A project of an organization of its own whose code host is connected and reaches the repositories. */
    const connectedProject = async (request: APIRequestContext) => {
        const organization = await createReadyOrganization(request);
        const { slug } = await createProject(request, organization.slug, freshName("Chosen"));
        const address = `${started.url}/api/organizations/${organization.slug}/projects/${slug}`;
        await chooseRepositories(request, started, address, []);
        started.broker.answerRepositories({
            repositories: reached.map((name) => ({ name, defaultBranch: "main" })),
        });
        return { address, organization: organization.slug, slug };
    };

    const save = (request: APIRequestContext, address: string, repositories: readonly string[]) =>
        request.put(`${address}/chosen-repositories`, { data: { repositories } });

    const chosen = async (request: APIRequestContext, address: string) => {
        const response = await request.get(`${address}/chosen-repositories`);
        expect(response.status()).toBe(200);
        return (await decodeBody(NamedChosenRepositoryList, response)).repositories.map(({ name }) => name);
    };

    const excludedIn = async (request: APIRequestContext, address: string, repository: string) => {
        const response = await request.get(`${address}/exclusions?repository=${encodeURIComponent(repository)}`);
        expect(response.status()).toBe(200);
        return (await decodeBody(NamedExclusions, response)).paths;
    };

    test("holds exactly the saved set, and saving the same set again changes nothing", async ({ request }) => {
        const { address } = await connectedProject(request);
        expect((await save(request, address, ["acme/web", "acme/shop"])).status()).toBe(204);
        expect(await chosen(request, address)).toEqual(["acme/shop", "acme/web"]);

        expect((await save(request, address, ["acme/shop", "acme/web"])).status()).toBe(204);
        expect(await chosen(request, address)).toEqual(["acme/shop", "acme/web"]);

        expect((await save(request, address, ["acme/Api"])).status()).toBe(204);
        expect(await chosen(request, address)).toEqual(["acme/Api"]);
    });

    test("refuses a saved set that holds a repository the connection does not reach and keeps the set it had", async ({
        request,
    }) => {
        const { address } = await connectedProject(request);
        expect((await save(request, address, ["acme/shop"])).status()).toBe(204);

        const refused = await save(request, address, ["acme/web", "acme/unreached"]);
        expect(refused.status()).toBe(422);
        expect(await decodeBody(RepositoryNotReachedBody, refused)).toMatchObject({ code: REPOSITORY_NOT_REACHED });
        expect(await chosen(request, address)).toEqual(["acme/shop"]);
    });

    test("answers each chosen repository's full name and nothing else about it", async ({ request }) => {
        const { address } = await connectedProject(request);
        expect((await save(request, address, ["acme/shop"])).status()).toBe(204);

        const response = await request.get(`${address}/chosen-repositories`);
        expect((await decodeBody(NamedChosenRepositoryList, response)).repositories.map((r) => r.name)).toEqual([
            "acme/shop",
        ]);
    });

    test("refuses an exclusion in a repository the project has not chosen and keeps nothing", async ({ request }) => {
        const { address } = await connectedProject(request);
        expect((await save(request, address, ["acme/shop"])).status()).toBe(204);

        const refused = await request.put(`${address}/exclusions`, {
            data: { repository: "acme/web", path: "dist", excluded: true },
        });
        expect(refused.status()).toBe(409);
        expect(await decodeBody(RepositoryNotChosenBody, refused)).toMatchObject({ code: REPOSITORY_NOT_CHOSEN });
        expect(await excludedIn(request, address, "acme/web")).toEqual([]);
    });

    test("starts a repository chosen again with no exclusions, while the repositories that stayed keep theirs", async ({
        request,
    }) => {
        const { address, organization, slug } = await connectedProject(request);
        expect((await save(request, address, ["acme/shop", "acme/web"])).status()).toBe(204);
        for (const repository of ["acme/shop", "acme/web"]) {
            const response = await request.put(`${address}/exclusions`, {
                data: { repository, path: "dist", excluded: true },
            });
            expect(response.status()).toBe(204);
        }

        expect((await save(request, address, ["acme/web"])).status()).toBe(204);
        expect((await save(request, address, ["acme/shop", "acme/web"])).status()).toBe(204);

        expect(await excludedIn(request, address, "acme/shop")).toEqual([]);
        expect(await excludedIn(request, address, "acme/web")).toEqual(["dist"]);

        // An exclusion kept for a repository not yet chosen, as the release before this one could write it, is gone
        // once that repository is chosen.
        await keepOrphanExclusion(organization, slug, "acme/Api", "build");
        expect((await save(request, address, ["acme/shop", "acme/web", "acme/Api"])).status()).toBe(204);
        expect(await excludedIn(request, address, "acme/Api")).toEqual([]);
    });

    test("records that repositories were saved once per change and holds no repository name in the audit log", async ({
        request,
    }) => {
        const { address, organization } = await connectedProject(request);
        expect((await save(request, address, ["acme/shop", "acme/web"])).status()).toBe(204);
        expect((await save(request, address, ["acme/shop", "acme/web"])).status()).toBe(204);

        const response = await request.get(`${started.url}/api/organizations/${organization}/audit-log`);
        expect(response.status()).toBe(200);
        const text = await response.text();
        for (const name of ["acme/shop", "acme/web"]) {
            expect(text).not.toContain(name);
        }
        const page = await decodeBody(AuditLogPage, response);
        expect(page.entries.filter((entry) => entry.kind === "repositories saved")).toHaveLength(1);
    });
});
