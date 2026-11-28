import {
    CREATE_PROJECT_ORGANIZATION_DELETING,
    CREATE_PROJECT_ORGANIZATION_PREPARING,
    PROJECT_NAME_TAKEN,
} from "@repo-sandbox/http-api/error-codes";
import {
    CreateProjectOrganizationDeletingBody,
    CreateProjectOrganizationPreparingBody,
    NamedProjectList,
} from "@repo-sandbox/http-api/project/group";
import { expect, test } from "@playwright/test";
import { Schema } from "effect";
import { createOrganization, createProject, createReadyOrganization, freshName } from "../support/create";
import { decodeBody } from "../support/decode";
import { moveOrganizationTo } from "../support/organization-status";

/** What the api answers with 409: the code alone. */
const NameTakenBody = Schema.Struct({ code: Schema.Literal(PROJECT_NAME_TAKEN) });

test.describe("creating a project", () => {
    test("answers 201 with the created project's name and address name, and no identifier of the project or the organization", async ({
        request,
    }) => {
        const organization = await createReadyOrganization(request);
        const name = freshName("Created");
        const response = await request.post(`/api/organizations/${organization.slug}/projects`, { data: { name } });
        expect(response.status()).toBe(201);
        // Decoded as a bare record so that every field of the answer is seen, not only the ones the contract names.
        const body = await decodeBody(Schema.Record(Schema.String, Schema.Unknown), response);
        expect(body).toEqual({ name, slug: name.toLowerCase(), status: "needs setup" });
    });

    test("lists the created project", async ({ request }) => {
        const organization = await createReadyOrganization(request);
        const name = freshName("Listed");
        await createProject(request, organization.slug, name);
        const list = await decodeBody(
            NamedProjectList,
            await request.get(`/api/organizations/${organization.slug}/projects`),
        );
        expect(list.projects.some((project) => project.name === name)).toBe(true);
    });

    test("answers 409 with the code PROJECT_NAME_TAKEN for the name of another project in other letter case", async ({
        request,
    }) => {
        const organization = await createReadyOrganization(request);
        const name = freshName("Taken");
        await createProject(request, organization.slug, name);
        const response = await request.post(`/api/organizations/${organization.slug}/projects`, {
            data: { name: name.toLowerCase() },
        });
        expect(response.status()).toBe(409);
        expect(await decodeBody(NameTakenBody, response)).toEqual({ code: PROJECT_NAME_TAKEN });
    });

    test("answers 400 for a name of more than 20 characters and creates no project", async ({ request }) => {
        const organization = await createReadyOrganization(request);
        const response = await request.post(`/api/organizations/${organization.slug}/projects`, {
            data: { name: "A".repeat(21) },
        });
        expect(response.status()).toBe(400);
        const list = await decodeBody(
            NamedProjectList,
            await request.get(`/api/organizations/${organization.slug}/projects`),
        );
        expect(list.projects).toEqual([]);
    });

    test("answers 409 with the code CREATE_PROJECT_ORGANIZATION_PREPARING for an organization still preparing and creates no project", async ({
        request,
    }) => {
        const organization = await createOrganization(request);

        const response = await request.post(`/api/organizations/${organization.slug}/projects`, {
            data: { name: freshName("Refused") },
        });

        expect(response.status()).toBe(409);
        expect(await decodeBody(CreateProjectOrganizationPreparingBody, response)).toEqual(
            new CreateProjectOrganizationPreparingBody({ code: CREATE_PROJECT_ORGANIZATION_PREPARING }),
        );
        const list = await decodeBody(
            NamedProjectList,
            await request.get(`/api/organizations/${organization.slug}/projects`),
        );
        expect(list.projects).toEqual([]);
    });

    test("creates a project in an organization whose preparation failed", async ({ request }) => {
        const organization = await createOrganization(request);
        await moveOrganizationTo(organization.slug, "failed");

        const response = await request.post(`/api/organizations/${organization.slug}/projects`, {
            data: { name: freshName("Kept") },
        });

        expect(response.status()).toBe(201);
    });

    for (const status of ["deleting", "deletion failed"] as const) {
        test(`answers 409 with the code CREATE_PROJECT_ORGANIZATION_DELETING for an organization whose status is ${status} and creates no project`, async ({
            request,
        }) => {
            const organization = await createOrganization(request);
            await moveOrganizationTo(organization.slug, status);

            const response = await request.post(`/api/organizations/${organization.slug}/projects`, {
                data: { name: freshName("Refused") },
            });

            expect(response.status()).toBe(409);
            expect(await decodeBody(CreateProjectOrganizationDeletingBody, response)).toEqual(
                new CreateProjectOrganizationDeletingBody({ code: CREATE_PROJECT_ORGANIZATION_DELETING }),
            );
            const list = await decodeBody(
                NamedProjectList,
                await request.get(`/api/organizations/${organization.slug}/projects`),
            );
            expect(list.projects).toEqual([]);
        });
    }
});
