import { StageName } from "@repo-sandbox/domain/run/model";
import { sql } from "drizzle-orm";
import { check, foreignKey, primaryKey, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { listed } from "../../client/listed";
import { organizations } from "../../organization/schema/organizations";
import { runs } from "./runs";

/**
 * One row per stage a run has finished, written in the transaction that moves the run to stage done: the stage's name
 * and when it ended. It holds names and times, never what the stage produced, which stays in the run's sandbox and is
 * read from it when asked. The run's organization is part of the reference, so a row can never name a run of another
 * organization, and a row goes with its run.
 */
export const runStages = snakeCase.table(
    "run_stages",
    {
        organizationId: uuid()
            .notNull()
            .references(() => organizations.id),
        runId: uuid().notNull(),
        stage: text({ enum: StageName.literals }).notNull(),
        finishedAt: timestamp({ withTimezone: true }).notNull(),
    },
    (table) => [
        // A stage ends once, so recording it again is the same row.
        primaryKey({ columns: [table.runId, table.stage] }),
        foreignKey({
            columns: [table.organizationId, table.runId],
            foreignColumns: [runs.organizationId, runs.id],
            name: "run_stages_organization_id_run_id_fkey",
        }).onDelete("cascade"),
        check("run_stages_stage_known", sql`${table.stage} in (${listed(StageName.literals)})`),
    ],
);
