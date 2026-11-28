import { AuditLogKind, AuditLogReason } from "@repo-sandbox/domain/audit-log/model";
import { sql } from "drizzle-orm";
import { check, index, integer, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { listed } from "../../client/listed";

/**
 * Append-only: a later migration makes the database itself refuse to change or remove a row. Its rows hold ids, closed
 * words and counts, never free text.
 */
export const auditLogEntries = snakeCase.table(
    "audit_log_entries",
    {
        // A version 7 id, so ordering by it is ordering by time.
        id: uuid().primaryKey(),
        // No reference: an entry outlives the organization it names, which a delete removes, and the database refuses to
        // change or remove an entry.
        organizationId: uuid().notNull(),
        // No reference: an entry outlives the project it names, which a delete removes.
        projectId: uuid(),
        kind: text({ enum: AuditLogKind.literals }).notNull(),
        attempt: integer().notNull(),
        reason: text({ enum: AuditLogReason.literals }),
        occurredAt: timestamp({ withTimezone: true }).notNull(),
    },
    (table) => [
        // A page of an organization's log is a range of this index, read backwards.
        index("audit_log_entries_organization_id_id_idx").on(table.organizationId, table.id),
        check("audit_log_entries_kind_known", sql`${table.kind} in (${listed(AuditLogKind.literals)})`),
        check("audit_log_entries_reason_known", sql`${table.reason} in (${listed(AuditLogReason.literals)})`),
        check("audit_log_entries_attempt_counted", sql`${table.attempt} >= 1`),
        // Mirrors the domain: only a failure has a reason, and every failure has one.
        check(
            "audit_log_entries_reason_iff_failed",
            sql`(${table.kind} in ('preparation failed', 'deletion failed')) = (${table.reason} is not null)`,
        ),
    ],
);
