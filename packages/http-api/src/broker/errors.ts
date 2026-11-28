import { FailureReason } from "@repo-sandbox/domain/organization/model";
import { Schema } from "effect";

/** The code of a call the code host could not answer: it was unreachable, throttled, refused the stored key or no longer reaches the installation. */
export const CODE_HOST_UNAVAILABLE = "CODE_HOST_UNAVAILABLE";

/** The code of the answer of a call for an organization whose secret store was not prepared yet: a state, not a failure. */
export const SECRET_STORE_NOT_READY = "SECRET_STORE_NOT_READY";

/** The code of a call that names a project the organization does not have: there is none, or another organization has it. */
export const PROJECT_NOT_FOUND = "PROJECT_NOT_FOUND";

/** The code of a call for a project whose deletion has started or failed: it takes no new run. */
export const PROJECT_DELETING = "PROJECT_DELETING";

/** The code of a request to run on a project that has no repository chosen: nothing is made. */
export const NO_REPOSITORY_CHOSEN = "NO_REPOSITORY_CHOSEN";

/** The code of a request to run an action that is not in the closed set: nothing is made. */
export const ACTION_UNKNOWN = "ACTION_UNKNOWN";

/** The code of a call that names a run the project does not have: there is none, or it belongs to another project. */
export const RUN_NOT_FOUND = "RUN_NOT_FOUND";

/** The code of a call for a document the stage has not produced: its stage has not finished, or it made none of that name. */
export const DOCUMENT_NOT_FOUND = "DOCUMENT_NOT_FOUND";

/** The code of a call the run's sandbox could not answer: it was unreachable, refused the call or is gone. */
export const SANDBOX_UNAVAILABLE = "SANDBOX_UNAVAILABLE";

/** The code of a call for a project that has no key saved: it was never saved, or it was removed. */
export const KEY_NOT_FOUND = "KEY_NOT_FOUND";

/** The code of a call the secret store could not answer: it was unreachable or refused the call. */
export const SECRET_STORE_UNAVAILABLE = "SECRET_STORE_UNAVAILABLE";

/** The code of a call for a folder, branch or repository the connection cannot see on the code host. */
export const FOLDER_NOT_FOUND = "FOLDER_NOT_FOUND";

/** What a call answers with 503 when the code host could not answer: the code and whether a person or time fixes it. */
export class CodeHostUnavailableBody extends Schema.Class<CodeHostUnavailableBody>(
    "repo-sandbox/http-api/groups/broker/CodeHostUnavailableBody",
)(
    Schema.Struct({
        code: Schema.Literal(CODE_HOST_UNAVAILABLE).annotate({
            description:
                "Always `CODE_HOST_UNAVAILABLE`: the code host could not be reached, throttled the call or refused the stored key.",
        }),
        reason: Schema.Literals(["refused", "busy", "gone", "truncated"]).annotate({
            description:
                "`refused` when the code host did not accept the key or the app's ids, which only a person fixes; `gone` when the installation was uninstalled or suspended, which only a person fixes on the code host, and which only `listRepositories` tells apart from a refusal; `truncated` when the code host listed a folder only in part, which only `listFolder` tells and never answers as a shorter list; `busy` when it could not be reached or throttled the call, which trying again later may fix.",
        }),
    }).annotate({ description: "The failure of a call the code host could not answer, with its code and reason." }),
) {}

/** What a call answers with 503 when the secret store could not answer: the code and the closed reason, nothing a person would read. */
export class SecretStoreUnavailableBody extends Schema.Class<SecretStoreUnavailableBody>(
    "repo-sandbox/http-api/groups/broker/SecretStoreUnavailableBody",
)(
    Schema.Struct({
        code: Schema.Literal(SECRET_STORE_UNAVAILABLE).annotate({
            description:
                "Always `SECRET_STORE_UNAVAILABLE`: the secret store could not be reached or refused the call.",
        }),
        reason: Schema.optionalKey(FailureReason).annotate({
            description:
                "Why, as one closed word: `unauthorized`, `forbidden` and `misconfigured` are refusals only a person can fix, so asking again changes nothing; `unreachable` and `quota exceeded` pass by themselves, so asking again later may work. Absent when the broker did not tell, which is treated as passing.",
        }),
    }).annotate({ description: "The failure of a call the secret store could not answer, with its code." }),
) {}

/**
 * What a call answers with 200, beside its own success, when the organization's secret store was not prepared yet: the
 * code, and nothing a person would read. It is a state the caller waits out and asks again in, so a client receives it
 * as a success value and never as a failure.
 */
export class SecretStoreNotReadyBody extends Schema.Class<SecretStoreNotReadyBody>(
    "repo-sandbox/http-api/groups/broker/SecretStoreNotReadyBody",
)(
    Schema.Struct({
        code: Schema.Literal(SECRET_STORE_NOT_READY).annotate({
            description:
                "Always `SECRET_STORE_NOT_READY`: nothing was prepared for the organization yet, so ask again later.",
        }),
    }).annotate({ description: "The state of an organization whose secret store is not prepared yet, with its code." }),
) {}

