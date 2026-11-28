import {
    FailureReason,
    OrganizationName,
    OrganizationSlug,
    OrganizationStatus,
} from "@repo-sandbox/domain/organization/model";
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema, OpenApi } from "effect/http-api";
import { Audited } from "../middleware/audited";
import { OrganizationNotFoundBody } from "../middleware/organization-not-found";
import { StorageUnavailableBody } from "../middleware/storage-unavailable";
import {
    CreateOrganizationPayload,
    OrganizationAddressReservedBody,
    OrganizationNameNeedsLettersOrDigitsBody,
    OrganizationNameTakenBody,
} from "./create-organization";
import { OrganizationHasProjectsBody, OrganizationPreparingBody } from "./delete-organization";

export {
    OrganizationHasProjectsBody,
    OrganizationPreparingBody,
    OrganizationNotFoundBody,
    CreateOrganizationPayload,
    OrganizationAddressReservedBody,
    OrganizationNameNeedsLettersOrDigitsBody,
    OrganizationNameTakenBody,
    StorageUnavailableBody,
};

/** One organization, as its own page opens and as creating one answers: no identifier. */
export class ListedOrganization extends Schema.Class<ListedOrganization>(
    "repo-sandbox/http-api/groups/organization/ListedOrganization",
)(
    Schema.Struct({
        name: OrganizationName.pipe(Schema.annotateEncoded({ description: "What people call the organization." })),
        slug: OrganizationSlug.annotate({
            description:
                "The organization's address name, made from its name when it was created and never changed; a client opens its page at it.",
        }),
        status: OrganizationStatus.annotate({
            description:
                "Whether its resources are still being prepared (`preparing`), are `ready`, or `failed`, or are being removed (`deleting`) or could not be removed (`deletion failed`).",
        }),
        failureReason: Schema.optionalKey(
            FailureReason.annotate({
                description:
                    "Why its preparation or its removal failed, one of a closed set and never a message; present when, and only when, the status is `failed` or `deletion failed`.",
            }),
        ),
    }).annotate({
        description: "An organization, with its address name, status and, when it or its removal failed, the reason.",
    }),
) {}

/** What `/api/organizations` answers to a listing: every organization, A to Z ignoring letter case. */
export class ListedOrganizations extends Schema.Class<ListedOrganizations>(
    "repo-sandbox/http-api/groups/organization/ListedOrganizations",
)(
    Schema.Struct({
        organizations: Schema.Array(ListedOrganization).annotate({
            description: "Every organization, A to Z ignoring letter case; none when no organization exists.",
        }),
    }).annotate({ description: "The organizations that exist." }),
) {}

/** What `/api/organization-name-free` answers: whether no organization has the name. */
export class OrganizationNameFree extends Schema.Class<OrganizationNameFree>(
    "repo-sandbox/http-api/groups/organization/OrganizationNameFree",
)(
    Schema.Struct({
        free: Schema.Boolean.annotate({
            description: "True when no organization has the name, whatever its letter case.",
        }),
    }).annotate({ description: "Whether a name is free to give an organization." }),
) {}

/**
 * Endpoints about organizations: `client.organization.list()`, `client.organization.create()`,
 * `client.organization.get()`, `client.organization.delete()` and `client.organization.nameFree()`.
 */
