import { ListedOrganization } from "@repo-sandbox/http-api/organization/group";
import { NamedProject } from "@repo-sandbox/http-api/project/group";
import { expect, type APIRequestContext } from "@playwright/test";
import { decodeBody } from "./decode";
import { moveOrganizationTo } from "./organization-status";

/**
 * A name no other test or earlier run has used, so the test makes its own data.
 * @param prefix the readable start of the name
 * @returns a valid name of at most 20 letters and digits, whose address name is the name in lower case
 */
export const freshName = (prefix: string) => `${prefix}${Math.random().toString(36).slice(2, 8)}`;

/**
 * Creates an organization of its own the way a client would, so a test acts for an organization no other test touches.
 * @param request the api client of the test
 * @returns the organization as the api answers it
 */
export const createOrganization = async (request: APIRequestContext): Promise<ListedOrganization> => {
    const response = await request.post("/api/organizations", { data: { name: freshName("Org") } });
    expect(response.status()).toBe(201);
    return decodeBody(ListedOrganization, response);
};

/**
 * Creates an organization of its own and moves it to ready, as the provisioner would, because no provisioner is part of
 * this run and an organization takes projects only once it is ready or has failed.
 * @param request the api client of the test
 * @returns the organization as the api answers it
 */
export const createReadyOrganization = async (request: APIRequestContext): Promise<ListedOrganization> => {
    const organization = await createOrganization(request);
    await moveOrganizationTo(organization.slug, "ready");
    return organization;
};

/**
 * Creates a project through an organization's address the way a client would; the organization is one that takes
 * projects, as `createReadyOrganization` makes.
 * @param request the api client of the test
 * @param organization the organization's address name
 * @param name the name to create
 * @returns the project as the api answers it
 */
export const createProject = async (
    request: APIRequestContext,
    organization: string,
    name: string,
): Promise<NamedProject> => {
    const response = await request.post(`/api/organizations/${organization}/projects`, { data: { name } });
    expect(response.status()).toBe(201);
    return decodeBody(NamedProject, response);
};

/**
 * Creates a second organization with a project of its own, the way a client would, so a test acts for an organization
 * whose project is another organization's.
 * @param request the api client of the test
 * @returns the organization's name and address name, and its project's name and address name
 */
export const createSecondOrganization = async (request: APIRequestContext) => {
    const organization = await createReadyOrganization(request);
    const project = await createProject(request, organization.slug, freshName("Foreign"));
    return { name: organization.name, slug: organization.slug, project: { name: project.name, slug: project.slug } };
};
