import { Schema } from "effect";
import { ORGANIZATION_HAS_PROJECTS, ORGANIZATION_PREPARING } from "../middleware/error-codes";

/** What `DELETE /api/organizations/{organization}` answers with 409 for an organization that has projects: its code and nothing a person would read. */
export class OrganizationHasProjectsBody extends Schema.Class<OrganizationHasProjectsBody>(
    "repo-sandbox/http-api/groups/organization/OrganizationHasProjectsBody",
)(
    Schema.Struct({
        code: Schema.Literal(ORGANIZATION_HAS_PROJECTS).annotate({
            description:
                "Always `ORGANIZATION_HAS_PROJECTS`: the organization still has a project, whatever its status, and each is deleted first.",
        }),
    }).annotate({ description: "The refusal to delete an organization that has projects, with its code." }),
) {}

/** What `DELETE /api/organizations/{organization}` answers with 409 for an organization that is preparing: its code and nothing a person would read. */
export class OrganizationPreparingBody extends Schema.Class<OrganizationPreparingBody>(
    "repo-sandbox/http-api/groups/organization/OrganizationPreparingBody",
)(
    Schema.Struct({
        code: Schema.Literal(ORGANIZATION_PREPARING).annotate({
            description:
                "Always `ORGANIZATION_PREPARING`: the organization's resources are still being prepared, so it is deleted once it is ready or has failed.",
        }),
    }).annotate({ description: "The refusal to delete an organization that is still preparing, with its code." }),
) {}
