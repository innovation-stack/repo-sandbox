import { expect, type APIRequestContext } from "@playwright/test";
import type { OpenedOrganization } from "./frame";
import { moveOrganizationTo } from "./organization-status";

/**
 * A name no other test or earlier run has used, so a test makes its own data whatever order they run in.
 * @param prefix the readable start of the name
 * @returns a valid name of at most 20 letters and digits, whose address name is the name in lower case
 */
export const freshName = (prefix: string) => `${prefix}${Math.random().toString(36).slice(2, 8)}`;

/**
 * Creates an organization of its own through the api, the way a client would, so a test shows and changes an
 * organization no other test touches.
 * @param request the api client of the test
 * @returns the organization's name and address name
 */
export const createOrganization = async (request: APIRequestContext): Promise<OpenedOrganization> => {
    const name = freshName("Org");
    const response = await request.post("/api/organizations", { data: { name } });
    expect(response.status()).toBe(201);
    return { name, slug: name.toLowerCase() };
};

/**
 * Creates an organization of its own and moves it to ready, as the provisioner would, because no provisioner is part of
 * this run: a code host can be connected only in a ready organization.
 * @param request the api client of the test
 * @returns the organization's name and address name
 */
export const createReadyOrganization = async (request: APIRequestContext): Promise<OpenedOrganization> => {
    const organization = await createOrganization(request);
    await moveOrganizationTo(organization.slug, "ready");
    return organization;
};

/**
 * Creates a project in an organization through the api, the way a client would; the organization is one that takes
 * projects, as `createReadyOrganization` makes.
 * @param request the api client of the test
 * @param organization the organization's address name
 * @param name the name to create
 */
export const createProject = async (request: APIRequestContext, organization: string, name: string) => {
    const response = await request.post(`/api/organizations/${organization}/projects`, { data: { name } });
    expect(response.status()).toBe(201);
};

/**
 * The names of the projects an organization lists, read through the api.
 * @param request the api client of the test
 * @param organization the organization's address name
 * @returns the project names
 */
export const projectNamesOf = async (request: APIRequestContext, organization: string) => {
    const response = await request.get(`/api/organizations/${organization}/projects`);
    expect(response.status()).toBe(200);
    return ((await response.json()) as { projects: { name: string }[] }).projects.map(({ name }) => name);
};
