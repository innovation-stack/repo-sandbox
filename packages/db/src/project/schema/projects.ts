import { sql } from "drizzle-orm";
import { check, index, integer, snakeCase, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organizations } from "../../organization/schema/organizations";

/** The unique index that makes a project's name belong to one project of its organization. Its name predates its statuses. */
export const activeNameIndex = "projects_organization_id_lower_name_active_key";

/** The unique index that makes a project's address name belong to one project of its organization, ever. */
export const slugIndex = "projects_organization_id_slug_key";

/** `(organization_id, id)` is unique so a later table can point at a project and its organization together. */
export const projects = snakeCase.table(
    "projects",
    {
        id: uuid().primaryKey(),
        organizationId: uuid()
            .notNull()
            .references(() => organizations.id),
        name: text().notNull(),
        // The address name, set when the project is made and never changed.
        slug: text().notNull(),
        // The partly or fully made code host connection: the two ids the person enters, and when it was made. The private
        // key is never a column: it lives in the organization's secret store.
        codeHostAppId: text(),
        codeHostInstallationId: text(),
        codeHostConnectedAt: timestamp({ withTimezone: true }),
        // Where a deletion stands, kept because a project being deleted stays until its key is gone: both null until a
        // deletion starts, then the state and the number of the attempt, which a retry raises.
        deletionState: text({ enum: ["deleting", "deletion failed"] }),
        deletionAttempt: integer(),
        createdAt: timestamp({ withTimezone: true }).notNull(),
    },
    (table) => [
        unique("projects_organization_id_id_key").on(table.organizationId, table.id),
        uniqueIndex(activeNameIndex).on(table.organizationId, sql`lower(${table.name})`),
        uniqueIndex(slugIndex).on(table.organizationId, table.slug),
        check("projects_slug_valid", sql`${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
        // Mirrors the domain's ProjectName; its letters-and-digits rule has no portable Postgres form.
        check(
            "projects_name_valid",
            sql`${table.name} = btrim(${table.name}) and ${table.name} = normalize(${table.name}, NFC) and char_length(${table.name}) between 1 and 20 and ${table.name} !~ '[\\x01-\\x1f\\x7f-\\x9f]'`,
        ),
        // Mirrors the domain's code host ids: digits only.
        check("projects_code_host_app_id_valid", sql`${table.codeHostAppId} ~ '^[0-9]{1,20}$'`),
        check("projects_code_host_installation_id_valid", sql`${table.codeHostInstallationId} ~ '^[0-9]{1,20}$'`),
        // Mirrors the domain: a connection is made only once both ids are kept.
        check(
            "projects_code_host_connected_has_ids",
            sql`${table.codeHostConnectedAt} is null or (${table.codeHostAppId} is not null and ${table.codeHostInstallationId} is not null)`,
        ),
        // Mirrors the domain: a deletion has a state and an attempt of one or more, or neither.
        check(
            "projects_deletion_kept_whole",
            sql`(${table.deletionState} is null and ${table.deletionAttempt} is null) or (${table.deletionState} in ('deleting', 'deletion failed') and ${table.deletionAttempt} >= 1)`,
        ),
        // The restart of the server finds the removals under way through this index, which holds only them.
        index("projects_deleting_idx")
            .on(table.id)
            .where(sql`${table.deletionState} = 'deleting'`),
    ],
);
