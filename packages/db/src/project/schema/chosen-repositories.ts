import { sql } from "drizzle-orm";
import { check, foreignKey, primaryKey, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { organizations } from "../../organization/schema/organizations";
import { projects } from "./projects";

/**
 * The repositories a project has chosen to analyse, by full name and no branch, so a repository stays chosen when its
 * default branch changes. The project and the repository are the key, so saving a repository again keeps one row. The
 * project's organization is part of the reference, so a row can never name a project of another organization, and a row
 * goes with its project. The exclusions of a repository are rows of their own, removed with the repository by the
 * repository that saves the set. A full name is customer data: it is read and written here and never logged.
 */
export const chosenRepositories = snakeCase.table(
    "chosen_repositories",
    {
        organizationId: uuid()
            .notNull()
            .references(() => organizations.id),
        projectId: uuid().notNull(),
        repository: text().notNull(),
        createdAt: timestamp({ withTimezone: true }).notNull(),
    },
    (table) => [
        primaryKey({ columns: [table.projectId, table.repository] }),
        foreignKey({
            columns: [table.organizationId, table.projectId],
            foreignColumns: [projects.organizationId, projects.id],
            name: "chosen_repositories_organization_id_project_id_fkey",
        }).onDelete("cascade"),
        // Mirror the domain's Repository: a repository's full name is not empty.
        check("chosen_repositories_repository_valid", sql`char_length(${table.repository}) >= 1`),
    ],
);
