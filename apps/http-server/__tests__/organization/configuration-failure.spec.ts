import { ListedOrganization } from "@repo-sandbox/http-api/organization/group";
import { expect, test } from "@playwright/test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createOrganization } from "../support/create";
import { decodeBody } from "../support/decode";

const run = promisify(execFile);

/** Fails an organization with a reason through the database the run uses, as the provisioner would. */
const failWith = async (slug: string, reason: string) => {
    const script = [
        "const sql = new Bun.SQL(process.env.DATABASE_URL);",
        "const [slug, reason] = process.argv.slice(1);",
        "const rows = await sql`update organizations set status = 'failed', failure_reason = ${reason} where slug = ${slug} returning id`;",
        "await sql.close();",
        "process.exit(rows.length === 1 ? 0 : 1);",
    ].join("\n");
    await run("bun", ["--no-env-file", "-e", script, slug, reason]);
};

test.describe("an organization that failed because of its configuration", () => {
    for (const reason of ["configuration missing", "configuration unreadable"]) {
        test(`is answered with the stable reason and no text of its own: ${reason}`, async ({ request }) => {
            const organization = await createOrganization(request);
            await failWith(organization.slug, reason);

            const response = await request.get(`/api/organizations/${organization.slug}`);
            const body = await decodeBody(ListedOrganization, response);

            expect(response.status()).toBe(200);
            expect(body.status).toBe("failed");
            expect(body.failureReason).toBe(reason);
            expect(Object.keys(body).toSorted()).toEqual(["failureReason", "name", "slug", "status"]);
        });
    }
});
