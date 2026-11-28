import { FailureReason, OrganizationStatus, Placement } from "@repo-sandbox/domain/organization/model";
import { sql } from "drizzle-orm";
import { check, snakeCase, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { listed } from "../../client/listed";

/** The unique index that makes an organization's name belong to one organization, whatever its case. */
export const nameIndex = "organizations_lower_name_key";

/** The unique index that makes an organization's address name belong to one organization, ever. */
export const slugIndex = "organizations_slug_key";

/**
 * A migrated database holds no organization.
 *
 * The placement and status columns default to what an organization made before they existed has: the cloud and region
 * of the one development vault, and ready. They are frozen values of the stored shape, not the default placement
 * of a new organization, which the domain holds; the repository always writes every one. The region is any text the
 * cloud accepts, so no list of regions is kept here.
 */
export const organizations = snakeCase.table(
    "organizations",
    {
        id: uuid().primaryKey(),
        name: text().notNull(),
        slug: text().notNull(),
        placementCloud: text({ enum: Placement.fields.cloud.literals })
            .notNull()
            .default(sql`'azure'`),
        placementRegion: text()
            .notNull()
            .default(sql`'swedencentral'`),
        status: text({ enum: OrganizationStatus.literals })
            .notNull()
            .default(sql`'ready'`),
        failureReason: text({ enum: FailureReason.literals }),
        createdAt: timestamp({ withTimezone: true }).notNull(),
    },
    (table) => [
        uniqueIndex(nameIndex).on(sql`lower(${table.name})`),
        uniqueIndex(slugIndex).on(table.slug),
        // Mirrors the domain's OrganizationName, as `projects_name_valid` mirrors ProjectName.
        check(
            "organizations_name_valid",
            sql`${table.name} = btrim(${table.name}) and ${table.name} = normalize(${table.name}, NFC) and char_length(${table.name}) between 1 and 20 and ${table.name} !~ '[\\x01-\\x1f\\x7f-\\x9f]'`,
        ),
        check("organizations_slug_valid", sql`${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
        // Mirror the domain's closed sets: the placement's cloud, the statuses and the failure reasons.
        check(
            "organizations_placement_cloud_known",
            sql`${table.placementCloud} in (${listed(Placement.fields.cloud.literals)})`,
        ),
        check("organizations_status_known", sql`${table.status} in (${listed(OrganizationStatus.literals)})`),
        check("organizations_failure_reason_known", sql`${table.failureReason} in (${listed(FailureReason.literals)})`),
        // Mirrors the domain: only an organization that failed, or whose deletion failed, has a reason, and each has one.
        check(
            "organizations_failure_reason_iff_failed",
            sql`(${table.status} in ('failed', 'deletion failed')) = (${table.failureReason} is not null)`,
        ),
    ],
);
