import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/**
 * Saves repositories into the set a project analyses through the database the acceptance run already uses, because no
 * screen chooses repositories yet and no code host answers in this run; the server refuses an exclusion in a
 * repository the project has not chosen.
 * @param organization the organization's address name
 * @param project the project's address name
 * @param repositories the full names of the repositories to save as chosen
 */
export const chooseRepositories = async (organization: string, project: string, repositories: readonly string[]) => {
    const script = [
        "const sql = new Bun.SQL(process.env.DATABASE_URL);",
        "const [organization, project, ...repositories] = process.argv.slice(1);",
        "for (const repository of repositories) {",
        "    await sql`insert into chosen_repositories (organization_id, project_id, repository, created_at)",
        "        select o.id, p.id, ${repository}, now() from organizations o join projects p on p.organization_id = o.id",
        "        where o.slug = ${organization} and p.slug = ${project} on conflict do nothing`;",
        "}",
        "await sql.close();",
    ].join("\n");
    await run("bun", ["--no-env-file", "-e", script, organization, project, ...repositories]);
};