/** What a call answers with 404 when the project is not one of the organization: no secret is touched. */
export class ProjectNotFoundBody extends Schema.Class<ProjectNotFoundBody>(
    "repo-sandbox/http-api/groups/broker/ProjectNotFoundBody",
)(
    Schema.Struct({
        code: Schema.Literal(PROJECT_NOT_FOUND).annotate({
            description:
                "Always `PROJECT_NOT_FOUND`: the organization has no project with this identifier. Another organization's project is answered the same.",
        }),
    }).annotate({ description: "The refusal of a call that names a project the organization does not have." }),
) {}

/** What a call answers with 409 when the project's deletion has started or failed: nothing is made for it. */
export class ProjectDeletingBody extends Schema.Class<ProjectDeletingBody>(
    "repo-sandbox/http-api/groups/broker/ProjectDeletingBody",
)(
    Schema.Struct({
        code: Schema.Literal(PROJECT_DELETING).annotate({
            description:
                "Always `PROJECT_DELETING`: the project's deletion has started or failed, so it takes no new run.",
        }),
    }).annotate({ description: "The refusal of a call for a project whose deletion has started or failed." }),
) {}

/** What a call answers with 409 when the project has no repository chosen: no run is made. */
export class NoRepositoryChosenBody extends Schema.Class<NoRepositoryChosenBody>(
    "repo-sandbox/http-api/groups/broker/NoRepositoryChosenBody",
)(
    Schema.Struct({
        code: Schema.Literal(NO_REPOSITORY_CHOSEN).annotate({
            description:
                "Always `NO_REPOSITORY_CHOSEN`: the project has no repository chosen to analyse, so a request to run on it makes no run.",
        }),
    }).annotate({ description: "The refusal of a request to run on a project that has no repository chosen." }),
) {}

/** What a call answers with 404 when the project has no key saved. */
export class KeyNotFoundBody extends Schema.Class<KeyNotFoundBody>(
    "repo-sandbox/http-api/groups/broker/KeyNotFoundBody",
)(
    Schema.Struct({
        code: Schema.Literal(KEY_NOT_FOUND).annotate({
            description: "Always `KEY_NOT_FOUND`: no key is saved for the project, or it was removed.",
        }),
    }).annotate({ description: "The failure of a call that needs a key the project does not have." }),
) {}

/** What a call answers with 404 when the folder, its branch or its repository is not there for the connection. */
export class FolderNotFoundBody extends Schema.Class<FolderNotFoundBody>(
    "repo-sandbox/http-api/groups/broker/FolderNotFoundBody",
)(
    Schema.Struct({
        code: Schema.Literal(FOLDER_NOT_FOUND).annotate({
            description:
                "Always `FOLDER_NOT_FOUND`: the code host has no such folder at the branch, no such branch or no such repository for the stored key.",
        }),
    }).annotate({ description: "The failure of a call for a folder the code host does not have." }),
) {}

/** What a call answers with 400 when the action is not one the broker has: nothing is made for it. */
export class ActionUnknownBody extends Schema.Class<ActionUnknownBody>(
    "repo-sandbox/http-api/groups/broker/ActionUnknownBody",
)(
    Schema.Struct({
        code: Schema.Literal(ACTION_UNKNOWN).annotate({
            description:
                "Always `ACTION_UNKNOWN`: the name is not one of the actions a run can perform, so no run and no sandbox is made.",
        }),
    }).annotate({ description: "The refusal of a request to run an action the broker does not have." }),
) {}

/** What a call answers with 404 when the run is not one of the project. */
export class RunNotFoundBody extends Schema.Class<RunNotFoundBody>(
    "repo-sandbox/http-api/groups/broker/RunNotFoundBody",
)(
    Schema.Struct({
        code: Schema.Literal(RUN_NOT_FOUND).annotate({
            description:
                "Always `RUN_NOT_FOUND`: the project has no run with this identifier. Another project's run is answered the same.",
        }),
    }).annotate({ description: "The refusal of a call that names a run the project does not have." }),
) {}

/** What a call answers with 404 when the stage produced no document of that name. */
export class DocumentNotFoundBody extends Schema.Class<DocumentNotFoundBody>(
    "repo-sandbox/http-api/groups/broker/DocumentNotFoundBody",
)(
    Schema.Struct({
        code: Schema.Literal(DOCUMENT_NOT_FOUND).annotate({
            description:
                "Always `DOCUMENT_NOT_FOUND`: the stage has not finished, or it produced no document of that name.",
        }),
    }).annotate({ description: "The failure of a call for a document the stage has not produced." }),
) {}

/** What a call answers with 503 when the run's sandbox could not answer: the code and the closed reason, nothing a person would read. */
export class SandboxUnavailableBody extends Schema.Class<SandboxUnavailableBody>(
    "repo-sandbox/http-api/groups/broker/SandboxUnavailableBody",
)(
    Schema.Struct({
        code: Schema.Literal(SANDBOX_UNAVAILABLE).annotate({
            description:
                "Always `SANDBOX_UNAVAILABLE`: the run's sandbox could not be reached, refused the call or is gone.",
        }),
        reason: Schema.Literals(["busy", "refused", "gone"]).annotate({
            description:
                "`gone` when the run's sandbox no longer exists, which asking again does not change; `refused` when the sandbox service did not accept the call, which only a person fixes; `busy` when it could not be reached or throttled the call, which trying again later may fix.",
        }),
    }).annotate({ description: "The failure of a call the run's sandbox could not answer, with its code and reason." }),
) {}
