import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/**
 * Moves an organization to ready, failed, deleting or deletion failed through the database the acceptance run already uses, as the provisioner
 * would, because no provisioner is part of this run and no organization of it is ever ready.
 * @param slug the organization's address name
 * @param status the status to give it
 */
export const moveOrganizationTo = async (slug: string, status: "ready" | "failed" | "deleting" | "deletion failed") => {
    const script = [
        "const sql = new Bun.SQL(process.env.DATABASE_URL);",
        "const [slug, status] = process.argv.slice(1);",
        'const reason = status === "failed" || status === "deletion failed" ? "unknown" : null;',
        "const rows = await sql`update organizations set status = ${status}, failure_reason = ${reason} where slug = ${slug} returning id`;",
        "await sql.close();",
        "process.exit(rows.length === 1 ? 0 : 1);",
    ].join("\n");
    await run("bun", ["--no-env-file", "-e", script, slug, status]);
};
