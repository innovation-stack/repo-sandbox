import { ActionName, RunFailureReason, RunState } from "@repo-sandbox/domain/run/model";
import { sql } from "drizzle-orm";
import { check, foreignKey, snakeCase, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { listed } from "../../client/listed";
import { organizations } from "../../organization/schema/organizations";
import { projects } from "../../project/schema/projects";

/** The unique constraint that makes a request key name one run of a project. */
export const requestKeyIndex = "runs_organization_id_project_id_request_key_key";

/**
 * One row per request: the run a request key names on a project, with its action, its state and, once failed, its reason. The
 * project's organization is part of the reference, so a run can never name a project of another organization, and a
 * run goes with its project. `(organization_id, id)` is unique so a run's state changes point at the run and its
 * organization together. The request key is the caller's: it is read and written here and never logged.
 */
export const runs = snakeCase.table(
    "runs",
    {
        id: uuid().primaryKey(),
        organizationId: uuid()
            .notNull()
            .references(() => organizations.id),
        projectId: uuid().notNull(),
        requestKey: text().notNull(),
        // The action the run performs, one of the closed set. Runs made before actions existed performed no action, so
        // they hold the first one, which every run so far could only have been made for.
        action: text({ enum: ActionName.literals }).notNull().default("hello"),
        state: text({ enum: RunState.literals }).notNull(),
        failureReason: text({ enum: RunFailureReason.literals }),
        // The id of the disk image the run boots from, recorded once when its sandbox is about to be made and never changed.
        diskImageId: text(),
        createdAt: timestamp({ withTimezone: true }).notNull(),
    },
    (table) => [
        unique(requestKeyIndex).on(table.organizationId, table.projectId, table.requestKey),
        unique("runs_organization_id_id_key").on(table.organizationId, table.id),
        foreignKey({
            columns: [table.organizationId, table.projectId],
            foreignColumns: [projects.organizationId, projects.id],
            name: "runs_organization_id_project_id_fkey",
        }).onDelete("cascade"),
        // Mirror the domain: a request key's shape, the states and the run failure reasons.
        check("runs_request_key_valid", sql`${table.requestKey} ~ '^[!-~]{1,128}$'`),
        check("runs_action_known", sql`${table.action} in (${listed(ActionName.literals)})`),
        check("runs_state_known", sql`${table.state} in (${listed(RunState.literals)})`),
        check("runs_failure_reason_known", sql`${table.failureReason} in (${listed(RunFailureReason.literals)})`),
        // Mirrors the domain's DiskImage id: letters, digits and dashes, at most 63.
        check("runs_disk_image_id_valid", sql`${table.diskImageId} ~ '^[A-Za-z0-9-]{1,63}$'`),
        // Mirrors the domain: only a failed run has a reason, and every failed run has one.
        check(
            "runs_failure_reason_iff_failed",
            sql`(${table.state} = 'failed') = (${table.failureReason} is not null)`,
        ),
    ],
);
