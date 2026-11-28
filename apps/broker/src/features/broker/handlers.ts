import {
    ACTION_UNKNOWN,
    ActionUnknownBody,
    BrokerApi,
    CheckedConnection,
    CODE_HOST_UNAVAILABLE,
    CodeHostUnavailableBody,
    DOCUMENT_NOT_FOUND,
    DocumentNotFoundBody,
    FOLDER_NOT_FOUND,
    FolderList,
    FolderNotFoundBody,
    KEY_NOT_FOUND,
    KeyNotFoundBody,
    ListedDocument,
    ListedEntry,
    ListedRepository,
    NO_REPOSITORY_CHOSEN,
    NoRepositoryChosenBody,
    PROJECT_DELETING,
    PROJECT_NOT_FOUND,
    ProjectDeletingBody,
    ProjectNotFoundBody,
    RepositoryList,
    RequestedRun,
    RUN_NOT_FOUND,
    RunDocument,
    RunDocuments,
    RunNotFoundBody,
    SANDBOX_UNAVAILABLE,
    SandboxUnavailableBody,
    SECRET_STORE_NOT_READY,
    SECRET_STORE_UNAVAILABLE,
    SecretStoreNotReadyBody,
    SecretStoreUnavailableBody,
} from "@repo-sandbox/http-api/broker/group";
import type { CodeHostNotFound, CodeHostUnavailable, UnavailableReason } from "@repo-sandbox/code-host/code-host";
import type { SandboxUnavailable } from "@repo-sandbox/sandbox/sandbox";
import type { VaultUnavailable } from "@repo-sandbox/vault/vault";
import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";
import { listDocuments, readDocument } from "./documents";
import { checkConnection, listFolder, listRepositories, removeKey, requestRun, saveKey } from "./operations";
import { needsAPerson } from "./sandbox";

/** Not ready is a success of the contract: the caller is told the state and asks again later. */
const notReady = () => Effect.succeed(new SecretStoreNotReadyBody({ code: SECRET_STORE_NOT_READY }));
const noProject = () => Effect.fail(new ProjectNotFoundBody({ code: PROJECT_NOT_FOUND }));
const noKey = () => Effect.fail(new KeyNotFoundBody({ code: KEY_NOT_FOUND }));
const noFolder = () => Effect.fail(new FolderNotFoundBody({ code: FOLDER_NOT_FOUND }));
const deleting = () => Effect.fail(new ProjectDeletingBody({ code: PROJECT_DELETING }));
const noRepository = () => Effect.fail(new NoRepositoryChosenBody({ code: NO_REPOSITORY_CHOSEN }));
const noAction = () => Effect.fail(new ActionUnknownBody({ code: ACTION_UNKNOWN }));
const noRun = () => Effect.fail(new RunNotFoundBody({ code: RUN_NOT_FOUND }));
const noDocument = () => Effect.fail(new DocumentNotFoundBody({ code: DOCUMENT_NOT_FOUND }));
const sandboxUnavailable = (reason: "busy" | "refused" | "gone") =>
    Effect.fail(new SandboxUnavailableBody({ code: SANDBOX_UNAVAILABLE, reason }));

/**
 * What a folder or a repository not found means: a folder or a branch the code host does not have is `FOLDER_NOT_FOUND`,
 * while a repository the connection no longer reaches is the repository being gone, as when listing the repositories.
 */
const notFoundOfFolder = ({ path, commit }: CodeHostNotFound) =>
    path === undefined && commit === undefined
        ? Effect.fail(new CodeHostUnavailableBody({ code: CODE_HOST_UNAVAILABLE, reason: "gone" }))
        : noFolder();
/**
 * What a call tells when the secret store could not answer: the closed reason, never the store's message. A throttled
 * call is the quota being exceeded; the three refusals only a person fixes keep their word, so the caller does not ask
 * again.
 */
const storeUnavailable = ({ provider, reason, status }: VaultUnavailable) =>
    Effect.logWarning("The secret store could not answer").pipe(
        Effect.annotateLogs({ provider, reason, ...(status === undefined ? {} : { status }) }),
        Effect.andThen(
            Effect.fail(
                new SecretStoreUnavailableBody({
                    code: SECRET_STORE_UNAVAILABLE,
                    reason: reason === "throttled" ? "quota exceeded" : reason,
                }),
            ),
        ),
    );

/** What only a person fixes is refused; what time may fix is busy; a folder listed in part is told as such. */
const refusals: readonly UnavailableReason[] = ["unauthorized", "forbidden", "misconfigured"];

/**
 * What a call tells when the code host could not answer. A call that lists what an installation reaches also names the
 * reasons that mean the installation itself is gone, which only a person fixes on the code host: an installation that
 * was uninstalled is `misconfigured` and one that was suspended is `forbidden`, and both come with the key and ids of a
 * connection that was checked, so they mean the installation and not the ids.
 * @param gone the reasons this call tells as the installation being gone
 * @returns the translation of a code host failure into the contract's body
 */
