import { OrganizationId } from "@repo-sandbox/domain/organization/model";
import { ProjectId } from "@repo-sandbox/domain/project/model";
import { DocumentName, RequestKey, RunFailureReason, RunId, RunState, StageName } from "@repo-sandbox/domain/run/model";
import { Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiSchema, OpenApi } from "effect/http-api";
import {
    ACTION_UNKNOWN,
    ActionUnknownBody,
    CODE_HOST_UNAVAILABLE,
    CodeHostUnavailableBody,
    DOCUMENT_NOT_FOUND,
    DocumentNotFoundBody,
    FOLDER_NOT_FOUND,
    FolderNotFoundBody,
    KEY_NOT_FOUND,
    KeyNotFoundBody,
    NO_REPOSITORY_CHOSEN,
    NoRepositoryChosenBody,
    PROJECT_DELETING,
    PROJECT_NOT_FOUND,
    ProjectDeletingBody,
    ProjectNotFoundBody,
    RUN_NOT_FOUND,
    RunNotFoundBody,
    SANDBOX_UNAVAILABLE,
    SandboxUnavailableBody,
    SECRET_STORE_NOT_READY,
    SECRET_STORE_UNAVAILABLE,
    SecretStoreNotReadyBody,
    SecretStoreUnavailableBody,
} from "./errors";

export {
    ACTION_UNKNOWN,
    ActionUnknownBody,
    CODE_HOST_UNAVAILABLE,
    CodeHostUnavailableBody,
    DOCUMENT_NOT_FOUND,
    DocumentNotFoundBody,
    FOLDER_NOT_FOUND,
    FolderNotFoundBody,
    KEY_NOT_FOUND,
    KeyNotFoundBody,
    NO_REPOSITORY_CHOSEN,
    NoRepositoryChosenBody,
    PROJECT_DELETING,
    PROJECT_NOT_FOUND,
    ProjectDeletingBody,
    ProjectNotFoundBody,
    RUN_NOT_FOUND,
    RunNotFoundBody,
    SANDBOX_UNAVAILABLE,
    SandboxUnavailableBody,
    SECRET_STORE_NOT_READY,
    SECRET_STORE_UNAVAILABLE,
    SecretStoreNotReadyBody,
    SecretStoreUnavailableBody,
};

/** What `check` answers: the account the stored key reaches on the code host. */
export class CheckedConnection extends Schema.Class<CheckedConnection>(
    "repo-sandbox/http-api/groups/broker/CheckedConnection",
)(
    Schema.Struct({
        account: Schema.String.annotate({ description: "The name of the code host account the stored key reaches." }),
    }).annotate({ description: "A connection that works, with the account it reaches." }),
) {}

/** One repository the connection can see. */
export class ListedRepository extends Schema.Class<ListedRepository>(
    "repo-sandbox/http-api/groups/broker/ListedRepository",
)(
    Schema.Struct({
        id: Schema.String.annotate({ description: "The repository's identifier as the code host gives it." }),
        name: Schema.String.annotate({ description: "The repository's full name, `owner/name`." }),
        defaultBranch: Schema.String.annotate({ description: "The name of the repository's default branch." }),
    }).annotate({ description: "A repository of the code host." }),
) {}

/** What `listRepositories` answers: every repository the connection can see. */
export class RepositoryList extends Schema.Class<RepositoryList>("repo-sandbox/http-api/groups/broker/RepositoryList")(
    Schema.Struct({
        repositories: Schema.Array(ListedRepository).annotate({
            description: "Every repository the connection can see; empty when it sees none.",
        }),
    }).annotate({ description: "The repositories a connection can see." }),
) {}

/** One tracked file or folder directly inside a folder of a repository. */
export class ListedEntry extends Schema.Class<ListedEntry>("repo-sandbox/http-api/groups/broker/ListedEntry")(
    Schema.Struct({
        path: Schema.String.annotate({
            description: "The entry's path from the repository's root, with `/` between names.",
        }),
        type: Schema.Literals(["file", "folder"]).annotate({ description: "Whether the entry is a file or a folder." }),
    }).annotate({ description: "A file or folder git tracks, directly inside the listed folder." }),
) {}

/** What `listFolder` answers: one level of a repository's tree. */
export class FolderList extends Schema.Class<FolderList>("repo-sandbox/http-api/groups/broker/FolderList")(
    Schema.Struct({
        entries: Schema.Array(ListedEntry).annotate({
            description: "The files and folders directly inside the folder; empty when the folder holds none.",
        }),
    }).annotate({ description: "One level of a repository's tree." }),
) {}

/**
 * What `saveKey` takes: the key, read as a redacted value so no log, error or description of the call holds it. It
 * goes in and never comes back: no answer of the contract carries a key.
 */