export class OrganizationGroup extends HttpApiGroup.make("organization")
    .add(
        HttpApiEndpoint.get("list", "/organizations", {
            success: ListedOrganizations,
            error: StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
        }).annotateMerge(
            OpenApi.annotations({
                summary: "List the organizations",
                description:
                    "Answers every organization with its name, address name, status and failure reason, A to Z ignoring letter case, to any caller: no sign-in is asked until sign-in exists. Answers none when no organization exists, and fails with 503 while the store cannot be reached.",
            }),
        ),
    )
    .add(
        HttpApiEndpoint.post("create", "/organizations", {
            payload: CreateOrganizationPayload,
            success: ListedOrganization.pipe(HttpApiSchema.status(201)),
            error: [
                OrganizationNameTakenBody.pipe(HttpApiSchema.status(409)),
                OrganizationNameNeedsLettersOrDigitsBody.pipe(HttpApiSchema.status(422)),
                OrganizationAddressReservedBody.pipe(HttpApiSchema.status(422)),
                StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
            ],
        })
            .annotateMerge(
                OpenApi.annotations({
                    summary: "Create an organization from a name",
                    description:
                        "Creates an organization preparing, with an address name made from its name, and answers its name, address name and status; a new organization has no failure reason. Fails with 409 when another organization has the name, whatever its case, with 422 when the name has no letter or digit of the Latin alphabet or makes an address name the product keeps, and with 503 while the store cannot be reached.",
                }),
            )
            .annotate(Audited, ["organization created"]),
    )
    .add(
        HttpApiEndpoint.get("get", "/organizations/:organization", {
            params: {
                organization: Schema.String.annotate({
                    description:
                        "The organization's address name; text that is not an address name names no organization.",
                }),
            },
            success: ListedOrganization,
            error: [
                OrganizationNotFoundBody.pipe(HttpApiSchema.status(404)),
                StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
            ],
        }).annotateMerge(
            OpenApi.annotations({
                summary: "Get one organization",
                description:
                    "Answers the organization's name, address name and status, and the reason when its status is `failed` or `deletion failed`. Fails with 404 when no organization has the address name, whatever the address holds, and with 503 while the store cannot be reached.",
            }),
        ),
    )
    .add(
        HttpApiEndpoint.delete("delete", "/organizations/:organization", {
            params: {
                organization: Schema.String.annotate({
                    description:
                        "The organization's address name; text that is not an address name names no organization.",
                }),
            },
            success: HttpApiSchema.NoContent,
            error: [
                OrganizationNotFoundBody.pipe(HttpApiSchema.status(404)),
                OrganizationHasProjectsBody.pipe(HttpApiSchema.status(409)),
                OrganizationPreparingBody.pipe(HttpApiSchema.status(409)),
                StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
            ],
        })
            .annotateMerge(
                OpenApi.annotations({
                    summary: "Delete an organization that has no project",
                    description:
                        "Starts the deletion of a ready or failed organization and answers 204: it shows `deleting`, and its name and address name stay reserved until its resources are removed, after which it leaves the list and they can be used again; a `deletion started` entry is saved in its audit log. Deleting an organization whose deletion failed, which shows `deletion failed`, starts it again, and deleting one that is already `deleting` changes nothing. It never deletes a project or asks one to do anything. Fails with 404 and the code `ORGANIZATION_NOT_FOUND` when no organization has the address name, whatever the address holds, with 409 and the code `ORGANIZATION_HAS_PROJECTS` when it still has a project of any status, with 409 and the code `ORGANIZATION_PREPARING` while it is preparing, and with 503 while the store cannot be reached; nothing changes when it fails. A project made at the same moment either makes the deletion refused with `ORGANIZATION_HAS_PROJECTS` or is made once the deletion has started.",
                }),
            )
            .annotate(Audited, ["deletion started"]),
    )
    .add(
        HttpApiEndpoint.get("nameFree", "/organization-name-free", {
            query: {
                name: OrganizationName.pipe(
                    Schema.annotateEncoded({ description: "The name to ask about, following the name rules." }),
                ),
            },
            success: OrganizationNameFree,
            error: StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
        }).annotateMerge(
            OpenApi.annotations({
                summary: "Ask whether a name is free for an organization",
                description:
                    "Answers whether no organization has the name, whatever its letter case. Creating an organization still refuses a name taken after this answer. Fails with 503 while the store cannot be reached.",
            }),
        ),
    )
    .annotateMerge(
        OpenApi.annotations({
            title: "Organizations",
            description: "Listing, creating, showing and deleting organizations.",
        }),
    ) {}
