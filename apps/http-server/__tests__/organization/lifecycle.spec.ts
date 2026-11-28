import { ORGANIZATION_HAS_PROJECTS, ORGANIZATION_PREPARING } from "@repo-sandbox/http-api/error-codes";
import {
    ListedOrganization,
    ListedOrganizations,
    OrganizationHasProjectsBody,
    OrganizationPreparingBody,
} from "@repo-sandbox/http-api/organization/group";
import { expect, test } from "@playwright/test";
import { createOrganization, createProject, freshName } from "../support/create";
import { decodeBody } from "../support/decode";
import { moveOrganizationTo } from "../support/organization-status";
import { startServerWithBroker, type ServerWithBroker } from "../support/server-with-broker";

// One organization's life in the order a person lives it: created, given a project, and deleted only once the project is
// gone. No provisioner is part of this run, so the statuses it would set are set through the database.
test.describe.configure({ mode: "serial", timeout: 90_000 });

test.describe("an organization from its creation to its deletion", () => {
    let started: ServerWithBroker;

    test.beforeAll(async () => {
        started = await startServerWithBroker();
    });

    test.afterAll(async () => {
        await started.stop();
    });

    test("is deleted only when it is ready and has no project, and another organization can be created while it is deleting", async ({
        request,
    }) => {
        const api = `${started.url}/api/organizations`;
        started.broker.answerKeyRemovals("removed");
        const organization = await createOrganization(request);
        const address = `${api}/${organization.slug}`;

        // Preparing: nothing is deleted.
        expect(organization.status).toBe("preparing");
        const preparing = await request.delete(address);
        expect(preparing.status()).toBe(409);
        expect(await decodeBody(OrganizationPreparingBody, preparing)).toEqual(
            new OrganizationPreparingBody({ code: ORGANIZATION_PREPARING }),
        );

        // Ready, with a project: still not deleted.
        await moveOrganizationTo(organization.slug, "ready");
        const project = await createProject(request, organization.slug, freshName("Lived"));
        const withProject = await request.delete(address);
        expect(withProject.status()).toBe(409);
        expect(await decodeBody(OrganizationHasProjectsBody, withProject)).toEqual(
            new OrganizationHasProjectsBody({ code: ORGANIZATION_HAS_PROJECTS }),
        );
        expect((await decodeBody(ListedOrganization, await request.get(address))).status).toBe("ready");

        // The project goes first, and must be gone.
        expect((await request.delete(`${address}/projects/${project.slug}`)).status()).toBe(204);
        await expect
            .poll(async () => (await request.get(`${address}/projects/${project.slug}`)).status(), { timeout: 40_000 })
            .toBe(404);

        // Then the organization is deleting, and stays so while another is created beside it.
        expect((await request.delete(address)).status()).toBe(204);
        expect((await decodeBody(ListedOrganization, await request.get(address))).status).toBe("deleting");
        const neighbour = await createOrganization(request);
        expect(neighbour.status).toBe("preparing");
        const listed = await decodeBody(ListedOrganizations, await request.get(api));
        const statuses = Object.fromEntries(listed.organizations.map(({ slug, status }) => [slug, status]));
        expect(statuses[organization.slug]).toBe("deleting");
        expect(statuses[neighbour.slug]).toBe("preparing");
        expect((await request.delete(`${api}/${neighbour.slug}`)).status()).toBe(409);
    });
});
