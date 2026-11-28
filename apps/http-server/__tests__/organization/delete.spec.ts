import {
    ORGANIZATION_HAS_PROJECTS,
    ORGANIZATION_NAME_TAKEN,
    ORGANIZATION_NOT_FOUND,
    ORGANIZATION_PREPARING,
} from "@repo-sandbox/http-api/error-codes";
import {
    ListedOrganization,
    ListedOrganizations,
    OrganizationHasProjectsBody,
    OrganizationNameTakenBody,
    OrganizationNotFoundBody,
    OrganizationPreparingBody,
} from "@repo-sandbox/http-api/organization/group";
import { NamedProjectList } from "@repo-sandbox/http-api/project/group";
import { expect, test } from "@playwright/test";
import { createOrganization, createProject, createReadyOrganization, freshName } from "../support/create";
import { decodeBody } from "../support/decode";
import { moveOrganizationTo } from "../support/organization-status";

test.describe("deleting an organization", () => {
    test("answers 404 with the code ORGANIZATION_NOT_FOUND for an address that names no organization and for text that is not an address name", async ({
        request,
    }) => {
        for (const address of [freshName("Nobody").toLowerCase(), encodeURIComponent("Has Capitals")]) {
            const response = await request.delete(`/api/organizations/${address}`);
            expect(response.status()).toBe(404);
            expect(await decodeBody(OrganizationNotFoundBody, response)).toEqual(
                new OrganizationNotFoundBody({ code: ORGANIZATION_NOT_FOUND }),
            );
        }
    });

    test("answers 409 with the code ORGANIZATION_PREPARING for an organization still preparing, and removes neither it nor another organization", async ({
        request,
    }) => {
        const organization = await createOrganization(request);
        const other = await createOrganization(request);

        const response = await request.delete(`/api/organizations/${organization.slug}`);

        expect(response.status()).toBe(409);
        expect(await decodeBody(OrganizationPreparingBody, response)).toEqual(
            new OrganizationPreparingBody({ code: ORGANIZATION_PREPARING }),
        );
        expect((await request.get(`/api/organizations/${organization.slug}`)).status()).toBe(200);
        expect((await request.get(`/api/organizations/${other.slug}`)).status()).toBe(200);
    });

    test("answers 409 with the code ORGANIZATION_HAS_PROJECTS for a ready organization that has a project, and removes neither", async ({
        request,
    }) => {
        const organization = await createReadyOrganization(request);
        const project = freshName("Kept");
        await createProject(request, organization.slug, project);

        const response = await request.delete(`/api/organizations/${organization.slug}`);

        expect(response.status()).toBe(409);
        expect(await decodeBody(OrganizationHasProjectsBody, response)).toEqual(
            new OrganizationHasProjectsBody({ code: ORGANIZATION_HAS_PROJECTS }),
        );
        expect((await request.get(`/api/organizations/${organization.slug}`)).status()).toBe(200);
        const listed = await decodeBody(
            NamedProjectList,
            await request.get(`/api/organizations/${organization.slug}/projects`),
        );
        expect(listed.projects.map(({ name }) => name)).toEqual([project]);
    });

    for (const status of ["ready", "failed"] as const) {
        test(`answers 204 for a ${status} organization with no project, then shows it deleting at its address and in the list, its name and address name still reserved, and another organization with a project untouched`, async ({
            request,
        }) => {
            const organization = await createOrganization(request);
            const other = await createReadyOrganization(request);
            const project = freshName("Kept");
            await createProject(request, other.slug, project);
            await moveOrganizationTo(organization.slug, status);

            const response = await request.delete(`/api/organizations/${organization.slug}`);

            expect(response.status()).toBe(204);
            const shown = await request.get(`/api/organizations/${organization.slug}`);
            expect(shown.status()).toBe(200);
            const deleting = await decodeBody(ListedOrganization, shown);
            expect(deleting.status).toBe("deleting");
            expect(deleting.failureReason).toBeUndefined();
            const listed = await decodeBody(ListedOrganizations, await request.get("/api/organizations"));
            expect(listed.organizations.find(({ slug }) => slug === organization.slug)?.status).toBe("deleting");
            const again = await request.post("/api/organizations", { data: { name: organization.name } });
            expect(again.status()).toBe(409);
            expect(await decodeBody(OrganizationNameTakenBody, again)).toEqual(
                new OrganizationNameTakenBody({ code: ORGANIZATION_NAME_TAKEN }),
            );
            expect((await request.get(`/api/organizations/${other.slug}`)).status()).toBe(200);
            const kept = await decodeBody(
                NamedProjectList,
                await request.get(`/api/organizations/${other.slug}/projects`),
            );
            expect(kept.projects.map(({ name }) => name)).toEqual([project]);
        });
    }
});
