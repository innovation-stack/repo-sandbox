import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/**
 * Keeps an exclusion in a repository the project has not chosen, through the database the acceptance run already uses,
 * as the server of the release before the chosen set wrote it while the migration rolled out: the endpoint refuses it now.
 * @param organization the organization's address name
 * @param project the project's address name
 * @param repository the full name of the repository the project has not chosen
 * @param path the excluded path
 */
export const keepOrphanExclusion = async (organization: string, project: string, repository: string, path: string) => {
    const script = [
        "const sql = new Bun.SQL(process.env.DATABASE_URL);",
        "const [organization, project, repository, path] = process.argv.slice(1);",
        "const rows = await sql`insert into exclusions (organization_id, project_id, repository, path, created_at)",
        "    select o.id, p.id, ${repository}, ${path}, now() from organizations o join projects p on p.organization_id = o.id",
        "    where o.slug = ${organization} and p.slug = ${project} returning 1`;",
        "await sql.close();",
        "process.exit(rows.length === 1 ? 0 : 1);",
    ].join("\n");
    await run("bun", ["--no-env-file", "-e", script, organization, project, repository, path]);
};
