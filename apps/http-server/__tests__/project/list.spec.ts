import { NamedProjectList } from "@repo-sandbox/http-api/project/group";
import { expect, test } from "@playwright/test";
import { createProject, createReadyOrganization, freshName } from "../support/create";
import { decodeBody } from "../support/decode";

test.describe("the project list", () => {
    test("answers the organization's name and its projects, alphabetical ignoring case, including one just created", async ({
        request,
    }) => {
        const organization = await createReadyOrganization(request);
        const last = freshName("zlist");
        const first = freshName("Alist");
        for (const name of [last, first]) {
            await createProject(request, organization.slug, name);
        }
        const response = await request.get(`/api/organizations/${organization.slug}/projects`);
        expect(response.status()).toBe(200);
        const list = await decodeBody(NamedProjectList, response);
        expect(list.organizationName).toBe(organization.name);
        expect(list.projects.map((project) => project.name)).toEqual([first, last]);
    });
});
