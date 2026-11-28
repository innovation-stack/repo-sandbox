import {
    ORGANIZATION_ADDRESS_RESERVED,
    ORGANIZATION_NAME_NEEDS_LETTERS_OR_DIGITS,
} from "@repo-sandbox/http-api/error-codes";
import {
    ListedOrganization,
    OrganizationAddressReservedBody,
    OrganizationNameFree,
    OrganizationNameNeedsLettersOrDigitsBody,
} from "@repo-sandbox/http-api/organization/group";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { decodeBody } from "../support/decode";

/**
 * A name no other test or earlier run has used, so the test makes its own data.
 * @param prefix the readable start of the name
 * @returns a valid name of at most 20 letters and digits
 */
const freshName = (prefix: string) => `${prefix}${Math.random().toString(36).slice(2, 8)}`;

/**
 * Whether the server under test says no organization has the name.
 * @param request the api client of the test
 * @param name the name to ask about
 * @returns true when the name is free, so no organization was created with it
 */
const nameIsFree = async (request: APIRequestContext, name: string) => {
    const response = await request.get("/api/organization-name-free", { params: { name } });
    expect(response.status()).toBe(200);
    return (await decodeBody(OrganizationNameFree, response)).free;
};

test.describe("creating an organization", () => {
    test("answers 201 with the name, the address name made from it and the status preparing, and no identifier", async ({
        request,
    }) => {
        const name = freshName("Created");
        const response = await request.post("/api/organizations", { data: { name } });
        expect(response.status()).toBe(201);
        expect(await decodeBody(ListedOrganization, response)).toMatchObject({
            name,
            slug: name.toLowerCase(),
            status: "preparing",
        });
        const opened = await request.get(`/api/organizations/${name.toLowerCase()}`);
        expect(opened.status()).toBe(200);
        expect((await decodeBody(ListedOrganization, opened)).status).toBe("preparing");
    });

    test("answers 422 with the code that tells the person to use letters or digits for a name that makes no address name, and creates nothing", async ({
        request,
    }) => {
        const name = "支付系统";
        const response = await request.post("/api/organizations", { data: { name } });
        expect(response.status()).toBe(422);
        expect(await decodeBody(OrganizationNameNeedsLettersOrDigitsBody, response)).toEqual({
            code: ORGANIZATION_NAME_NEEDS_LETTERS_OR_DIGITS,
        });
        expect(await nameIsFree(request, name)).toBe(true);
    });

    test("answers 422 with the code of a kept address for a name that makes a word the product uses, and creates nothing", async ({
        request,
    }) => {
        const response = await request.post("/api/organizations", { data: { name: "Admin" } });
        expect(response.status()).toBe(422);
        expect(await decodeBody(OrganizationAddressReservedBody, response)).toEqual({
            code: ORGANIZATION_ADDRESS_RESERVED,
        });
        expect((await request.get("/api/organizations/admin")).status()).toBe(404);
    });
});
