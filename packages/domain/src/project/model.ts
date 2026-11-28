import { Effect, Schema } from "effect";
import { CodeHostConnection } from "../code-host/model";
import { nameRules, OrganizationId, slugRules } from "../organization/model";

/** @definition A Project id is the identifier of one project; it is not an organization's or a user's id. */
export const ProjectId = Schema.String.check(Schema.isUUID(7)).pipe(Schema.brand("ProjectId"));

/**
 * @definition What a person calls a project inside their organization, one to twenty letters, digits or spaces, unique
 * ignoring case and never changed; it is not an id.
 */
export const ProjectName = Schema.String.pipe(
    Schema.decode(nameRules.composed),
    Schema.check(...nameRules.checks),
    Schema.brand("ProjectName"),
);

/**
 * @definition A Project slug is the short address name of a project, unique within its organization and never changed;
 * it is not the project's name or identifier.
 */
export const ProjectSlug = Schema.String.check(slugRules).pipe(Schema.brand("ProjectSlug"));

/**
 * @definition A Project status is where a project stands: needs setup, configured, deleting or deletion failed; a
 * project needs setup until its code host is connected, which only a person can do, and is configured once it is; one deleting or whose deletion failed takes no change; it is not whether the work has been verified.
 */
export const ProjectStatus = Schema.Literals(["needs setup", "configured", "deleting", "deletion failed"]);

/**
 * @definition A Project deletion is how far the removal of a project has come, deleting while removal is under way or
 * deletion failed once it gave up, with the number of the attempt, which a retry raises; it is kept with the project
 * because a project being deleted stays until its key is gone, and it is not the project's status.
 */
export const ProjectDeletion = Schema.Struct({
    state: Schema.Literals(["deleting", "deletion failed"]),
    attempt: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
});

/** @definition A project is one product an organization wants analysed, with a name and a code host; it is not a code repository. */
export class Project extends Schema.Class<Project>("repo-sandbox/domain/project/model/Project")(
    Schema.Struct({
        id: ProjectId,
        organizationId: OrganizationId,
        name: ProjectName,
        slug: ProjectSlug,
        codeHost: CodeHostConnection,
        // Null until a deletion starts; a project written before deletions were kept has none.
        deletion: Schema.NullOr(ProjectDeletion).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
        createdAt: Schema.Date,
    }),
) {}

/**
 * @definition Working out a project's status is reading it every time it is asked: the kept deletion state when a
 * deletion has started, which wins over the rest, otherwise configured once the code host connection is made and
 * needing setup otherwise, also while the ids are kept and the connection is not.
 * @param project the project, or anything that holds its code host connection and its deletion
 * @returns the project's status
 */
export const projectStatusOf = ({
    codeHost,
    deletion,
}: Pick<Project, "codeHost" | "deletion">): typeof ProjectStatus.Type =>
    deletion !== null ? deletion.state : codeHost.connectedAt === null ? "needs setup" : "configured";
