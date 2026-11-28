import { Schema } from "effect";
import { ORGANIZATION_NOT_FOUND } from "./error-codes";

/** What a call that names an organization answers with 404 when none has the address name: its code and nothing a person would read. */
export class OrganizationNotFoundBody extends Schema.Class<OrganizationNotFoundBody>(
    "repo-sandbox/http-api/middleware/OrganizationNotFoundBody",
)(
    Schema.Struct({
        code: Schema.Literal(ORGANIZATION_NOT_FOUND).annotate({
            description: "Always `ORGANIZATION_NOT_FOUND`: no organization has the address name the call names.",
        }),
    }).annotate({ description: "The failure of a call that names an organization that does not exist." }),
) {}
