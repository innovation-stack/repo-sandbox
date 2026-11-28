import { sql } from "drizzle-orm";
import { check, snakeCase, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organizations } from "../../organization/schema/organizations";

/**
 * The unique index that makes an email belong to one user of its organization. A user goes with its organization, so
 * deleting an organization removes its users in the same statement.
 */
export const emailIndex = "users_organization_id_email_key";

export const users = snakeCase.table(
    "users",
    {
        id: uuid().primaryKey(),
        organizationId: uuid()
            .notNull()
            .references(() => organizations.id, { onDelete: "cascade" }),
        displayName: text().notNull(),
        email: text(),
        createdAt: timestamp({ withTimezone: true }).notNull(),
    },
    (table) => [
        uniqueIndex(emailIndex)
            .on(table.organizationId, table.email)
            .where(sql`${table.email} is not null`),
        // Mirror the domain's UserDisplayName and Email, which decoding has already trimmed, normalised and lower-cased.
        check(
            "users_display_name_valid",
            sql`${table.displayName} = btrim(${table.displayName}) and ${table.displayName} = normalize(${table.displayName}, NFC) and char_length(${table.displayName}) between 1 and 80 and ${table.displayName} !~ '[\\x01-\\x1f\\x7f-\\x9f]'`,
        ),
        check(
            "users_email_valid",
            sql`${table.email} is null or (${table.email} = lower(btrim(${table.email})) and char_length(${table.email}) <= 254 and ${table.email} ~ '^[^@[:space:]]+@[^@[:space:]]+$')`,
        ),
    ],
);
