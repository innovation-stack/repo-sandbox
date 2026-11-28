import { ORGANIZATION_NOT_FOUND } from "@repo-sandbox/http-api/error-codes";
import { OrganizationNotFoundBody } from "@repo-sandbox/http-api/project/group";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { Schema } from "effect";
import { createProject, createReadyOrganization, createSecondOrganization, freshName } from "../support/create";
import { decodeBody } from "../support/decode";

/** The project names every organization lists, so a test can see that a refused call left them as they were. */
const namesIn = async (request: APIRequestContext, organization: string) => {
    const list = await decodeBody(
        Schema.Struct({ projects: Schema.Array(Schema.Struct({ name: Schema.String })) }),
        await request.get(`/api/organizations/${organization}/projects`),
    );
    return list.projects.map((project) => project.name);
};

/** An identifier no project has: the addresses by identifier are removed, so none is ever found. */
const unknownId = "01900000-0000-7000-8000-0000000000ff";

test.describe("an address that names no organization", () => {
    test("is refused as an organization not found for every call, and nothing is created or deleted in any organization", async ({
        request,
    }) => {
        const second = await createSecondOrganization(request);
        const unknown = "no-such-organization";
        const name = freshName("Nowhere");
        const secondBefore = await namesIn(request, second.slug);
        const other = await createReadyOrganization(request);
        await createProject(request, other.slug, freshName("Kept"));
        const otherBefore = await namesIn(request, other.slug);
        const answers = [
            await request.get(`/api/organizations/${unknown}/projects`),
            await request.post(`/api/organizations/${unknown}/projects`, { data: { name } }),
            await request.get(`/api/organizations/${unknown}/projects/${second.project.slug}`),
            await request.delete(`/api/organizations/${unknown}/projects/${second.project.slug}`),
            await request.get(`/api/organizations/${unknown}/audit-log`),
        ];
        for (const response of answers) {
            expect(response.status()).toBe(404);
            expect(await decodeBody(OrganizationNotFoundBody, response)).toEqual(
                new OrganizationNotFoundBody({ code: ORGANIZATION_NOT_FOUND }),
            );
        }
        expect(await namesIn(request, other.slug)).toEqual(otherBefore);
        expect(await namesIn(request, other.slug)).not.toContain(name);
        expect(await namesIn(request, second.slug)).toEqual(secondBefore);
        expect(secondBefore).toContain(second.project.name);
    });

    test("is refused when a call names no organization at all, the way the removed addresses did, and nothing is acted on", async ({
        request,
    }) => {
        const second = await createSecondOrganization(request);
        const name = freshName("Fallback");
        const other = await createReadyOrganization(request);
        await createProject(request, other.slug, freshName("Kept"));
        const otherBefore = await namesIn(request, other.slug);
        const answers = [
            await request.get("/api/projects"),
            await request.post("/api/projects", { data: { name } }),
            await request.get(`/api/projects/${unknownId}`),
            await request.delete(`/api/projects/${unknownId}`),
            await request.get("/api/audit-log"),
        ];
        for (const response of answers) {
            expect(response.status()).toBe(404);
        }
        expect(await namesIn(request, other.slug)).toEqual(otherBefore);
        expect(await namesIn(request, second.slug)).toContain(second.project.name);
    });
});
