import { expect, test, type APIResponse } from "@playwright/test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ListedOrganization } from "@repo-sandbox/http-api/organization/group";
import { createOrganization, createProject, createReadyOrganization, freshName } from "../support/create";
import { decodeBody } from "../support/decode";

const run = promisify(execFile);

/**
 * Gives an organization a status, a reason and a saved resource of each kind, through the database the run uses, as the
 * provisioner would leave it, so an answer has cloud detail it could leak.
 */
const leaveAsProvisioner = async (slug: string, status: string, reason: string | null) => {
    const script = [
        "const sql = new Bun.SQL(process.env.DATABASE_URL);",
        "const [slug, status, reason] = process.argv.slice(1);",
        "const rows = await sql`update organizations set status = ${status}, failure_reason = ${reason === '' ? null : reason} where slug = ${slug} returning id`;",
        "const id = rows[0]?.id;",
        "const saved = {",
        "  'resource group': '/subscriptions/0000/resourceGroups/rg-acme',",
        "  'audit workspace': '/subscriptions/0000/resourceGroups/rg-acme/providers/Microsoft.OperationalInsights/workspaces/law-acme',",
        "  'secret store': 'https://kv-acme.vault.azure.net/',",
        "  'sandbox group': '/subscriptions/0000/resourceGroups/rg-acme/providers/Microsoft.App/sandboxGroups/sg-acme',",
        "};",
        "for (const [kind, address] of Object.entries(saved)) {",
        "  await sql`insert into cloud_resources (organization_id, kind, address, created_at) values (${id}, ${kind}, ${address}, now())`;",
        "}",
        "await sql.close();",
        "process.exit(rows.length === 1 ? 0 : 1);",
    ].join("\n");
    await run("bun", ["--no-env-file", "-e", script, slug, status, reason ?? ""]);
};

const organizationFields = ["failureReason", "name", "slug", "status"];
const cloudWords =
    /cloud resource|resource group|audit workspace|secret store|sandbox group|vault|azure|subscription|tenant|principal|region|\/subscriptions\/|\.net|address(?!Name)/i;

/** Every key of a JSON value, however deep. */
const keysOf = (value: unknown): string[] =>
    Array.isArray(value)
        ? value.flatMap(keysOf)
        : value !== null && typeof value === "object"
          ? Object.entries(value).flatMap(([key, child]) => [key, ...keysOf(child)])
          : [];

const expectNoCloudDetail = async (response: APIResponse) => {
    const text = await response.text();
    expect(text).not.toMatch(cloudWords);
    for (const key of keysOf(JSON.parse(text) as unknown)) {
        expect([...organizationFields, "organizations", "code"]).toContain(key);
    }
};

test.describe("what the api answers about an organization", () => {
    for (const [status, reason] of [
        ["ready", null],
        ["failed", "timeout"],
        ["deleting", null],
        ["deletion failed", "timeout"],
    ] as const) {
        test(`holds only the organization's own fields, its status and a closed reason code, and nothing about Azure, when it is ${status}`, async ({
            request,
        }) => {
            const organization = await createOrganization(request);
            await leaveAsProvisioner(organization.slug, status, reason);

            const one = await request.get(`/api/organizations/${organization.slug}`);
            const body = await decodeBody(ListedOrganization, one);
            const all = await request.get("/api/organizations");

            expect(one.status()).toBe(200);
            expect(Object.keys(body).toSorted()).toEqual(
                reason === null ? ["name", "slug", "status"] : ["failureReason", "name", "slug", "status"],
            );
            expect(body.status).toBe(status);
            await expectNoCloudDetail(one);
            expect(all.status()).toBe(200);
            await expectNoCloudDetail(all);
        });
    }

    test("holds only a closed code, and nothing about Azure, in every error body about an organization", async ({
        request,
    }) => {
        const preparing = await createOrganization(request);
        const withProject = await createReadyOrganization(request);
        await createProject(request, withProject.slug, freshName("Kept"));
        await leaveAsProvisioner(withProject.slug, "ready", null);

        const refused = [
            await request.delete(`/api/organizations/${preparing.slug}`),
            await request.delete(`/api/organizations/${withProject.slug}`),
            await request.delete(`/api/organizations/${freshName("Nobody").toLowerCase()}`),
            await request.get(`/api/organizations/${freshName("Nobody").toLowerCase()}`),
            await request.post("/api/organizations", { data: { name: preparing.name } }),
        ];

        for (const response of refused) {
            expect(response.status()).toBeGreaterThanOrEqual(400);
            await expectNoCloudDetail(response);
            expect(Object.keys(JSON.parse(await response.text()) as object)).toEqual(["code"]);
        }
    });
});
