import { sql } from "drizzle-orm";
import { check, foreignKey, primaryKey, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { organizations } from "../../organization/schema/organizations";
import { projects } from "./projects";

/**
 * The paths a project has excluded, by repository: the repository's full name and no branch, so an exclusion follows the
 * repository when its default branch changes. The project, the repository and the path are the key, so setting a path
 * again keeps one row. The project's organization is part of the reference, so a row can never name a project of another
 * organization, and a row goes with its project. The path is customer data: it is read and written here and never
 * logged.
 */
export const exclusions = snakeCase.table(
    "exclusions",
    {
        organizationId: uuid()
            .notNull()
            .references(() => organizations.id),
        projectId: uuid().notNull(),
        repository: text().notNull(),
        path: text().notNull(),
        createdAt: timestamp({ withTimezone: true }).notNull(),
    },
    (table) => [
        primaryKey({ columns: [table.projectId, table.repository, table.path] }),
        foreignKey({
            columns: [table.organizationId, table.projectId],
            foreignColumns: [projects.organizationId, projects.id],
            name: "exclusions_organization_id_project_id_fkey",
        }).onDelete("cascade"),
        // Mirror the domain's Exclusion: a repository's full name is not empty, a path is names joined by single slashes.
        check("exclusions_repository_valid", sql`char_length(${table.repository}) >= 1`),
        check(
            "exclusions_path_valid",
            sql`char_length(${table.path}) between 1 and 4096 and ${table.path} !~ '[\\x01-\\x1f\\x7f]' and ${table.path} !~ '(^|/)(\\.{0,2})(/|$)'`,
        ),
    ],
);
