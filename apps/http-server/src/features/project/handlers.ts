import { Exclusion } from "@repo-sandbox/domain/code-host/model";
import { inOrganization } from "@repo-sandbox/domain/organization/operations";
import { carryOnInBackground } from "../../shared/deletion";
import { type Project, projectStatusOf } from "@repo-sandbox/domain/project/model";
import {
    changeExclusionOfProject,
    connectCodeHost,
    createProject,
    deleteProject,
    disconnectCodeHost,
    getProjectBySlug,
    listChosenRepositoriesOfProject,
    listExclusionsOfProject,
    listFolderOfProject,
    listProjects,
    listRepositoriesOfProject,
    retryProjectDeletion,
    saveChosenRepositoriesOfProject,
} from "@repo-sandbox/domain/project/operations";
import { Api } from "@repo-sandbox/http-api";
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
    ORGANIZATION_NOT_READY,
    PROJECT_DELETING,
    PROJECT_NAME_NEEDS_LETTERS_OR_DIGITS,
    PROJECT_NAME_TAKEN,
    PROJECT_NOT_FOUND,
    REPOSITORY_NOT_CHOSEN,
    REPOSITORY_NOT_REACHED,
} from "@repo-sandbox/http-api/error-codes";
import {
    CodeHostAlreadyConnectedBody,
    CodeHostBusyBody,
    CodeHostGoneBody,
    CodeHostKeyNotRemovedBody,
    CodeHostNotConnectedBody,
    CodeHostRefusedBody,
    CreateProjectOrganizationDeletingBody,
    CreateProjectOrganizationPreparingBody,
    DeletionNotFailedBody,
    FolderCutShortBody,
    FolderGoneBody,
    NamedChosenRepository,
    NamedChosenRepositoryList,
    NamedCodeHost,
    NamedExclusions,
    NamedFolder,
    NamedFolderEntry,
    NamedProject,
    NamedProjectList,
    NamedRepository,
    NamedRepositoryList,
    OrganizationNotReadyBody,
    ProjectDeletingBody,
    ProjectNameNeedsLettersOrDigitsBody,
    ProjectNameTakenBody,
    ProjectNotFoundBody,
    RepositoryNotChosenBody,
    RepositoryNotReachedBody,
} from "@repo-sandbox/http-api/project/group";
import { Effect } from "effect";
import { organizationNotFound, storageUnavailable } from "../../shared/failures";
import { HttpApiBuilder } from "effect/http-api";

/**
 * A project as the contract answers it, its status worked out from its code host connection at each answer.
 * @param project the domain's project
 * @returns the project's name, address name and status
 */
const namedProject = (project: Project) =>
    new NamedProject({ name: project.name, slug: project.slug, status: projectStatusOf(project) });

/**
 * `/organizations/{organization}/projects`: the organization the address names, its name and its projects in the order
 * the domain lists them, and creating one from a name; `/organizations/{organization}/projects/{project}`: one of them,
 * deleting it and retrying a deletion that failed, connecting and disconnecting its code host, the repositories its installation reaches, the repositories it analyses and saving them, one folder of one of them, and the files
 * and folders it excludes in one of them and excluding or including one. Every call acts for the organization its address names, and an address that names none is refused
 * as not found before anything is read or changed. The domain's failures keep no code; each becomes the contract's body
 * with its code here.
 */
