/**
 * The code every error body of the api carries, one per kind of failure. A client chooses its own words for a code and
 * never shows the api's.
 */
export const STORAGE_UNAVAILABLE = "STORAGE_UNAVAILABLE";

/** A project of the organization already has the name a project was to be created with. */
export const PROJECT_NAME_TAKEN = "PROJECT_NAME_TAKEN";

/** A project was to be created with a name that makes no address name: it holds no letter or digit of the Latin alphabet. */
export const PROJECT_NAME_NEEDS_LETTERS_OR_DIGITS = "PROJECT_NAME_NEEDS_LETTERS_OR_DIGITS";

/** The code of a call that names a project the organization does not have: it holds none, or it is gone. */
export const PROJECT_NOT_FOUND = "PROJECT_NOT_FOUND";

/** The code of a call that retries the deletion of a project whose deletion has not failed: there is nothing to retry. */
export const DELETION_NOT_FAILED = "DELETION_NOT_FAILED";

/** An organization already has the name an organization was to be created with, whatever its letter case. */
export const ORGANIZATION_NAME_TAKEN = "ORGANIZATION_NAME_TAKEN";

/** An organization was to be created with a name that makes no address name: it holds no letter or digit of the Latin alphabet. */
export const ORGANIZATION_NAME_NEEDS_LETTERS_OR_DIGITS = "ORGANIZATION_NAME_NEEDS_LETTERS_OR_DIGITS";

/** An organization was to be created with a name whose address name is a word the product itself uses. */
export const ORGANIZATION_ADDRESS_RESERVED = "ORGANIZATION_ADDRESS_RESERVED";

/** The code of a call whose address names no organization: none has the address name. */
export const ORGANIZATION_NOT_FOUND = "ORGANIZATION_NOT_FOUND";

/** The code of a deletion of an organization that still has a project, whatever its status: each is deleted first. */
export const ORGANIZATION_HAS_PROJECTS = "ORGANIZATION_HAS_PROJECTS";

/** The code of a deletion of an organization that is still preparing: it is deleted once it is ready or has failed. */
export const ORGANIZATION_PREPARING = "ORGANIZATION_PREPARING";

/** The code of a creation of a project in an organization that is still preparing: it takes projects once it is ready or has failed. */
export const CREATE_PROJECT_ORGANIZATION_PREPARING = "CREATE_PROJECT_ORGANIZATION_PREPARING";

/** The code of a creation of a project in an organization whose removal has started or failed: it takes no project. */
export const CREATE_PROJECT_ORGANIZATION_DELETING = "CREATE_PROJECT_ORGANIZATION_DELETING";

/** The code of a change to a project whose deletion has started or failed: it takes no change. */
export const PROJECT_DELETING = "PROJECT_DELETING";

/** The code of a call that changes the ids of a project whose code host connection is already made. */
export const CODE_HOST_ALREADY_CONNECTED = "CODE_HOST_ALREADY_CONNECTED";

/** The code of a call that needs the organization's secret store, which is not prepared yet: ask again later. */
export const ORGANIZATION_NOT_READY = "ORGANIZATION_NOT_READY";

/** The code of a connection the code host did not accept: a wrong id or key, or an app without read-only access to the code. */
export const CODE_HOST_REFUSED = "CODE_HOST_REFUSED";

/** The code of a connection the code host or the secret store could not answer, so trying again later may work. */
export const CODE_HOST_BUSY = "CODE_HOST_BUSY";

/** The code of a refused connection whose key could not be removed from the secret store, so it may still be kept. */
export const CODE_HOST_KEY_NOT_REMOVED = "CODE_HOST_KEY_NOT_REMOVED";

/**
 * The code of a read of the repositories whose installation the code host no longer reaches: the App was uninstalled or
 * suspended, which only a person fixes on the code host.
 */
export const CODE_HOST_GONE = "CODE_HOST_GONE";

/** The code of a read of the repositories of a project whose code host connection is not made, so nothing was read. */
export const CODE_HOST_NOT_CONNECTED = "CODE_HOST_NOT_CONNECTED";

/**
 * The code of a read of one folder of a repository that the code host listed only in part: it is never answered as a
 * shorter list, and the person sees the folder could not be shown.
 */
export const FOLDER_CUT_SHORT = "FOLDER_CUT_SHORT";

/**
 * The code of a read of one folder that is no longer on the repository's default branch while the repository itself is
 * still reached: told apart from `CODE_HOST_GONE`, which is fixed on the code host.
 */
export const FOLDER_GONE = "FOLDER_GONE";

/** The code of a call made over the limit for its kind: the caller waits the seconds `Retry-After` says. */
export const RATE_LIMITED = "RATE_LIMITED";

/** Every code the api sends: a client keeps one entry per member, so a new kind of failure shows where it needs words. */
export type ErrorCode =
    | typeof STORAGE_UNAVAILABLE
    | typeof PROJECT_NAME_TAKEN
    | typeof PROJECT_NAME_NEEDS_LETTERS_OR_DIGITS
    | typeof PROJECT_NOT_FOUND
    | typeof DELETION_NOT_FAILED
    | typeof ORGANIZATION_NAME_TAKEN
    | typeof ORGANIZATION_NAME_NEEDS_LETTERS_OR_DIGITS
    | typeof ORGANIZATION_ADDRESS_RESERVED
    | typeof ORGANIZATION_NOT_FOUND
    | typeof ORGANIZATION_HAS_PROJECTS
    | typeof ORGANIZATION_PREPARING
    | typeof CREATE_PROJECT_ORGANIZATION_PREPARING
    | typeof CREATE_PROJECT_ORGANIZATION_DELETING
    | typeof PROJECT_DELETING
    | typeof CODE_HOST_ALREADY_CONNECTED
    | typeof ORGANIZATION_NOT_READY
    | typeof CODE_HOST_REFUSED
    | typeof CODE_HOST_BUSY
    | typeof CODE_HOST_KEY_NOT_REMOVED
    | typeof CODE_HOST_GONE
    | typeof CODE_HOST_NOT_CONNECTED
    | typeof FOLDER_CUT_SHORT
    | typeof FOLDER_GONE
    | typeof RATE_LIMITED;

/** The code of a save of the chosen repositories that holds one the project's installation does not reach. */
export const REPOSITORY_NOT_REACHED = "REPOSITORY_NOT_REACHED";

/** The code of an exclusion in a repository the project has not chosen. */
export const REPOSITORY_NOT_CHOSEN = "REPOSITORY_NOT_CHOSEN";
