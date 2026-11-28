import { ProjectName, ProjectSlug } from "@repo-sandbox/domain/project/model";
import { PROJECT_NOT_FOUND } from "@repo-sandbox/http-api/error-codes";
import { NamedProject, NamedProjectList, ProjectNotFoundBody } from "@repo-sandbox/http-api/project/group";
import { expect, test, type APIRequestContext, type APIResponse } from "@playwright/test";
import { Schema } from "effect";
import { createProject, createReadyOrganization, createSecondOrganization, freshName } from "../support/create";
import { decodeBody } from "../support/decode";

/** Decoded as a bare record so that every field of an answer is seen, not only the ones the contract names. */
const AnyRecord = Schema.Record(Schema.String, Schema.Unknown);

test.describe("the projects of an organization addressed by name", () => {
    test("lists each project with its name and address name and no identifier of the project or the organization", async ({
        request,
    }) => {
        const organization = await createReadyOrganization(request);
        const names = [freshName("Alist"), freshName("Blist")];
        for (const name of names) {
            await createProject(request, organization.slug, name);
        }
        const response = await request.get(`/api/organizations/${organization.slug}/projects`);
        expect(response.status()).toBe(200);
        const body = await decodeBody(AnyRecord, response);
        expect(Object.keys(body).sort()).toEqual(["organizationName", "projects"]);
        const list = await decodeBody(NamedProjectList, response);
        expect(list.organizationName).toBe(organization.name);
        for (const name of names) {
            expect(list.projects).toContainEqual({ name, slug: name.toLowerCase(), status: "needs setup" });
        }
        for (const project of list.projects) {
            expect(Object.keys(project).sort()).toEqual(["name", "slug", "status"]);
        }
    });

    test("answers one project with its name and address name and no identifier of the project or the organization", async ({
        request,
    }) => {
        const organization = await createReadyOrganization(request);
        const name = freshName("One");
        await createProject(request, organization.slug, name);
        const response = await request.get(`/api/organizations/${organization.slug}/projects/${name.toLowerCase()}`);
        expect(response.status()).toBe(200);
        expect(await decodeBody(AnyRecord, response)).toEqual({
            name,
            slug: name.toLowerCase(),
            status: "needs setup",
        });
    });

    test("creates a project from its name, answers its name and address name with no identifier, and lists it in the organization", async ({
        request,
    }) => {
        const organization = await createReadyOrganization(request);
        const name = freshName("Made");
        const response = await request.post(`/api/organizations/${organization.slug}/projects`, { data: { name } });
        expect(response.status()).toBe(201);
        expect(await decodeBody(AnyRecord, response)).toEqual({
            name,
            slug: name.toLowerCase(),
            status: "needs setup",
        });
        const list = await decodeBody(
            NamedProjectList,
            await request.get(`/api/organizations/${organization.slug}/projects`),
        );
        expect(list.projects).toContainEqual(
            new NamedProject({
                name: Schema.decodeSync(ProjectName)(name),
                slug: Schema.decodeSync(ProjectSlug)(name.toLowerCase()),
                status: "needs setup",
            }),
        );
    });

    test("answers a project name the organization does not have as a project not found, including a name with capitals or spaces", async ({
        request,
    }) => {
        const organization = await createReadyOrganization(request);
        const written = freshName("Billing Team");
        const addresses = [freshName("missing").toLowerCase(), encodeURIComponent(written)];
        for (const address of addresses) {
            const response = await request.get(`/api/organizations/${organization.slug}/projects/${address}`);
            expect(response.status()).toBe(404);
            expect(await decodeBody(ProjectNotFoundBody, response)).toEqual(
                new ProjectNotFoundBody({ code: PROJECT_NOT_FOUND }),
            );
        }
    });
});

/**
 * The names of the projects an organization lists, read through its own address.
 * @param request the api client of the test
 * @param address the address name of the organization
 * @returns the answer's organization name and the project names in it
 */
const listThrough = async (request: APIRequestContext, address: string) => {
    const list = await decodeBody(NamedProjectList, await request.get(`/api/organizations/${address}/projects`));
    return { organizationName: list.organizationName, names: list.projects.map((project) => project.name) };
};

test.describe("two organizations that each have projects", () => {
    test("lists only the organization's own projects, with no name or count from the other", async ({ request }) => {
        const second = await createSecondOrganization(request);
        const organization = await createReadyOrganization(request);
        const own = freshName("Own");
        await createProject(request, organization.slug, own);

        const first = await listThrough(request, organization.slug);
        const secondBefore = await listThrough(request, second.slug);
        expect(first.names).toEqual([own]);
        expect(first.names).not.toContain(second.project.name);
        expect(secondBefore.names).toContain(second.project.name);
        expect(secondBefore.names).not.toContain(own);
        expect(await listThrough(request, second.slug)).toEqual(secondBefore);
    });

    test("answers a project of the other organization exactly as it answers an unknown project name, to opening it and to deleting it", async ({
        request,
    }) => {
        const second = await createSecondOrganization(request);
        const organization = await createReadyOrganization(request);
        const unknown = freshName("missing").toLowerCase();
        const asked = async (send: (address: string) => Promise<APIResponse>) => {
            const [theirs, none] = [await send(second.project.slug), await send(unknown)];
            expect(theirs.status()).toBe(404);
            expect(await decodeBody(ProjectNotFoundBody, theirs)).toEqual(
                new ProjectNotFoundBody({ code: PROJECT_NOT_FOUND }),
            );
            expect(theirs.status()).toBe(none.status());
            expect(await theirs.text()).toBe(await none.text());
        };

        await asked((address) => request.get(`/api/organizations/${organization.slug}/projects/${address}`));
        await asked((address) => request.delete(`/api/organizations/${organization.slug}/projects/${address}`));

        const stillThere = await request.get(`/api/organizations/${second.slug}/projects/${second.project.slug}`);
        expect(stillThere.status()).toBe(200);
    });

    test("creates a project of the same name as the other organization's, leaving the other organization's project unchanged", async ({
        request,
    }) => {
        const second = await createSecondOrganization(request);
        const organization = await createReadyOrganization(request);
        const { name, slug } = second.project;
        const before = await request.get(`/api/organizations/${second.slug}/projects/${slug}`);
        const unchanged = await before.text();
        const response = await request.post(`/api/organizations/${organization.slug}/projects`, { data: { name } });
        expect(response.status()).toBe(201);
        expect(await decodeBody(AnyRecord, response)).toEqual({ name, slug, status: "needs setup" });

        const after = await request.get(`/api/organizations/${second.slug}/projects/${slug}`);
        expect(after.status()).toBe(200);
        expect(await after.text()).toBe(unchanged);
        const secondList = await listThrough(request, second.slug);
        expect(secondList.names.filter((listed) => listed === name)).toHaveLength(1);
    });

    test("answers each organization's list with the name of the organization it acts for", async ({ request }) => {
        const second = await createSecondOrganization(request);
        const organization = await createReadyOrganization(request);
        expect((await listThrough(request, organization.slug)).organizationName).toBe(organization.name);
        expect((await listThrough(request, second.slug)).organizationName).toBe(second.name);
    });
});