export const SaveKeyPayload = Schema.Struct({
    key: Schema.RedactedFromValue(
        Schema.NonEmptyString.annotate({ description: "The code host key to keep for the project." }),
    ),
});

/** What `requestRun` takes: the action to perform, and the request key the caller made up for this request, sent again when it repeats it. */
export const RequestRunPayload = Schema.Struct({
    action: Schema.String.annotate({
        description:
            "The name of the action the run performs, such as `hello`; a name that is not one of the broker's actions is refused with `ACTION_UNKNOWN`.",
    }),
    requestKey: RequestKey.annotate({
        description:
            "The key the caller made up for this request, 1 to 128 visible ASCII characters; sending it again for the same project finds the same run.",
    }),
});

/** What `requestRun` answers: the run the request key names on the project. */
export class RequestedRun extends Schema.Class<RequestedRun>("repo-sandbox/http-api/groups/broker/RequestedRun")(
    Schema.Struct({
        id: RunId.annotate({ description: "The identifier of the run." }),
        state: RunState.annotate({
            description:
                "Where the run stands: `requested` for a run just made, or the state a run made by an earlier request with the same key has reached.",
        }),
    }).annotate({ description: "The run a request key names on a project, with its state." }),
) {}

/** One document a finished stage produced. */
export class ListedDocument extends Schema.Class<ListedDocument>("repo-sandbox/http-api/groups/broker/ListedDocument")(
    Schema.Struct({
        stage: StageName.annotate({ description: "The stage that produced the document." }),
        name: DocumentName.annotate({ description: "The document's name, unique within its stage." }),
    }).annotate({ description: "A document of a finished stage, by stage and name." }),
) {}

/**
 * What `listDocuments` answers: where the run stands, and the documents of the stages it has finished. A run whose
 * stage has not finished lists none for it.
 */
export class RunDocuments extends Schema.Class<RunDocuments>("repo-sandbox/http-api/groups/broker/RunDocuments")(
    Schema.Struct({
        state: RunState.annotate({ description: "Where the run stands." }),
        failureReason: Schema.optionalKey(
            RunFailureReason.annotate({
                description:
                    "Why the run failed, one of a closed set; present when, and only when, the run has failed.",
            }),
        ),
        stage: Schema.NullOr(StageName).annotate({
            description:
                "The stage the run is in, or the stage it failed in; none before its program starts and none once every stage is finished.",
        }),
        stagesDone: Schema.Array(StageName).annotate({
            description: "The stages the run has finished, in the order they finished.",
        }),
        documents: Schema.Array(ListedDocument).annotate({
            description: "The documents of the finished stages asked for; empty while no stage has finished.",
        }),
    }).annotate({ description: "Where a run stands and the documents its finished stages produced." }),
) {}

/** What `readDocument` answers: one document of a finished stage, whole. */
export class RunDocument extends Schema.Class<RunDocument>("repo-sandbox/http-api/groups/broker/RunDocument")(
    Schema.Struct({
        stage: StageName.annotate({ description: "The stage that produced the document." }),
        name: DocumentName.annotate({ description: "The document's name." }),
        content: Schema.String.annotate({ description: "What the document holds, as text." }),
    }).annotate({ description: "A document of a finished stage, with what it holds." }),
) {}

/**
 * The organization every call is for. It is part of each call's address, so a call without one has no address and
 * the generated client refuses it before it sends anything.
 */
const organization = OrganizationId.annotate({ description: "The identifier of the organization the call is for." });

const projectId = ProjectId.annotate({
    description: "The identifier of the project whose key the call uses; it must belong to the organization.",
});

const projectAddress = { organization, project: projectId };

/** The project a run is started on. */
const runProjectAddress = {
    organization,
    project: ProjectId.annotate({
        description: "The identifier of the project the run is for; it must belong to the organization.",
    }),
};

/** The run a call about a run's documents is for, inside its project. */
const runAddress = {
    ...runProjectAddress,
    run: RunId.annotate({ description: "The identifier of the run, as `requestRun` answered it." }),
};

/** The project whose saved key a call about the code host uses. */
const projectQuery = { project: projectId };

/** Which folder of which repository `listFolder` lists, and at which branch. */
const folderQuery = {
    ...projectQuery,
    repository: Schema.NonEmptyString.annotate({
        description: "The repository's full name, `owner/name`, as `listRepositories` gives it.",
    }),
    folder: Schema.optional(
        Schema.String.annotate({
            description: "The folder's path from the repository's root, with `/` between names; the root when absent.",
        }),
    ),
    branch: Schema.optional(
        Schema.NonEmptyString.annotate({
            description: "The branch to list at; the repository's default branch when absent.",
        }),
    ),
};

