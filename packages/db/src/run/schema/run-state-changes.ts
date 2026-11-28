import { RunFailureReason, RunState } from "@repo-sandbox/domain/run/model";
import { sql } from "drizzle-orm";
import { check, foreignKey, index, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { listed } from "../../client/listed";
import { organizations } from "../../organization/schema/organizations";
import { runs } from "./runs";

/**
 * One row per change of a run's state, written in the transaction that changes it: the state it left, none only for the
 * first row, the state it entered, when, and a failure's reason. Its rows hold ids and closed words, never free text,
 * and go with their run.
 */
export const runStateChanges = snakeCase.table(
    "run_state_changes",
    {
        // A version 7 id, so ordering by it is ordering by time.
        id: uuid().primaryKey(),
        organizationId: uuid()
            .notNull()
            .references(() => organizations.id),
        runId: uuid().notNull(),
        leftState: text({ enum: RunState.literals }),
        enteredState: text({ enum: RunState.literals }).notNull(),
        failureReason: text({ enum: RunFailureReason.literals }),
        occurredAt: timestamp({ withTimezone: true }).notNull(),
    },
    (table) => [
        foreignKey({
            columns: [table.organizationId, table.runId],
            foreignColumns: [runs.organizationId, runs.id],
            name: "run_state_changes_organization_id_run_id_fkey",
        }).onDelete("cascade"),
        // A run's changes are a range of this index, in the order they happened.
        index("run_state_changes_run_id_id_idx").on(table.runId, table.id),
        check("run_state_changes_left_state_known", sql`${table.leftState} in (${listed(RunState.literals)})`),
        check("run_state_changes_entered_state_known", sql`${table.enteredState} in (${listed(RunState.literals)})`),
        check(
            "run_state_changes_failure_reason_known",
            sql`${table.failureReason} in (${listed(RunFailureReason.literals)})`,
        ),
        // Mirror the domain: only a change into failed has a reason, and every one has one; only the first change, into
        // requested, has no state it left.
        check(
            "run_state_changes_failure_reason_iff_failed",
            sql`(${table.enteredState} = 'failed') = (${table.failureReason} is not null)`,
        ),
        check(
            "run_state_changes_first_enters_requested",
            sql`(${table.leftState} is null) = (${table.enteredState} = 'requested')`,
        ),
    ],
);
