import { configurationCeilings } from "@repo-sandbox/domain/organization/model";
import { sql } from "drizzle-orm";
import { check, integer, snakeCase, uuid } from "drizzle-orm/pg-core";
import { organizations } from "./organizations";

/**
 * An organization's configuration: the one place its numbers are kept, each with its unit in the column's name.
 *
 * The organization is the key, so it has at most one, and it goes with the organization. The defaults are the values
 * every organization starts with and the migration gave every organization that existed; the repository writes none of
 * them. A column is refused when it is zero, negative or above the ceiling the domain states, so a number beyond what
 * the platform allows cannot be stored. Nothing in the product edits a row: a migration does.
 */
export const organizationConfigurations = snakeCase.table(
    "organization_configurations",
    {
        organizationId: uuid()
            .primaryKey()
            .references(() => organizations.id, { onDelete: "cascade" }),
        sandboxCpuCores: integer().notNull().default(2),
        sandboxMemoryGib: integer().notNull().default(4),
        sandboxDiskGib: integer().notNull().default(20),
    },
    (table) => [
        check(
            "organization_configurations_sandbox_cpu_cores_valid",
            sql`${table.sandboxCpuCores} between 1 and ${sql.raw(String(configurationCeilings.sandboxCpuCores))}`,
        ),
        check(
            "organization_configurations_sandbox_memory_gib_valid",
            sql`${table.sandboxMemoryGib} between 1 and ${sql.raw(String(configurationCeilings.sandboxMemoryGib))}`,
        ),
        check(
            "organization_configurations_sandbox_disk_gib_valid",
            sql`${table.sandboxDiskGib} between 1 and ${sql.raw(String(configurationCeilings.sandboxDiskGib))}`,
        ),
    ],
);