export const ProjectHandlers = HttpApiBuilder.group(Api, "project", (handlers) =>
    handlers
        .handle("listOfOrganization", ({ params }) =>
            inOrganization(params.organization, (organization) =>
                listProjects.pipe(
                    Effect.map(
                        (projects) =>
                            new NamedProjectList({
                                organizationName: organization.name,
                                projects: projects.map(namedProject),
                            }),
                    ),
                ),
            ).pipe(
                Effect.catchTags({
                    OrganizationNotFound: organizationNotFound,
                    StorageUnavailable: storageUnavailable,
                }),
            ),
        )
        .handle("createInOrganization", ({ params, payload }) =>
            // The organization's status is checked where the project is saved, under a lock, so no project is left in an
            // organization being removed, which would lose it with the cloud resources the removal destroys.
            inOrganization(params.organization, () => createProject(payload.name).pipe(Effect.map(namedProject))).pipe(
                Effect.catchTags({
                    OrganizationNotFound: organizationNotFound,
                    OrganizationNotTakingProjects: ({ status }) =>
                        Effect.fail(
                            status === "preparing"
                                ? new CreateProjectOrganizationPreparingBody({
                                      code: CREATE_PROJECT_ORGANIZATION_PREPARING,
                                  })
                                : new CreateProjectOrganizationDeletingBody({
                                      code: CREATE_PROJECT_ORGANIZATION_DELETING,
                                  }),
                        ),
                    ProjectNameAlreadyUsed: () => Effect.fail(new ProjectNameTakenBody({ code: PROJECT_NAME_TAKEN })),
                    ProjectNameNeedsLettersOrDigits: () =>
                        Effect.fail(
                            new ProjectNameNeedsLettersOrDigitsBody({ code: PROJECT_NAME_NEEDS_LETTERS_OR_DIGITS }),
                        ),
                    StorageUnavailable: storageUnavailable,
                }),
            ),
        )
        .handle("getOfOrganization", ({ params }) =>
            inOrganization(params.organization, () =>
                getProjectBySlug(params.project).pipe(Effect.map(namedProject)),
            ).pipe(
                Effect.catchTags({
                    OrganizationNotFound: organizationNotFound,
                    ProjectNotFound: () => Effect.fail(new ProjectNotFoundBody({ code: PROJECT_NOT_FOUND })),
                    StorageUnavailable: storageUnavailable,
                }),
            ),
        )
        .handle("deleteOfOrganization", ({ params }) =>
            // The answer comes once the deletion is started; the secret store is asked after it, in the background.
            inOrganization(params.organization, () =>
                deleteProject(params.project).pipe(Effect.flatMap(carryOnInBackground)),
            ).pipe(
                Effect.catchTags({
                    OrganizationNotFound: organizationNotFound,
                    ProjectNotFound: () => Effect.fail(new ProjectNotFoundBody({ code: PROJECT_NOT_FOUND })),
                    // Starting without asking for a failed deletion never finds none to retry.
                    DeletionNotFailed: Effect.die,
                    StorageUnavailable: storageUnavailable,
                }),
            ),
        )
        .handle("retryDeletion", ({ params }) =>
            inOrganization(params.organization, () =>
                retryProjectDeletion(params.project).pipe(Effect.flatMap(carryOnInBackground)),
            ).pipe(
                Effect.catchTags({
                    OrganizationNotFound: organizationNotFound,
                    ProjectNotFound: () => Effect.fail(new ProjectNotFoundBody({ code: PROJECT_NOT_FOUND })),
                    DeletionNotFailed: () => Effect.fail(new DeletionNotFailedBody({ code: DELETION_NOT_FAILED })),
                    StorageUnavailable: storageUnavailable,
                }),
            ),
        )
        .handle("getCodeHost", ({ params }) =>
            inOrganization(params.organization, () =>
                getProjectBySlug(params.project).pipe(
                    Effect.map(
                        ({ codeHost }) =>
                            new NamedCodeHost({
                                appId: codeHost.appId,
                                installationId: codeHost.installationId,
                                connected: codeHost.connectedAt !== null,
                            }),
                    ),
                ),
            ).pipe(
                Effect.catchTags({
                    OrganizationNotFound: organizationNotFound,
                    ProjectNotFound: () => Effect.fail(new ProjectNotFoundBody({ code: PROJECT_NOT_FOUND })),
                    StorageUnavailable: storageUnavailable,
                }),
            ),
        )
        .handle("connectCodeHost", ({ params, payload }) =>
            inOrganization(params.organization, () => connectCodeHost(params.project, payload)).pipe(
                Effect.catchTags({
                    OrganizationNotFound: organizationNotFound,
                    ProjectNotFound: () => Effect.fail(new ProjectNotFoundBody({ code: PROJECT_NOT_FOUND })),
                    ProjectDeleting: () => Effect.fail(new ProjectDeletingBody({ code: PROJECT_DELETING })),
                    CodeHostAlreadyConnected: () =>
                        Effect.fail(new CodeHostAlreadyConnectedBody({ code: CODE_HOST_ALREADY_CONNECTED })),
                    OrganizationNotReady: () =>
                        Effect.fail(new OrganizationNotReadyBody({ code: ORGANIZATION_NOT_READY })),
                    CodeHostRefused: () => Effect.fail(new CodeHostRefusedBody({ code: CODE_HOST_REFUSED })),
                    CodeHostBusy: () => Effect.fail(new CodeHostBusyBody({ code: CODE_HOST_BUSY })),
                    CodeHostKeyNotRemoved: () =>
                        Effect.fail(new CodeHostKeyNotRemovedBody({ code: CODE_HOST_KEY_NOT_REMOVED })),
                    StorageUnavailable: storageUnavailable,
                }),
            ),
        )
        .handle("disconnectCodeHost", ({ params }) =>
            inOrganization(params.organization, () => disconnectCodeHost(params.project)).pipe(
                Effect.catchTags({
                    OrganizationNotFound: organizationNotFound,
                    ProjectNotFound: () => Effect.fail(new ProjectNotFoundBody({ code: PROJECT_NOT_FOUND })),
                    ProjectDeleting: () => Effect.fail(new ProjectDeletingBody({ code: PROJECT_DELETING })),
                    CodeHostKeyNotRemoved: () =>
                        Effect.fail(new CodeHostKeyNotRemovedBody({ code: CODE_HOST_KEY_NOT_REMOVED })),
                    StorageUnavailable: storageUnavailable,
                }),
            ),
        )
        .handle("listRepositories", ({ params }) =>
            inOrganization(params.organization, () =>
                listRepositoriesOfProject(params.project).pipe(
                    Effect.map(
                        (repositories) =>
                            new NamedRepositoryList({
                                repositories: repositories.map(
                                    ({ fullName, defaultBranch }) =>
                                        new NamedRepository({ name: fullName, defaultBranch }),
                                ),
                            }),
                    ),
                ),
            ).pipe(
                Effect.catchTags({
                    OrganizationNotFound: organizationNotFound,
                    ProjectNotFound: () => Effect.fail(new ProjectNotFoundBody({ code: PROJECT_NOT_FOUND })),
                    CodeHostNotConnected: () =>
                        Effect.fail(new CodeHostNotConnectedBody({ code: CODE_HOST_NOT_CONNECTED })),
                    OrganizationNotReady: () =>
                        Effect.fail(new OrganizationNotReadyBody({ code: ORGANIZATION_NOT_READY })),
                    CodeHostRefused: () => Effect.fail(new CodeHostRefusedBody({ code: CODE_HOST_REFUSED })),
                    CodeHostGone: () => Effect.fail(new CodeHostGoneBody({ code: CODE_HOST_GONE })),
                    CodeHostBusy: () => Effect.fail(new CodeHostBusyBody({ code: CODE_HOST_BUSY })),
                    StorageUnavailable: storageUnavailable,
                }),
            ),
        )
        .handle("listChosenRepositories", ({ params }) =>
            inOrganization(params.organization, () =>
                listChosenRepositoriesOfProject(params.project).pipe(
                    Effect.map(
                        (repositories) =>
                            new NamedChosenRepositoryList({
                                repositories: repositories.map(
                                    ({ fullName }) => new NamedChosenRepository({ name: fullName }),
                                ),
                            }),
                    ),
                ),
            ).pipe(
                Effect.catchTags({
                    OrganizationNotFound: organizationNotFound,
                    ProjectNotFound: () => Effect.fail(new ProjectNotFoundBody({ code: PROJECT_NOT_FOUND })),
                    StorageUnavailable: storageUnavailable,
                }),
            ),
        )
        .handle("saveChosenRepositories", ({ params, payload }) =>
            inOrganization(params.organization, () =>
                saveChosenRepositoriesOfProject(params.project, payload.repositories),
            ).pipe(
                Effect.catchTags({
                    OrganizationNotFound: organizationNotFound,
                    ProjectNotFound: () => Effect.fail(new ProjectNotFoundBody({ code: PROJECT_NOT_FOUND })),
                    ProjectDeleting: () => Effect.fail(new ProjectDeletingBody({ code: PROJECT_DELETING })),
                    CodeHostNotConnected: () =>
                        Effect.fail(new CodeHostNotConnectedBody({ code: CODE_HOST_NOT_CONNECTED })),
                    OrganizationNotReady: () =>
                        Effect.fail(new OrganizationNotReadyBody({ code: ORGANIZATION_NOT_READY })),
                    CodeHostRefused: () => Effect.fail(new CodeHostRefusedBody({ code: CODE_HOST_REFUSED })),
                    CodeHostGone: () => Effect.fail(new CodeHostGoneBody({ code: CODE_HOST_GONE })),
                    CodeHostBusy: () => Effect.fail(new CodeHostBusyBody({ code: CODE_HOST_BUSY })),
                    RepositoryNotReached: () =>
                        Effect.fail(new RepositoryNotReachedBody({ code: REPOSITORY_NOT_REACHED })),
                    StorageUnavailable: storageUnavailable,
                }),
            ),
        )
        .handle("listFolder", ({ params, query }) =>
            inOrganization(params.organization, () =>
                listFolderOfProject(params.project, query.repository, query.folder ?? "").pipe(
                    Effect.map(
                        (entries) =>
                            new NamedFolder({
                                entries: entries.map(({ name, kind }) => new NamedFolderEntry({ name, type: kind })),
                            }),
                    ),
                ),
            ).pipe(
                Effect.catchTags({
                    OrganizationNotFound: organizationNotFound,
                    ProjectNotFound: () => Effect.fail(new ProjectNotFoundBody({ code: PROJECT_NOT_FOUND })),
                    CodeHostNotConnected: () =>
                        Effect.fail(new CodeHostNotConnectedBody({ code: CODE_HOST_NOT_CONNECTED })),
                    OrganizationNotReady: () =>
                        Effect.fail(new OrganizationNotReadyBody({ code: ORGANIZATION_NOT_READY })),
                    CodeHostRefused: () => Effect.fail(new CodeHostRefusedBody({ code: CODE_HOST_REFUSED })),
                    CodeHostGone: () => Effect.fail(new CodeHostGoneBody({ code: CODE_HOST_GONE })),
                    CodeHostBusy: () => Effect.fail(new CodeHostBusyBody({ code: CODE_HOST_BUSY })),
                    FolderCutShort: () => Effect.fail(new FolderCutShortBody({ code: FOLDER_CUT_SHORT })),
                    FolderGone: () => Effect.fail(new FolderGoneBody({ code: FOLDER_GONE })),
                    StorageUnavailable: storageUnavailable,
                }),
            ),
        )
        .handle("listExclusions", ({ params, query }) =>
            inOrganization(params.organization, () =>
                listExclusionsOfProject(params.project, query.repository).pipe(
                    Effect.map((paths) => new NamedExclusions({ paths })),
                ),
            ).pipe(
                Effect.catchTags({
                    OrganizationNotFound: organizationNotFound,
                    ProjectNotFound: () => Effect.fail(new ProjectNotFoundBody({ code: PROJECT_NOT_FOUND })),
                    StorageUnavailable: storageUnavailable,
                }),
            ),
        )
        .handle("changeExclusion", ({ params, payload }) =>
            inOrganization(params.organization, () =>
                changeExclusionOfProject(
                    params.project,
                    new Exclusion({ repository: payload.repository, path: payload.path }),
                    payload.excluded,
                ),
            ).pipe(
                Effect.catchTags({
                    OrganizationNotFound: organizationNotFound,
                    ProjectNotFound: () => Effect.fail(new ProjectNotFoundBody({ code: PROJECT_NOT_FOUND })),
                    ProjectDeleting: () => Effect.fail(new ProjectDeletingBody({ code: PROJECT_DELETING })),
                    RepositoryNotChosen: () =>
                        Effect.fail(new RepositoryNotChosenBody({ code: REPOSITORY_NOT_CHOSEN })),
                    StorageUnavailable: storageUnavailable,
                }),
            ),
        ),
);
