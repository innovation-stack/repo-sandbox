import { CloudResource } from "@repo-sandbox/domain/organization/model";
import { sql } from "drizzle-orm";
import { check, primaryKey, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { listed } from "../../client/listed";

/**
 * The organization and the kind are the key, so an organization holds at most one cloud resource of each kind and
 * recording one again keeps the first. The address is where the resource can be reached, never a secret: a file store's is
 * its storage account's id, never a key, a connection string or any content. The organization
 * has no reference: the repository removes an organization's resources and its record in one transaction, and only once
 * the cloud has confirmed they are gone, so a record never outlives its resources.
 */
export const cloudResources = snakeCase.table(
    "cloud_resources",
    {
        organizationId: uuid().notNull(),
        kind: text({ enum: CloudResource.fields.kind.literals }).notNull(),
        address: text().notNull(),
        createdAt: timestamp({ withTimezone: true }).notNull(),
    },
    (table) => [
        primaryKey({ columns: [table.organizationId, table.kind] }),
        check("cloud_resources_kind_known", sql`${table.kind} in (${listed(CloudResource.fields.kind.literals)})`),
        // Mirrors the domain's CloudResource address: trimmed and not empty.
        check(
            "cloud_resources_address_valid",
            sql`${table.address} = btrim(${table.address}) and ${table.address} <> ''`,
        ),
    ],
);
