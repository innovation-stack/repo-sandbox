import { defineRelations } from "drizzle-orm";
import { auditLogEntries } from "../audit-log/schema/audit-log";
import { cloudResources } from "../organization/schema/cloud-resources";
import { organizationConfigurations } from "../organization/schema/organization-configurations";
import { organizations } from "../organization/schema/organizations";
import { chosenRepositories } from "../project/schema/chosen-repositories";
import { exclusions } from "../project/schema/exclusions";
import { projects } from "../project/schema/projects";
import { diskImages } from "../release/schema/disk-images";
import { releases } from "../release/schema/releases";
import { runRepositories } from "../run/schema/run-repositories";
import { runStages } from "../run/schema/run-stages";
import { runStateChanges } from "../run/schema/run-state-changes";
import { runs } from "../run/schema/runs";
import { users } from "../user/schema/users";

/** Every table, for drizzle-kit and the relational query builder. */
export const tables = {
    organizations,
    organizationConfigurations,
    cloudResources,
    users,
    projects,
    auditLogEntries,
    chosenRepositories,
    exclusions,
    releases,
    diskImages,
    runs,
    runRepositories,
    runStages,
    runStateChanges,
};

/** How the tables relate; `Db` is built with these. */
export const relations = defineRelations(tables, () => ({}));
