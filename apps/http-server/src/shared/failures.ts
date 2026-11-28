import { ORGANIZATION_NOT_FOUND, STORAGE_UNAVAILABLE } from "@repo-sandbox/http-api/error-codes";
import { OrganizationNotFoundBody, StorageUnavailableBody } from "@repo-sandbox/http-api/organization/group";
import { Effect } from "effect";

/**
 * The failures every operation can have, as the contract's body: the one place a storage failure or an address that
 * names no organization becomes its code, so no handler maps them on its own.
 */
export const storageUnavailable = () => Effect.fail(new StorageUnavailableBody({ code: STORAGE_UNAVAILABLE }));

/** The answer for an address that names no organization. */
export const organizationNotFound = () => Effect.fail(new OrganizationNotFoundBody({ code: ORGANIZATION_NOT_FOUND }));