/** What every call that reads the project's key can fail with. */
const keyErrors = [
    ProjectNotFoundBody.pipe(HttpApiSchema.status(404)),
    KeyNotFoundBody.pipe(HttpApiSchema.status(404)),
    SecretStoreUnavailableBody.pipe(HttpApiSchema.status(503)),
] as const;

/** What a call that only saves or removes a project's key can fail with. */
const projectKeyErrors = [
    ProjectNotFoundBody.pipe(HttpApiSchema.status(404)),
    SecretStoreUnavailableBody.pipe(HttpApiSchema.status(503)),
] as const;

/**
 * What the product asks of the broker, one call per thing: `client.broker.checkConnection()`,
 * `client.broker.listRepositories()`, `client.broker.listFolder()`, `client.broker.saveKey()`, `client.broker.removeKey()`, `client.broker.requestRun()`, `client.broker.listDocuments()` and `client.broker.readDocument()`. Every call names its organization.
 */
export class BrokerGroup extends HttpApiGroup.make("broker")
    .add(
        HttpApiEndpoint.get("checkConnection", "/organizations/:organization/connection", {
            params: { organization },
            query: projectQuery,
            success: [CheckedConnection, SecretStoreNotReadyBody],
            error: [...keyErrors, CodeHostUnavailableBody.pipe(HttpApiSchema.status(503))],
        }).annotateMerge(
            OpenApi.annotations({
                summary: "Check the code host connection of a project's key",
                description:
                    "Answers the account the project's saved key reaches. Answers 200 with the code `SECRET_STORE_NOT_READY` while the organization's secret store is not prepared, 404 when the project is not the organization's or has no key, and 503 when the secret store or the code host cannot be reached or the code host refuses the key.",
            }),
        ),
    )
    .add(
        HttpApiEndpoint.get("listRepositories", "/organizations/:organization/repositories", {
            params: { organization },
            query: projectQuery,
            success: [RepositoryList, SecretStoreNotReadyBody],
            error: [...keyErrors, CodeHostUnavailableBody.pipe(HttpApiSchema.status(503))],
        }).annotateMerge(
            OpenApi.annotations({
                summary: "List the repositories a project's key can see",
                description:
                    "Answers every repository the key can see, each with its default branch, in one answer. Answers and fails like `checkConnection` does, except that a 503 for an installation that was uninstalled or suspended carries the reason `gone`, not `refused`.",
            }),
        ),
    )
    .add(
        HttpApiEndpoint.get("listFolder", "/organizations/:organization/folder", {
            params: { organization },
            query: folderQuery,
            success: [FolderList, SecretStoreNotReadyBody],
            error: [
                ...keyErrors,
                FolderNotFoundBody.pipe(HttpApiSchema.status(404)),
                CodeHostUnavailableBody.pipe(HttpApiSchema.status(503)),
            ],
        }).annotateMerge(
            OpenApi.annotations({
                summary: "List one folder of a repository at a branch",
                description:
                    "Answers the files and folders git tracks directly inside one folder of a repository at a branch, never the levels below it. Answers 200 with the code `SECRET_STORE_NOT_READY` while the organization's secret store is not prepared, 404 when the project is not the organization's or has no key or when the folder, branch or repository is not there for the key, and 503 when the secret store or the code host cannot be reached, the code host refuses the key, or the code host cut the folder short, which is never answered as an empty folder. A 503 for a folder cut short carries the reason `truncated`. A repository that tracks nothing answers 200 with no entries.",
            }),
        ),
    )
    .add(
        HttpApiEndpoint.put("saveKey", "/organizations/:organization/projects/:project/key", {
            params: projectAddress,
            payload: SaveKeyPayload,
            success: [SecretStoreNotReadyBody, HttpApiSchema.NoContent],
            error: projectKeyErrors,
        }).annotateMerge(
            OpenApi.annotations({
                summary: "Save the code host key of a project",
                description:
                    "Keeps the key, replacing any earlier one, and answers 204 with nothing: no answer carries a key. Answers 200 with the code `SECRET_STORE_NOT_READY` while the organization's secret store is not prepared, 404 when the project is not the organization's, and 503 when the secret store cannot be reached.",
            }),
        ),
    )
    .add(
        HttpApiEndpoint.delete("removeKey", "/organizations/:organization/projects/:project/key", {
            params: projectAddress,
            success: [SecretStoreNotReadyBody, HttpApiSchema.NoContent],
            error: projectKeyErrors,
        }).annotateMerge(
            OpenApi.annotations({
                summary: "Remove the code host key of a project",
                description:
                    "Removes the key and answers 204, also when the project had none. Answers 200 with the code `SECRET_STORE_NOT_READY` while the organization's secret store is not prepared, 404 when the project is not the organization's, and 503 when the secret store cannot be reached.",
            }),
        ),
    )
    .add(
        HttpApiEndpoint.post("requestRun", "/organizations/:organization/projects/:project/runs", {
            params: runProjectAddress,
            payload: RequestRunPayload,
            success: RequestedRun,
            error: [
                ActionUnknownBody.pipe(HttpApiSchema.status(400)),
                ProjectNotFoundBody.pipe(HttpApiSchema.status(404)),
                ProjectDeletingBody.pipe(HttpApiSchema.status(409)),
                NoRepositoryChosenBody.pipe(HttpApiSchema.status(409)),
            ],
        }).annotateMerge(
            OpenApi.annotations({
                summary: "Start a run on a project",
                description:
                    "Records the request with the repositories the project has chosen at that moment, which the run keeps whatever the project chooses later, and answers 200 with the run in `requested`. A request that repeats a request key already sent for the project answers the run that key made, in the state it has reached and with the repositories it has, and makes no other, also when both are sent at once and also when the project has no repository chosen by then. Fails with 400 and the code `ACTION_UNKNOWN` when the action is not one the broker has, before anything is made, with 404 and the code `PROJECT_NOT_FOUND` when the project is not the organization's, and with 409 and the code `PROJECT_DELETING` when its deletion has started or failed, or `NO_REPOSITORY_CHOSEN` when the project has none chosen and the request would make a new run; no run is made for any.",
            }),
        ),
    )
    .add(
        HttpApiEndpoint.get("listDocuments", "/organizations/:organization/projects/:project/runs/:run/documents", {
            params: runAddress,
            query: { stage: Schema.optional(StageName.annotate({ description: "Only this stage's documents." })) },
            success: RunDocuments,
            error: [
                ProjectNotFoundBody.pipe(HttpApiSchema.status(404)),
                RunNotFoundBody.pipe(HttpApiSchema.status(404)),
                SandboxUnavailableBody.pipe(HttpApiSchema.status(503)),
            ],
        }).annotateMerge(
            OpenApi.annotations({
                summary: "Read where a run stands and list the documents of its finished stages",
                description:
                    "Answers the run's state, its failure reason when it failed, the stage it is in, the stages it has finished and the documents those stages produced, read from the run's sandbox when asked. A stage that has not finished has no documents listed, so a run whose stage has not finished answers its state and stage with none. Fails with 404 and the code `PROJECT_NOT_FOUND` when the project is not the organization's or `RUN_NOT_FOUND` when the run is not the project's, and with 503 and the code `SANDBOX_UNAVAILABLE` when the run's sandbox cannot answer.",
            }),
        ),
    )
    .add(
        HttpApiEndpoint.get(
            "readDocument",
            "/organizations/:organization/projects/:project/runs/:run/documents/:stage/:name",
            {
                params: {
                    ...runAddress,
                    stage: StageName.annotate({ description: "The stage that produced the document." }),
                    name: DocumentName.annotate({ description: "The document's name, as `listDocuments` gives it." }),
                },
                success: RunDocument,
                error: [
                    ProjectNotFoundBody.pipe(HttpApiSchema.status(404)),
                    RunNotFoundBody.pipe(HttpApiSchema.status(404)),
                    DocumentNotFoundBody.pipe(HttpApiSchema.status(404)),
                    SandboxUnavailableBody.pipe(HttpApiSchema.status(503)),
                ],
            },
        ).annotateMerge(
            OpenApi.annotations({
                summary: "Read one document of a finished stage",
                description:
                    "Answers the document whole, read from the run's sandbox when asked. Fails with 404 and the code `DOCUMENT_NOT_FOUND` while the stage has not finished or when it made no document of that name, with `PROJECT_NOT_FOUND` or `RUN_NOT_FOUND` as `listDocuments` does, and with 503 and the code `SANDBOX_UNAVAILABLE` when the run's sandbox cannot answer.",
            }),
        ),
    )
    .annotateMerge(
        OpenApi.annotations({ title: "Broker", description: "What the product asks of the broker, per organization." }),
    ) {}

/** The broker contract: the product's calls to the service that holds project secrets, which `apps/broker` serves. */
export class BrokerApi extends HttpApi.make("broker")
    .add(BrokerGroup)
    .prefix("/broker")
    .annotateMerge(
        OpenApi.annotations({
            title: "RepoSandbox broker contract",
            version: "0.1.0",
            description:
                "What RepoSandbox asks of the broker, the service that holds project secrets and speaks to the code host: check a connection, list repositories, list one folder of a repository, save or remove a project's key, start a run on a project, and list and read the documents of a run's finished stages. Every call names its organization.",
        }),
    ) {}
