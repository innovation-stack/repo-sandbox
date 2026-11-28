import { sql } from "drizzle-orm";
import { check, primaryKey, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { organizations } from "../../organization/schema/organizations";
import { releases } from "./releases";

/**
 * The disk image an organization holds of each release: its id in the organization's sandbox group, the organization
 * and the release's version being the key, so an organization holds at most one for a release and recording one again
 * keeps the first. A row holds no key, token or customer data. It goes with the organization, when its removal ends.
 */
export const diskImages = snakeCase.table(
    "disk_images",
    {
        organizationId: uuid()
            .notNull()
            .references(() => organizations.id, { onDelete: "cascade" }),
        releaseVersion: text()
            .notNull()
            .references(() => releases.version),
        diskImageId: text().notNull(),
        createdAt: timestamp({ withTimezone: true }).notNull(),
    },
    (table) => [
        primaryKey({ columns: [table.organizationId, table.releaseVersion] }),
        // Mirrors the domain's DiskImage id: letters, digits and dashes, at most 63.
        check("disk_images_disk_image_id_valid", sql`${table.diskImageId} ~ '^[A-Za-z0-9-]{1,63}$'`),
    ],
);
