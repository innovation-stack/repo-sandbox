import { sql } from "drizzle-orm";
import { check, foreignKey, primaryKey, snakeCase, text, uuid } from "drizzle-orm/pg-core";
import { organizations } from "../../organization/schema/organizations";
import { runs } from "./runs";

/**
 * The repositories a run was made with, by full name: a copy of the project's chosen set taken in the transaction that
 * makes the run, so a later change of the project's choice never reaches it. The run and the repository are the key.
 * The run's organization is part of the reference, so a row can never name a run of another organization, and a row goes
 * with its run. It has no reference to the project's own set, which is why that set can change freely. A full name is
 * customer data: it is read and written here and never logged.
 */
export const runRepositories = snakeCase.table(
    "run_repositories",
    {
        organizationId: uuid()
            .notNull()
            .references(() => organizations.id),
        runId: uuid().notNull(),
        repository: text().notNull(),
    },
    (table) => [
        primaryKey({ columns: [table.runId, table.repository] }),
        foreignKey({
            columns: [table.organizationId, table.runId],
            foreignColumns: [runs.organizationId, runs.id],
            name: "run_repositories_organization_id_run_id_fkey",
        }).onDelete("cascade"),
        // Mirror the domain's Repository: a repository's full name is not empty.
        check("run_repositories_repository_valid", sql`char_length(${table.repository}) >= 1`),
    ],
);
