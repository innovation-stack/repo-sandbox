import {
    CODE_HOST_ALREADY_CONNECTED,
    CODE_HOST_BUSY,
    CODE_HOST_GONE,
    CODE_HOST_KEY_NOT_REMOVED,
    CODE_HOST_NOT_CONNECTED,
    CODE_HOST_REFUSED,
    CREATE_PROJECT_ORGANIZATION_DELETING,
    CREATE_PROJECT_ORGANIZATION_PREPARING,
    DELETION_NOT_FAILED,
    FOLDER_CUT_SHORT,
    FOLDER_GONE,
    ORGANIZATION_ADDRESS_RESERVED,
    ORGANIZATION_HAS_PROJECTS,
    ORGANIZATION_NAME_NEEDS_LETTERS_OR_DIGITS,
    ORGANIZATION_NAME_TAKEN,
    ORGANIZATION_NOT_FOUND,
    ORGANIZATION_NOT_READY,
    ORGANIZATION_PREPARING,
    PROJECT_DELETING,
    PROJECT_NAME_NEEDS_LETTERS_OR_DIGITS,
    PROJECT_NAME_TAKEN,
    PROJECT_NOT_FOUND,
    RATE_LIMITED,
    type REPOSITORY_NOT_REACHED,
    STORAGE_UNAVAILABLE,
    type ErrorCode,
} from "@repo-sandbox/http-api/error-codes";
import { m } from "./paraglide/messages.js";

/** The message each code of the api shows. A new code is a compile error here until it has its message. */
const messageKeys = {
    [STORAGE_UNAVAILABLE]: "error_storage_unavailable",
    [RATE_LIMITED]: "error_rate_limited",
    [PROJECT_NAME_TAKEN]: "project_create_reason_taken",
    [PROJECT_NAME_NEEDS_LETTERS_OR_DIGITS]: "project_create_reason_letters_or_digits",
    [PROJECT_NOT_FOUND]: "error_project_not_found",
    [DELETION_NOT_FAILED]: "error_deletion_not_failed",
    [ORGANIZATION_NAME_TAKEN]: "organization_create_reason_taken",
    [ORGANIZATION_NAME_NEEDS_LETTERS_OR_DIGITS]: "organization_create_reason_letters_or_digits",
    [ORGANIZATION_ADDRESS_RESERVED]: "organization_create_reason_reserved",
    [ORGANIZATION_NOT_FOUND]: "error_organization_not_found",
    [ORGANIZATION_HAS_PROJECTS]: "error_organization_has_projects",
    [ORGANIZATION_PREPARING]: "error_organization_preparing",
    [CREATE_PROJECT_ORGANIZATION_PREPARING]: "error_create_project_organization_preparing",
    [CREATE_PROJECT_ORGANIZATION_DELETING]: "error_create_project_organization_deleting",
    [PROJECT_DELETING]: "error_project_deleting",
    [CODE_HOST_ALREADY_CONNECTED]: "error_code_host_already_connected",
    [ORGANIZATION_NOT_READY]: "connect_waiting_message",
    [CODE_HOST_REFUSED]: "connect_refused_message",
    [CODE_HOST_BUSY]: "connect_busy_message",
    [CODE_HOST_KEY_NOT_REMOVED]: "connect_not_removed_message",
    [CODE_HOST_GONE]: "repositories_gone_message",
    [CODE_HOST_NOT_CONNECTED]: "repositories_not_connected_message",
    [FOLDER_CUT_SHORT]: "repository_files_cut_short_message",
    [FOLDER_GONE]: "repository_files_folder_gone_message",
} as const satisfies Readonly<Record<ErrorCode, keyof typeof m>>;

/** The messages of those keys; one that asks for inputs does not fit here, which is right for a failure's words. */
const messages: Readonly<Record<(typeof messageKeys)[ErrorCode], () => string>> = m;

/**
 * The code an api error body carries.
 * @param error what a failed call rejected with
 * @returns the code, or undefined when the failure came without one, such as a network failure
 */
const codeOf = (error: unknown) =>
    typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
        ? error.code
        : undefined;

/**
 * Whether a failed call failed with a code, for a screen that tells one failure from another. A save of the chosen
 * repositories refused for one the installation no longer reaches is told from other failures too, though it has no
 * message here: the screen says it in its own words.
 * @param error what a failed call rejected with
 * @param code the code to look for
 * @returns true when the failure carries the code
 */
export const hasCode = (error: unknown, code: ErrorCode | typeof REPOSITORY_NOT_REACHED) => codeOf(error) === code;

/**
 * The words a person reads for a failed call: the message of its code, or the generic one for a code this client does
 * not know or none at all.
 * @param error what a failed call rejected with
 * @returns the message in the person's language
 */
export const errorMessage = (error: unknown): string => {
    const code = codeOf(error);
    return code !== undefined && Object.hasOwn(messageKeys, code)
        ? messages[messageKeys[code as ErrorCode]]()
        : m.error_unknown();
};
