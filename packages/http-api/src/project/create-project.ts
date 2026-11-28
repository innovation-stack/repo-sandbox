import { ProjectName } from "@repo-sandbox/domain/project/model";
import { Schema } from "effect";
import {
    CREATE_PROJECT_ORGANIZATION_DELETING,
    CREATE_PROJECT_ORGANIZATION_PREPARING,
    PROJECT_NAME_NEEDS_LETTERS_OR_DIGITS,
    PROJECT_NAME_TAKEN,
} from "../middleware/error-codes";

/** What `POST /api/organizations/{organization}/projects` takes: the name alone. */
export const CreateProjectPayload = Schema.Struct({
    name: ProjectName.pipe(
        Schema.annotateEncoded({
            description: "What people will call the project: 1 to 20 letters, digits and spaces, unique ignoring case.",
        }),
    ),
});

/** What `POST /api/organizations/{organization}/projects` answers with 409: the code of the refusal and nothing a person would read. */
export class ProjectNameTakenBody extends Schema.Class<ProjectNameTakenBody>(
    "repo-sandbox/http-api/groups/project/ProjectNameTakenBody",
)(
    Schema.Struct({
        code: Schema.Literal(PROJECT_NAME_TAKEN).annotate({
            description: "Always `PROJECT_NAME_TAKEN`: a project of the organization already has the name.",
        }),
    }).annotate({ description: "The refusal of a name another project of the organization has, with its code." }),
) {}

/** What `POST /api/organizations/{organization}/projects` answers with 422: the code of the refusal and nothing a person would read. */
export class ProjectNameNeedsLettersOrDigitsBody extends Schema.Class<ProjectNameNeedsLettersOrDigitsBody>(
    "repo-sandbox/http-api/groups/project/ProjectNameNeedsLettersOrDigitsBody",
)(
    Schema.Struct({
        code: Schema.Literal(PROJECT_NAME_NEEDS_LETTERS_OR_DIGITS).annotate({
            description:
                "Always `PROJECT_NAME_NEEDS_LETTERS_OR_DIGITS`: the name has no letter or digit of the Latin alphabet, so no address name can be made from it.",
        }),
    }).annotate({ description: "The refusal of a name that makes no address name, with its code." }),
) {}

/** What `POST /api/organizations/{organization}/projects` answers with 409 while the organization is preparing: the code and nothing a person would read. */
export class CreateProjectOrganizationPreparingBody extends Schema.Class<CreateProjectOrganizationPreparingBody>(
    "repo-sandbox/http-api/groups/project/CreateProjectOrganizationPreparingBody",
)(
    Schema.Struct({
        code: Schema.Literal(CREATE_PROJECT_ORGANIZATION_PREPARING).annotate({
            description:
                "Always `CREATE_PROJECT_ORGANIZATION_PREPARING`: the organization is still being prepared, so it takes projects once it is ready or has failed.",
        }),
    }).annotate({ description: "The refusal of a project in an organization still preparing, with its code." }),
) {}

/** What `POST /api/organizations/{organization}/projects` answers with 409 once the organization's removal has started or failed: the code and nothing a person would read. */
export class CreateProjectOrganizationDeletingBody extends Schema.Class<CreateProjectOrganizationDeletingBody>(
    "repo-sandbox/http-api/groups/project/CreateProjectOrganizationDeletingBody",
)(
    Schema.Struct({
        code: Schema.Literal(CREATE_PROJECT_ORGANIZATION_DELETING).annotate({
            description:
                "Always `CREATE_PROJECT_ORGANIZATION_DELETING`: the organization is being removed or its removal failed, so it takes no project.",
        }),
    }).annotate({ description: "The refusal of a project in an organization being removed, with its code." }),
) {}
