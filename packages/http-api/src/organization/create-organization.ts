import { OrganizationName } from "@repo-sandbox/domain/organization/model";
import { Schema } from "effect";
import {
    ORGANIZATION_ADDRESS_RESERVED,
    ORGANIZATION_NAME_NEEDS_LETTERS_OR_DIGITS,
    ORGANIZATION_NAME_TAKEN,
} from "../middleware/error-codes";

/** What `POST /api/organizations` takes: the name alone. */
export const CreateOrganizationPayload = Schema.Struct({
    name: OrganizationName.pipe(
        Schema.annotateEncoded({
            description:
                "What people will call the organization: 1 to 20 letters, digits and spaces, unique ignoring case.",
        }),
    ),
});

/** What `POST /api/organizations` answers with 409 for a name another organization has: its code and nothing a person would read. */
export class OrganizationNameTakenBody extends Schema.Class<OrganizationNameTakenBody>(
    "repo-sandbox/http-api/groups/organization/OrganizationNameTakenBody",
)(
    Schema.Struct({
        code: Schema.Literal(ORGANIZATION_NAME_TAKEN).annotate({
            description: "Always `ORGANIZATION_NAME_TAKEN`: another organization already has the name.",
        }),
    }).annotate({ description: "The refusal of a name another organization has, with its code." }),
) {}

/** What `POST /api/organizations` answers with 422 for a name that makes no address name: its code and nothing a person would read. */
export class OrganizationNameNeedsLettersOrDigitsBody extends Schema.Class<OrganizationNameNeedsLettersOrDigitsBody>(
    "repo-sandbox/http-api/groups/organization/OrganizationNameNeedsLettersOrDigitsBody",
)(
    Schema.Struct({
        code: Schema.Literal(ORGANIZATION_NAME_NEEDS_LETTERS_OR_DIGITS).annotate({
            description:
                "Always `ORGANIZATION_NAME_NEEDS_LETTERS_OR_DIGITS`: the name has no letter or digit of the Latin alphabet, so no address name can be made from it.",
        }),
    }).annotate({ description: "The refusal of a name that makes no address name, with its code." }),
) {}

/** What `POST /api/organizations` answers with 422 for a name whose address name the product keeps: its code and nothing a person would read. */
export class OrganizationAddressReservedBody extends Schema.Class<OrganizationAddressReservedBody>(
    "repo-sandbox/http-api/groups/organization/OrganizationAddressReservedBody",
)(
    Schema.Struct({
        code: Schema.Literal(ORGANIZATION_ADDRESS_RESERVED).annotate({
            description:
                "Always `ORGANIZATION_ADDRESS_RESERVED`: the address name the name makes is a word the product itself uses.",
        }),
    }).annotate({ description: "The refusal of a name that makes an address name the product keeps, with its code." }),
) {}
