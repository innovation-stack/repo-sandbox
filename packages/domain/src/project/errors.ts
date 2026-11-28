import { Schema } from "effect";

export class ProjectNameAlreadyUsed extends Schema.TaggedError<ProjectNameAlreadyUsed>()(
    "ProjectNameAlreadyUsed",
    {},
) {}

/** The name holds no letter or digit of the Latin alphabet, so no address name can be made from it. */
export class ProjectNameNeedsLettersOrDigits extends Schema.TaggedError<ProjectNameNeedsLettersOrDigits>()(
    "ProjectNameNeedsLettersOrDigits",
    {},
) {}

/**
 * No project of the organization in scope has the address: it names no project, one of another organization, or one
 * that is gone. The three are told apart by nobody, so an address never reveals a project of another organization.
 */
export class ProjectNotFound extends Schema.TaggedError<ProjectNotFound>()("ProjectNotFound", {}) {}

/** The project's deletion has started or failed, so it takes no change: its connection, its chosen repositories, its exclusions and its key are being removed. */
export class ProjectDeleting extends Schema.TaggedError<ProjectDeleting>()("ProjectDeleting", {}) {}

/** The project's code host connection is already made, so its ids no longer change. */
export class CodeHostAlreadyConnected extends Schema.TaggedError<CodeHostAlreadyConnected>()(
    "CodeHostAlreadyConnected",
    {},
) {}

/** The organization's secret store is not prepared yet, so no key can be kept or checked: the caller asks again later. */
export class OrganizationNotReady extends Schema.TaggedError<OrganizationNotReady>()("OrganizationNotReady", {}) {}

/** The code host did not accept the credentials: a wrong id or key, or an app without the read-only access to the code. */
export class CodeHostRefused extends Schema.TaggedError<CodeHostRefused>()("CodeHostRefused", {}) {}

/** The code host or the secret store could not be reached or was throttled; trying again later may work. */
export class CodeHostBusy extends Schema.TaggedError<CodeHostBusy>()("CodeHostBusy", {}) {}

/**
 * The key could not be removed from the secret store, because the credentials failed or because the project is being
 * disconnected, so it may still be kept.
 */
export class CodeHostKeyNotRemoved extends Schema.TaggedError<CodeHostKeyNotRemoved>()("CodeHostKeyNotRemoved", {}) {}

/**
 * The code host no longer reaches the project's installation: the App was uninstalled or suspended. Only a person on
 * the code host fixes it, so it is told apart from a refusal of the App's ids or key.
 */
export class CodeHostGone extends Schema.TaggedError<CodeHostGone>()("CodeHostGone", {}) {}

/** The project has no code host connection made, so there is no installation to read and nothing is asked of the code host. */
export class CodeHostNotConnected extends Schema.TaggedError<CodeHostNotConnected>()("CodeHostNotConnected", {}) {}

/** A repository of a saved set is not one the project's connection reaches, so the set is not saved. */
export class RepositoryNotReached extends Schema.TaggedError<RepositoryNotReached>()("RepositoryNotReached", {}) {}

/** The repository is not one the project has chosen, so nothing is excluded in it. */
export class RepositoryNotChosen extends Schema.TaggedError<RepositoryNotChosen>()("RepositoryNotChosen", {}) {}

/**
 * The project has no repository chosen, so a run on it would have nothing to analyse: the request is refused and no run
 * is made.
 */
export class NoRepositoryChosen extends Schema.TaggedError<NoRepositoryChosen>()("NoRepositoryChosen", {}) {}

/** The code host listed a folder only in part, so none of it is answered: a shorter list would look like the whole folder. */
export class FolderCutShort extends Schema.TaggedError<FolderCutShort>()("FolderCutShort", {}) {}

/** The repository is reached but the folder is not on its default branch (removed or renamed since its parent level was read), unlike a repository that is no longer reached. */
export class FolderGone extends Schema.TaggedError<FolderGone>()("FolderGone", {}) {}

/**
 * The secret store refused to remove the project's key in a way only a person can fix, so removing it again would
 * change nothing; the reason is the closed word the secret store gave, never its message.
 */
export class SecretStoreRefused extends Schema.TaggedError<SecretStoreRefused>()("SecretStoreRefused", {
    reason: Schema.Literals(["unauthorized", "forbidden", "misconfigured"]),
}) {}

/** The project's deletion has not failed, so there is nothing to retry: it was never started, or it is under way. */
export class DeletionNotFailed extends Schema.TaggedError<DeletionNotFailed>()("DeletionNotFailed", {}) {}
