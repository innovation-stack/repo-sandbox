import { Api } from "@repo-sandbox/http-api";
import { AuditLogPage } from "@repo-sandbox/http-api/audit-log/group";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { HttpApi } from "effect/http-api";
import { chooseRepositories } from "../support/choose";
import { createProject, createReadyOrganization, freshName } from "../support/create";
import { decodeBody } from "../support/decode";
import { startServerWithBroker, type ServerWithBroker } from "../support/server-with-broker";

/**
 * Reads one page of an organization's audit log through its address.
 * @param request the api client of the test
 * @param organization the organization's address name
 * @param query the query string to read with, if any
 * @returns the page
 */
const readLog = async (request: APIRequestContext, organization: string, query = "") => {
    const response = await request.get(`/api/organizations/${organization}/audit-log${query}`);
    expect(response.status()).toBe(200);
    return decodeBody(AuditLogPage, response);
};

test.describe("the audit log", () => {
    let started: ServerWithBroker;

    test.beforeAll(async () => {
        started = await startServerWithBroker();
    });

    test.afterAll(async () => {
        await started.stop();
    });

    test("is proved for every operation of the api that changes state", () => {
        // Creating and deleting a project (read back by the deletion's own tests), retrying its deletion, saving the repositories it analyses (read back by the chosen repositories' own tests), changing its exclusions, and disconnecting its code host, are the operations the tests exercise,
        // reading back each one's entry with the kind the contract declares. Creating an organization writes its entry into the new organization's
        // own log, which no call can read until people sign in, and deleting one leaves its entry in a log nothing reads any more, so those entries are read from the store by the tests
        // named here. So is the entry of a code host accepting the credentials, which needs a code host to answer.
        // A new operation that changes state fails here until its entry is proved.
        const exercised = [
            "DELETE /organizations/:organization/projects/:project",
            "DELETE /organizations/:organization/projects/:project/code-host",
            "POST /organizations/:organization/projects",
            "POST /organizations/:organization/projects/:project/deletion",
            "PUT /organizations/:organization/projects/:project/chosen-repositories",
            "PUT /organizations/:organization/projects/:project/exclusions",
        ];
        const provedAtTheStore = {
            "POST /organizations": "packages/db/__tests__/organization/organization-creation.test.ts",
            "DELETE /organizations/:organization": "packages/db/__tests__/organization/organization-deletion.test.ts",
            "PUT /organizations/:organization/projects/:project/code-host":
                "packages/db/__tests__/project/code-host-connection.test.ts",
        };
        const changing: string[] = [];
        HttpApi.reflect(Api, {
            onGroup: () => undefined,
            onEndpoint: ({ endpoint }) => {
                if (!["GET", "HEAD", "OPTIONS", "TRACE"].includes(endpoint.method)) {
                    changing.push(`${endpoint.method} ${endpoint.path.replace("/api", "")}`);
                }
            },
        });
        expect([...changing].sort()).toEqual([...exercised, ...Object.keys(provedAtTheStore)].sort());
    });

    test("holds one entry of kind project created for a project created in an organization through the api, and none from another organization", async ({
        request,
    }) => {
        const organization = await createReadyOrganization(request);
        const other = await createReadyOrganization(request);
        await createProject(request, organization.slug, freshName("Audited"));
        await createProject(request, other.slug, freshName("Elsewhere"));
        const page = await readLog(request, organization.slug);
        const created = page.entries.filter((entry) => entry.kind === "project created");
        expect(created).toHaveLength(1);
        const projectId = created[0]?.project ?? null;
        expect(projectId).not.toBeNull();
        const narrowed = await readLog(request, organization.slug, `?project=${String(projectId)}`);
        expect(narrowed.entries.map((entry) => entry.kind)).toEqual(["project created"]);
    });

    test("holds an entry of kind exclusions changed, and no path, for a file excluded and a folder included through the api", async ({
        request,
    }) => {
        const organization = await createReadyOrganization(request);
        const { slug } = await createProject(request, organization.slug, freshName("Excluded"));
        const projectId = (await readLog(request, organization.slug)).entries.find(
            (entry) => entry.kind === "project created",
        )?.project;
        const project = `${started.url}/api/organizations/${organization.slug}/projects/${slug}`;
        await chooseRepositories(request, started, project, ["acme/shop"]);
        const address = `${project}/exclusions`;
        const secretPath = "src/secret-customer-module/payroll.ts";
        const put = (path: string, excluded: boolean) =>
            request.put(address, { data: { repository: "acme/shop", path, excluded } });
        expect((await put(secretPath, true)).status()).toBe(204);
        expect((await put("src/secret-customer-module", false)).status()).toBe(204);
        expect((await put(secretPath, false)).status()).toBe(204);

        const response = await request.get(
            `/api/organizations/${organization.slug}/audit-log?project=${String(projectId)}`,
        );
        expect(response.status()).toBe(200);
        const text = await response.text();
        expect(text).not.toContain("secret-customer-module");
        expect(text).not.toContain("payroll");
        const page = await decodeBody(AuditLogPage, response);
        // Excluding and including what was excluded each changed something; including a path never excluded did not.
        expect(page.entries.filter((entry) => entry.kind === "exclusions changed")).toHaveLength(2);
    });

    test("answers the latest page with a way to read earlier ones when it holds more entries than a page", async ({
        request,
    }) => {
        const organization = await createReadyOrganization(request);
        // 51 creations leave at least 51 entries, one more than the page of 50.
        for (let count = 0; count < 51; count++) {
            await createProject(request, organization.slug, freshName("Page"));
        }
        const latest = await readLog(request, organization.slug);
        expect(latest.entries).toHaveLength(50);
        expect(latest.earlier).not.toBeNull();
        const ids = latest.entries.map((entry) => entry.id);
        expect(ids).toEqual([...ids].sort().reverse());

        const earlier = await readLog(request, organization.slug, `?before=${String(latest.earlier)}`);
        expect(earlier.entries.length).toBeGreaterThan(0);
        const oldestOfLatest = ids.at(-1) ?? "";
        expect(earlier.entries.every((entry) => entry.id < oldestOfLatest)).toBe(true);
    });
});