const hostUnavailable =
    (gone: readonly UnavailableReason[] = []) =>
    ({ kind, reason, status }: CodeHostUnavailable) =>
        Effect.logWarning("The code host could not answer").pipe(
            Effect.annotateLogs({ kind, reason, ...(status === undefined ? {} : { status }) }),
            Effect.andThen(
                Effect.fail(
                    new CodeHostUnavailableBody({
                        code: CODE_HOST_UNAVAILABLE,
                        reason: gone.includes(reason)
                            ? "gone"
                            : reason === "truncated"
                              ? "truncated"
                              : refusals.includes(reason)
                                ? "refused"
                                : "busy",
                    }),
                ),
            ),
        );

/** The reasons a read of what an installation reaches tells as the installation being gone. */
const installationGone: readonly UnavailableReason[] = ["forbidden", "misconfigured"];

/**
 * What every call answers for finding the project and the secret store. The broker's own database
 * failing is the server's fault, not an answer of the contract, so it is a defect.
 */
const ofStore = {
    SecretStoreNotReady: notReady,
    ProjectNotFound: noProject,
    VaultUnavailable: storeUnavailable,
    StorageUnavailable: (failure: unknown) => Effect.die(failure),
};

/**
 * What a call answers for finding a run and reaching its sandbox: a sandbox that is gone, or an organization with no
 * sandbox group, is `gone`; a refusal only a person fixes is `refused`; the rest is `busy`. The broker's own database
 * failing is the server's fault, so it is a defect.
 */
const ofRun = {
    ProjectNotFound: noProject,
    RunNotFound: noRun,
    StorageUnavailable: (failure: unknown) => Effect.die(failure),
    SandboxGroupNotReady: () => sandboxUnavailable("gone"),
    RunSandboxNotFound: () => sandboxUnavailable("gone"),
    SandboxStopped: () => sandboxUnavailable("gone"),
    SandboxUnavailable: ({ provider, reason, status }: SandboxUnavailable) =>
        Effect.logWarning("The sandbox service could not answer").pipe(
            Effect.annotateLogs({ provider, reason, ...(status === undefined ? {} : { status }) }),
            Effect.andThen(sandboxUnavailable(needsAPerson(reason) ? "refused" : "busy")),
        ),
};

/**
 * `/organizations/{organization}`: the broker's calls, one per thing the product asks of it. The domain's failures keep no
 * code; each becomes the contract's body with its code here.
 */
export const BrokerHandlers = HttpApiBuilder.group(BrokerApi, "broker", (handlers) =>
    handlers
        .handle("checkConnection", ({ params, query }) =>
            checkConnection(params.organization, query.project).pipe(
                Effect.map((account) => new CheckedConnection({ account })),
                Effect.catchTags({ ...ofStore, SecretNotFound: noKey, CodeHostUnavailable: hostUnavailable() }),
            ),
        )
        .handle("listRepositories", ({ params, query }) =>
            listRepositories(params.organization, query.project).pipe(
                Effect.map(
                    (repositories) =>
                        new RepositoryList({
                            repositories: repositories.map(
                                ({ id, defaultBranch }) => new ListedRepository({ id, name: id, defaultBranch }),
                            ),
                        }),
                ),
                Effect.catchTags({
                    ...ofStore,
                    SecretNotFound: noKey,
                    CodeHostUnavailable: hostUnavailable(installationGone),
                }),
            ),
        )
        .handle("listFolder", ({ params, query }) =>
            listFolder(params.organization, query.project, query.repository, query.folder ?? "", query.branch).pipe(
                Effect.map(
                    (entries) =>
                        new FolderList({ entries: entries.map(({ path, type }) => new ListedEntry({ path, type })) }),
                ),
                Effect.catchTags({
                    ...ofStore,
                    SecretNotFound: noKey,
                    CodeHostNotFound: notFoundOfFolder,
                    CodeHostUnavailable: hostUnavailable(),
                }),
            ),
        )
        .handle("saveKey", ({ params, payload }) =>
            saveKey(params.organization, params.project, payload.key).pipe(Effect.catchTags(ofStore)),
        )
        .handle("removeKey", ({ params }) =>
            removeKey(params.organization, params.project).pipe(Effect.catchTags(ofStore)),
        )
        .handle("requestRun", ({ params, payload }) =>
            requestRun(params.organization, params.project, payload.requestKey, payload.action).pipe(
                Effect.map(({ id, state }) => new RequestedRun({ id, state })),
                Effect.catchTags({
                    ActionUnknown: noAction,
                    ProjectNotFound: noProject,
                    ProjectDeleting: deleting,
                    NoRepositoryChosen: noRepository,
                    StorageUnavailable: ofStore.StorageUnavailable,
                }),
            ),
        )
        .handle("listDocuments", ({ params, query }) =>
            listDocuments(params.organization, params.project, params.run, query.stage).pipe(
                Effect.map(
                    ({ run, done, current, documents }) =>
                        new RunDocuments({
                            state: run.state,
                            ...(run.failureReason === null ? {} : { failureReason: run.failureReason }),
                            stage: current,
                            stagesDone: done,
                            documents: documents.map(({ stage, name }) => new ListedDocument({ stage, name })),
                        }),
                ),
                Effect.catchTags(ofRun),
            ),
        )
        .handle("readDocument", ({ params }) =>
            readDocument(params.organization, params.project, params.run, params.stage, params.name).pipe(
                Effect.map((content) => new RunDocument({ stage: params.stage, name: params.name, content })),
                Effect.catchTags({ ...ofRun, DocumentNotFound: noDocument }),
            ),
        ),
);
