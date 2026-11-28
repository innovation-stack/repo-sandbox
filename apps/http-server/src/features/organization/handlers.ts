import type { Organization } from "@repo-sandbox/domain/organization/model";
import {
    createOrganization,
    deleteOrganization,
    getOrganizationByAddressName,
    isOrganizationNameFree,
    listOrganizations,
} from "@repo-sandbox/domain/organization/operations";
import { Api } from "@repo-sandbox/http-api";
import {
    ORGANIZATION_ADDRESS_RESERVED,
    ORGANIZATION_HAS_PROJECTS,
    ORGANIZATION_NAME_NEEDS_LETTERS_OR_DIGITS,
    ORGANIZATION_NAME_TAKEN,
    ORGANIZATION_PREPARING,
} from "@repo-sandbox/http-api/error-codes";
import {
    ListedOrganization,
    ListedOrganizations,
    OrganizationAddressReservedBody,
    OrganizationHasProjectsBody,
    OrganizationNameFree,
    OrganizationNameNeedsLettersOrDigitsBody,
    OrganizationNameTakenBody,
    OrganizationPreparingBody,
} from "@repo-sandbox/http-api/organization/group";
import { Effect } from "effect";
import { organizationNotFound, storageUnavailable } from "../../shared/failures";
import { HttpApiBuilder } from "effect/http-api";

/**
 * An organization as the contract lists it: its failure reason is there when, and only when, it failed or its deletion
 * failed. Nothing of the cloud is among its fields.
 * @param organization the organization the domain answered
 * @returns the contract's organization
 */
const listed = ({ name, slug, status, failureReason }: Organization) =>
    new ListedOrganization(failureReason === null ? { name, slug, status } : { name, slug, status, failureReason });

/**
 * `/organizations`: listing every one, to any caller, and creating one from a name; `/organizations/{organization}`: one of them by its address name, and starting its deletion, which answers once the organization shows deleting and
 * leaves the removal of its resources to the provisioner; `/organization-name-free`: whether a name is
 * free. The domain's failures keep no code; each becomes the contract's body with its code here.
 */
export const OrganizationHandlers = HttpApiBuilder.group(Api, "organization", (handlers) =>
    handlers
        .handle("list", () =>
            listOrganizations.pipe(
                Effect.map((organizations) => new ListedOrganizations({ organizations: organizations.map(listed) })),
                Effect.catchTag("StorageUnavailable", storageUnavailable),
            ),
        )
        .handle("create", ({ payload }) =>
            createOrganization(payload.name).pipe(
                Effect.map(listed),
                Effect.catchTags({
                    OrganizationNameAlreadyUsed: () =>
                        Effect.fail(new OrganizationNameTakenBody({ code: ORGANIZATION_NAME_TAKEN })),
                    OrganizationNameNeedsLettersOrDigits: () =>
                        Effect.fail(
                            new OrganizationNameNeedsLettersOrDigitsBody({
                                code: ORGANIZATION_NAME_NEEDS_LETTERS_OR_DIGITS,
                            }),
                        ),
                    OrganizationSlugReserved: () =>
                        Effect.fail(new OrganizationAddressReservedBody({ code: ORGANIZATION_ADDRESS_RESERVED })),
                    StorageUnavailable: storageUnavailable,
                }),
            ),
        )
        .handle("get", ({ params }) =>
            getOrganizationByAddressName(params.organization).pipe(
                Effect.map(listed),
                Effect.catchTags({
                    OrganizationNotFound: organizationNotFound,
                    StorageUnavailable: storageUnavailable,
                }),
            ),
        )
        .handle("delete", ({ params }) =>
            deleteOrganization(params.organization).pipe(
                Effect.catchTags({
                    OrganizationNotFound: organizationNotFound,
                    OrganizationHasProjects: () =>
                        Effect.fail(new OrganizationHasProjectsBody({ code: ORGANIZATION_HAS_PROJECTS })),
                    OrganizationStillPreparing: () =>
                        Effect.fail(new OrganizationPreparingBody({ code: ORGANIZATION_PREPARING })),
                    StorageUnavailable: storageUnavailable,
                }),
            ),
        )
        .handle("nameFree", ({ query }) =>
            isOrganizationNameFree(query.name).pipe(
                Effect.map((free) => new OrganizationNameFree({ free })),
                Effect.catchTag("StorageUnavailable", storageUnavailable),
            ),
        ),
);
