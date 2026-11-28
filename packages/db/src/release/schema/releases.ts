import { sql } from "drizzle-orm";
import { check, snakeCase, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/** The unique index that gives a version to one release. */
export const versionIndex = "releases_version_key";

/**
 * Every published release: its version, the digest its image is pulled by and when it was built, and nothing else, so a
 * row holds no key, token or customer data. A release is the deployment's, the same for every organization, so the
 * table has no organization column.
 */
export const releases = snakeCase.table(
    "releases",
    {
        id: uuid().primaryKey(),
        version: text().notNull(),
        digest: text().notNull(),
        builtAt: timestamp({ withTimezone: true }).notNull(),
    },
    (table) => [
        uniqueIndex(versionIndex).on(table.version),
        // Mirror the domain's Release.
        check("releases_version_valid", sql`${table.version} ~ '^[0-9]{4}[.][0-9]{2}[.][0-9]{2}-[0-9a-f]{7}$'`),
        check("releases_digest_valid", sql`${table.digest} ~ '^sha256:[0-9a-f]{64}$'`),
    ],
);
