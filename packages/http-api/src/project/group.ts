import { CodeHostAppId, CodeHostInstallationId } from "@repo-sandbox/domain/code-host/model";
import { ProjectName, ProjectSlug, ProjectStatus } from "@repo-sandbox/domain/project/model";
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema, OpenApi } from "effect/http-api";
import { Audited } from "../middleware/audited";
import { RateLimited } from "../middleware/rate-limited";
import { DELETION_NOT_FAILED, PROJECT_DELETING, PROJECT_NOT_FOUND } from "../middleware/error-codes";
import { OrganizationNotFoundBody } from "../middleware/organization-not-found";
import { StorageUnavailableBody } from "../middleware/storage-unavailable";
import {
    CodeHostAlreadyConnectedBody,
    CodeHostBusyBody,
    CodeHostKeyNotRemovedBody,
    CodeHostRefusedBody,
    ConnectCodeHostPayload,
    OrganizationNotReadyBody,
} from "./connect-code-host";
import {
    CreateProjectOrganizationDeletingBody,
    CreateProjectOrganizationPreparingBody,
    CreateProjectPayload,
    ProjectNameNeedsLettersOrDigitsBody,
    ProjectNameTakenBody,
} from "./create-project";
import {
    NamedChosenRepository,
    NamedChosenRepositoryList,
    RepositoryNotChosenBody,
    RepositoryNotReachedBody,
    SaveChosenRepositoriesPayload,
} from "./chosen-repositories";
import { ChangeExclusionPayload, NamedExclusions } from "./exclusions";
import { FolderCutShortBody, FolderGoneBody, NamedFolder, NamedFolderEntry } from "./list-folder";
import { CodeHostGoneBody, CodeHostNotConnectedBody, NamedRepository, NamedRepositoryList } from "./list-repositories";

export {
    NamedChosenRepository,
    NamedChosenRepositoryList,
    RepositoryNotChosenBody,
    RepositoryNotReachedBody,
    SaveChosenRepositoriesPayload,
    ChangeExclusionPayload,
    NamedExclusions,
    OrganizationNotFoundBody,
    CodeHostAlreadyConnectedBody,
    CodeHostBusyBody,
    CodeHostGoneBody,
    CodeHostKeyNotRemovedBody,
    CodeHostNotConnectedBody,
    CodeHostRefusedBody,
    ConnectCodeHostPayload,
    CreateProjectPayload,
    FolderCutShortBody,
    FolderGoneBody,
    NamedFolder,
    NamedFolderEntry,
    NamedRepository,
    NamedRepositoryList,
    OrganizationNotReadyBody,
    CreateProjectOrganizationDeletingBody,
    CreateProjectOrganizationPreparingBody,
    ProjectNameNeedsLettersOrDigitsBody,
    ProjectNameTakenBody,
    StorageUnavailableBody,
};

/**
 * A project's link to its code host as every answer shows it: the two ids kept so far and whether the connection is
 * made. The private key is never part of it, because it is never read back.
 */
export class NamedCodeHost extends Schema.Class<NamedCodeHost>("repo-sandbox/http-api/groups/project/NamedCodeHost")(
    Schema.Struct({
        appId: Schema.NullOr(CodeHostAppId).annotate({
            description: "The App id kept for the project; null until one is kept.",
        }),
        installationId: Schema.NullOr(CodeHostInstallationId).annotate({
            description: "The installation id kept for the project; null until one is kept.",
        }),
        connected: Schema.Boolean.annotate({
            description: "Whether the code host accepted the credentials and the connection is made.",
        }),
    }).annotate({ description: "The ids kept for a project's code host connection and whether it is made." }),
) {}

/** One project of an organization, as every answer shows it: its name, address name and status, no identifier. */
export class NamedProject extends Schema.Class<NamedProject>("repo-sandbox/http-api/groups/project/NamedProject")(
    Schema.Struct({
        name: ProjectName.pipe(
            Schema.annotateEncoded({ description: "What people call the project inside their organization." }),
        ),
        slug: ProjectSlug.annotate({
            description: "The project's address name, which a client opens its page at.",
        }),
        status: ProjectStatus.annotate({
            description:
                "`deleting` while the project's deletion is under way and `deletion failed` once removing its secrets gave up, both kept with the project; otherwise `configured` once its code host is connected and `needs setup` when it is not, also while its ids are kept and the connection is not made. While deleting or after a deletion failed, nothing about the project changes except a retry of its deletion.",
        }),
    }).annotate({ description: "A project of the organization, by its name, address name and status." }),
) {}

/** What `/api/organizations/{organization}/projects` answers: the organization's name and its projects, with no identifier. */
export class NamedProjectList extends Schema.Class<NamedProjectList>(
    "repo-sandbox/http-api/groups/project/NamedProjectList",
)(
    Schema.Struct({
        organizationName: Schema.String.annotate({
            description: "The name of the organization the projects belong to.",
        }),
        projects: Schema.Array(NamedProject).annotate({
            description:
                "Every project of the organization, alphabetical by name ignoring case; empty when it has none.",
        }),
    }).annotate({ description: "The organization's name and its projects, by name, address name and status." }),
) {}

/** What `/api/organizations/{organization}/projects/{project}` answers with 404: the code of the failure and nothing a person would read. */
export class ProjectNotFoundBody extends Schema.Class<ProjectNotFoundBody>(
    "repo-sandbox/http-api/groups/project/ProjectNotFoundBody",
)(
    Schema.Struct({
        code: Schema.Literal(PROJECT_NOT_FOUND).annotate({
            description:
                "Always `PROJECT_NOT_FOUND`: the organization has no project with this address, because there is none, it is another organization's, or it is gone.",
        }),
    }).annotate({ description: "The failure of a call that names a project the organization does not have." }),
) {}

/** What `/api/organizations/{organization}/projects/{project}/deletion` answers with 409: there is no failed deletion to retry. */
export class DeletionNotFailedBody extends Schema.Class<DeletionNotFailedBody>(
    "repo-sandbox/http-api/groups/project/DeletionNotFailedBody",
)(
    Schema.Struct({
        code: Schema.Literal(DELETION_NOT_FAILED).annotate({
            description:
                "Always `DELETION_NOT_FAILED`: the project's deletion has not failed, because it was never started or is under way.",
        }),
    }).annotate({ description: "The refusal of a retry of a deletion that has not failed." }),
) {}

/** What a change to a project answers with 409 once its deletion has started or failed: the code and nothing a person would read. */
export class ProjectDeletingBody extends Schema.Class<ProjectDeletingBody>(
    "repo-sandbox/http-api/groups/project/ProjectDeletingBody",
)(
    Schema.Struct({
        code: Schema.Literal(PROJECT_DELETING).annotate({
            description:
                "Always `PROJECT_DELETING`: the project's deletion has started or failed, so it takes no change.",
        }),
    }).annotate({ description: "The refusal of a change to a project whose deletion has started, with its code." }),
) {}

/** The address of an organization, as every endpoint under `/organizations/:organization` takes it. */
const organizationAddress = {
    organization: Schema.String.annotate({
        description: "The organization's address name; text that is not an address name names no organization.",
    }),
};

/** The address of one project of an organization, by the address names of both. */
const namedProjectAddress = {
    ...organizationAddress,
    project: Schema.String.annotate({
        description:
            "The project's address name within the organization; text that is not an address name, such as a name with capitals or spaces, names no project.",
    }),
};

/**
 * Endpoints about an organization's projects: `client.project.listOfOrganization()`,
 * `client.project.createInOrganization()`, `client.project.getOfOrganization()`,
 * `client.project.deleteOfOrganization()`, `client.project.getCodeHost()`,
 * `client.project.connectCodeHost()`, `client.project.disconnectCodeHost()`, `client.project.listRepositories()`,
 * `client.project.listFolder()`, `client.project.listExclusions()` and `client.project.changeExclusion()`.
 */
export class ProjectGroup extends HttpApiGroup.make("project")
    .add(
        HttpApiEndpoint.get("listOfOrganization", "/organizations/:organization/projects", {
            params: organizationAddress,
            success: NamedProjectList,
            error: [
                OrganizationNotFoundBody.pipe(HttpApiSchema.status(404)),
                StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
            ],
        }).annotateMerge(
            OpenApi.annotations({
                summary: "List the projects of the organization an address names",
                description:
                    "Answers the organization's name and its projects with their names, address names and statuses and no identifier, alphabetical by name ignoring case. Fails with 404 when no organization has the address name and with 503 while the store cannot be reached.",
            }),
        ),
    )
    .add(
        HttpApiEndpoint.post("createInOrganization", "/organizations/:organization/projects", {
            params: organizationAddress,
            payload: CreateProjectPayload,
            success: NamedProject.pipe(HttpApiSchema.status(201)),
            error: [
                OrganizationNotFoundBody.pipe(HttpApiSchema.status(404)),
                ProjectNameTakenBody.pipe(HttpApiSchema.status(409)),
                CreateProjectOrganizationPreparingBody.pipe(HttpApiSchema.status(409)),
                CreateProjectOrganizationDeletingBody.pipe(HttpApiSchema.status(409)),
                ProjectNameNeedsLettersOrDigitsBody.pipe(HttpApiSchema.status(422)),
                StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
            ],
        })
            .annotateMerge(
                OpenApi.annotations({
                    summary: "Create a project from a name in the organization an address names",
                    description:
                        "Creates a project in the organization and answers its name, address name and status, with no identifier. Fails with 404 when no organization has the address name, with 409 and the code `PROJECT_NAME_TAKEN` when a project of the organization already has the name, whatever its case `CREATE_PROJECT_ORGANIZATION_PREPARING` while the organization is preparing, or `CREATE_PROJECT_ORGANIZATION_DELETING` while it is being deleted or its deletion failed, and no project is created, with 422 when the name has no letter or digit of the Latin alphabet, and with 503 while the store cannot be reached.",
                }),
            )
            .annotate(Audited, ["project created"]),
    )
    .add(
        HttpApiEndpoint.get("getOfOrganization", "/organizations/:organization/projects/:project", {
            params: namedProjectAddress,
            success: NamedProject,
            error: [
                OrganizationNotFoundBody.pipe(HttpApiSchema.status(404)),
                ProjectNotFoundBody.pipe(HttpApiSchema.status(404)),
                StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
            ],
        }).annotateMerge(
            OpenApi.annotations({
                summary: "Get one project of the organization an address names",
                description:
                    "Answers the project's name, address name and status and no identifier. Fails with 404 and the code `ORGANIZATION_NOT_FOUND` when no organization has the address name, with 404 and the code `PROJECT_NOT_FOUND` when the organization has no project with the address name, whatever the address holds, and with 503 while the store cannot be reached.",
            }),
        ),
    )
    .add(
        HttpApiEndpoint.delete("deleteOfOrganization", "/organizations/:organization/projects/:project", {
            params: namedProjectAddress,
            success: HttpApiSchema.NoContent,
            error: [
                OrganizationNotFoundBody.pipe(HttpApiSchema.status(404)),
                ProjectNotFoundBody.pipe(HttpApiSchema.status(404)),
                StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
            ],
        })
            .annotateMerge(
                OpenApi.annotations({
                    summary: "Delete one project of the organization an address names",
                    description:
                        "Starts the deletion of the project and answers 204 at once: the project's status becomes `deleting` and its connection, exclusions and key are removed after the answer, retried with growing waits for about ten minutes, after which the project is gone and its name can be used for a new project, or its status becomes `deletion failed`. A project already deleting is answered 204 and removed once. Fails with 404 and the code `ORGANIZATION_NOT_FOUND` when no organization has the address name, with 404 and the code `PROJECT_NOT_FOUND` when the organization has no project with the address name, whatever the address holds, and with 503 while the store cannot be reached.",
                }),
            )
            .annotate(Audited, ["deletion started"]),
    )
    .add(
        HttpApiEndpoint.post("retryDeletion", "/organizations/:organization/projects/:project/deletion", {
            params: namedProjectAddress,
            success: HttpApiSchema.NoContent,
            error: [
                OrganizationNotFoundBody.pipe(HttpApiSchema.status(404)),
                ProjectNotFoundBody.pipe(HttpApiSchema.status(404)),
                DeletionNotFailedBody.pipe(HttpApiSchema.status(409)),
                StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
            ],
        })
            .annotateMerge(
                OpenApi.annotations({
                    summary: "Retry the deletion of a project whose deletion failed",
                    description:
                        "Starts the removal again as a new attempt and answers 204 at once, the project's status becoming `deleting`. A project already deleting is answered 204 and removed once. Fails with 404 and the code `ORGANIZATION_NOT_FOUND` or `PROJECT_NOT_FOUND` when the address names none, with 409 and the code `DELETION_NOT_FAILED` when the project's deletion has not failed, and with 503 while the store cannot be reached.",
                }),
            )
            .annotate(Audited, ["deletion started"]),
    )
    .add(
        HttpApiEndpoint.get("getCodeHost", "/organizations/:organization/projects/:project/code-host", {
            params: namedProjectAddress,
            success: NamedCodeHost,
            error: [
                OrganizationNotFoundBody.pipe(HttpApiSchema.status(404)),
                ProjectNotFoundBody.pipe(HttpApiSchema.status(404)),
                StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
            ],
        }).annotateMerge(
            OpenApi.annotations({
                summary: "Get the code host connection of one project",
                description:
                    "Answers the App id and the installation id kept for the project, each null until kept, and whether the connection is made. The private key is never answered. Fails with 404 and the code `ORGANIZATION_NOT_FOUND` or `PROJECT_NOT_FOUND` when the address names none, and with 503 while the store cannot be reached.",
            }),
        ),
    )
    .add(
        HttpApiEndpoint.put("connectCodeHost", "/organizations/:organization/projects/:project/code-host", {
            params: namedProjectAddress,
            payload: ConnectCodeHostPayload,
            success: HttpApiSchema.NoContent,
            error: [
                OrganizationNotFoundBody.pipe(HttpApiSchema.status(404)),
                ProjectNotFoundBody.pipe(HttpApiSchema.status(404)),
                CodeHostAlreadyConnectedBody.pipe(HttpApiSchema.status(409)),
                ProjectDeletingBody.pipe(HttpApiSchema.status(409)),
                OrganizationNotReadyBody.pipe(HttpApiSchema.status(409)),
                CodeHostRefusedBody.pipe(HttpApiSchema.status(422)),
                CodeHostBusyBody.pipe(HttpApiSchema.status(503)),
                CodeHostKeyNotRemovedBody.pipe(HttpApiSchema.status(503)),
                StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
            ],
        })
            .annotateMerge(
                OpenApi.annotations({
                    summary: "Connect a project to its code host",
                    description:
                        "Keeps the two ids, keeps the private key in the organization's secret store and asks the code host to accept them, then answers 204: the connection is made and the key is never answered back. When the code host does not accept them, or anything after the key was kept fails, the key is removed again and nothing is connected; the ids stay. Fails with 404 and the code `ORGANIZATION_NOT_FOUND` or `PROJECT_NOT_FOUND` when the address names none, with 409 and the code `CODE_HOST_ALREADY_CONNECTED` when the connection is made, `PROJECT_DELETING` when the project's deletion has started or failed, or `ORGANIZATION_NOT_READY` while the organization is still being prepared, with 422 and the code `CODE_HOST_REFUSED` when the code host does not accept the credentials, and with 503 and the code `CODE_HOST_BUSY` when the code host or the secret store cannot answer, `CODE_HOST_KEY_NOT_REMOVED` when the key may still be kept, or `STORAGE_UNAVAILABLE` while the store cannot be reached.",
                }),
            )
            .annotate(Audited, ["code host connection started", "code host connected"])
            .annotate(RateLimited, "code-host"),
    )
    .add(
        HttpApiEndpoint.delete("disconnectCodeHost", "/organizations/:organization/projects/:project/code-host", {
            params: namedProjectAddress,
            success: HttpApiSchema.NoContent,
            error: [
                OrganizationNotFoundBody.pipe(HttpApiSchema.status(404)),
                ProjectNotFoundBody.pipe(HttpApiSchema.status(404)),
                ProjectDeletingBody.pipe(HttpApiSchema.status(409)),
                CodeHostKeyNotRemovedBody.pipe(HttpApiSchema.status(503)),
                StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
            ],
        })
            .annotateMerge(
                OpenApi.annotations({
                    summary: "Disconnect a project from its code host",
                    description:
                        "Removes the private key from the organization's secret store and then ends the connection, so the project reads as not connected; the two ids stay, the repositories the project analyses go with the connection together with what was excluded in them, and nothing is changed on the code host. Answers 204, also for a connection already ended, so two calls at once end in one and only the call that ended it is recorded. Fails with 404 and the code `ORGANIZATION_NOT_FOUND` or `PROJECT_NOT_FOUND` when the address names none, whatever organization the project belongs to, with 409 and the code `PROJECT_DELETING` when the project's deletion has started or failed, with 503 and the code `CODE_HOST_KEY_NOT_REMOVED` when the key could not be removed, and then the connection is as it was and a retry finishes the disconnection, and with 503 and the code `STORAGE_UNAVAILABLE` while the store cannot be reached.",
                }),
            )
            .annotate(Audited, ["code host disconnected"])
            .annotate(RateLimited, "code-host"),
    )
    .add(
        HttpApiEndpoint.get("listRepositories", "/organizations/:organization/projects/:project/repositories", {
            params: namedProjectAddress,
            success: NamedRepositoryList,
            error: [
                OrganizationNotFoundBody.pipe(HttpApiSchema.status(404)),
                ProjectNotFoundBody.pipe(HttpApiSchema.status(404)),
                CodeHostNotConnectedBody.pipe(HttpApiSchema.status(409)),
                OrganizationNotReadyBody.pipe(HttpApiSchema.status(409)),
                CodeHostRefusedBody.pipe(HttpApiSchema.status(422)),
                CodeHostGoneBody.pipe(HttpApiSchema.status(422)),
                CodeHostBusyBody.pipe(HttpApiSchema.status(503)),
                StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
            ],
        })
            .annotate(RateLimited, "code-host")
            .annotateMerge(
                OpenApi.annotations({
                    summary: "List the repositories a project's installation reaches",
                    description:
                        "Reads the repositories the project's installation reaches from the code host each time, never from a copy, and answers every one of them with its default branch, alphabetical by full name ignoring case, none cut off. Fails with 404 and the code `ORGANIZATION_NOT_FOUND` or `PROJECT_NOT_FOUND` when the address names none, with 409 and the code `CODE_HOST_NOT_CONNECTED` when the project has no connection, and nothing is read from the code host, or `ORGANIZATION_NOT_READY` while the organization is still being prepared, with 422 and the code `CODE_HOST_REFUSED` when the code host does not accept the project's credentials or `CODE_HOST_GONE` when the App was uninstalled or suspended on the code host, and with 503 and the code `CODE_HOST_BUSY` when the code host or the secret store cannot answer, or `STORAGE_UNAVAILABLE` while the store cannot be reached. A failed read, also of a later page, is never answered as a shorter or empty list.",
                }),
            ),
    )
    .add(
        HttpApiEndpoint.get(
            "listChosenRepositories",
            "/organizations/:organization/projects/:project/chosen-repositories",
            {
                params: namedProjectAddress,
                success: NamedChosenRepositoryList,
                error: [
                    OrganizationNotFoundBody.pipe(HttpApiSchema.status(404)),
                    ProjectNotFoundBody.pipe(HttpApiSchema.status(404)),
                    StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
                ],
            },
        ).annotateMerge(
            OpenApi.annotations({
                summary: "List the repositories a project analyses",
                description:
                    "Answers the repositories the project has chosen to analyse, each by its full name and nothing else, alphabetical by full name ignoring case. Nothing is asked of the code host. It answers what the project keeps, which is none after a disconnection, except for a set that existed before this change shipped. Fails with 404 and the code `ORGANIZATION_NOT_FOUND` or `PROJECT_NOT_FOUND` when the address names none, another organization's project included, and with 503 and the code `STORAGE_UNAVAILABLE` while the store cannot be reached.",
            }),
        ),
    )
    .add(
        HttpApiEndpoint.put(
            "saveChosenRepositories",
            "/organizations/:organization/projects/:project/chosen-repositories",
            {
                params: namedProjectAddress,
                payload: SaveChosenRepositoriesPayload,
                success: HttpApiSchema.NoContent,
                error: [
                    OrganizationNotFoundBody.pipe(HttpApiSchema.status(404)),
                    ProjectNotFoundBody.pipe(HttpApiSchema.status(404)),
                    CodeHostNotConnectedBody.pipe(HttpApiSchema.status(409)),
                    OrganizationNotReadyBody.pipe(HttpApiSchema.status(409)),
                    ProjectDeletingBody.pipe(HttpApiSchema.status(409)),
                    CodeHostRefusedBody.pipe(HttpApiSchema.status(422)),
                    CodeHostGoneBody.pipe(HttpApiSchema.status(422)),
                    RepositoryNotReachedBody.pipe(HttpApiSchema.status(422)),
                    CodeHostBusyBody.pipe(HttpApiSchema.status(503)),
                    StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
                ],
            },
        )
            .annotate(RateLimited, "code-host")
            .annotate(Audited, ["repositories saved"])
            .annotateMerge(
                OpenApi.annotations({
                    summary: "Save the repositories a project analyses",
                    description:
                        "Keeps exactly the given repositories as the set the project analyses, saved as a whole, and answers 204, also when the set is the one already kept, which changes nothing and records nothing. Each must be a repository the project's installation reaches, read from the code host now; a repository left out of the set is removed with what was excluded in it, and one added starts with no exclusion, even one kept for it earlier, so choosing a repository again always starts with none. The save is recorded as `repositories saved` with no name, only when the set changed. Fails with 404 and the code `ORGANIZATION_NOT_FOUND` or `PROJECT_NOT_FOUND` when the address names none, with 409 and the code `CODE_HOST_NOT_CONNECTED` when the project has no connection, `ORGANIZATION_NOT_READY` while the organization is still being prepared, or `PROJECT_DELETING` when the project's deletion has started or failed, with 422 and the code `REPOSITORY_NOT_REACHED` when a name is not reached by the installation, and then the project's set is unchanged, `CODE_HOST_REFUSED` when the code host does not accept the project's credentials or `CODE_HOST_GONE` when the App was uninstalled or suspended, and with 503 and the code `CODE_HOST_BUSY` when the code host or the secret store cannot answer, or `STORAGE_UNAVAILABLE` while the store cannot be reached.",
                }),
            ),
    )
    .add(
        HttpApiEndpoint.get("listFolder", "/organizations/:organization/projects/:project/folder", {
            params: namedProjectAddress,
            query: {
                repository: Schema.NonEmptyString.annotate({
                    description: "The repository's full name, `owner/name`, as `listRepositories` gives it.",
                }),
                folder: Schema.optional(
                    Schema.String.annotate({
                        description:
                            "The folder's path from the repository's root, with `/` between names; the first level when absent.",
                    }),
                ),
            },
            success: NamedFolder,
            error: [
                OrganizationNotFoundBody.pipe(HttpApiSchema.status(404)),
                ProjectNotFoundBody.pipe(HttpApiSchema.status(404)),
                CodeHostNotConnectedBody.pipe(HttpApiSchema.status(409)),
                OrganizationNotReadyBody.pipe(HttpApiSchema.status(409)),
                CodeHostRefusedBody.pipe(HttpApiSchema.status(422)),
                CodeHostGoneBody.pipe(HttpApiSchema.status(422)),
                FolderGoneBody.pipe(HttpApiSchema.status(422)),
                CodeHostBusyBody.pipe(HttpApiSchema.status(503)),
                FolderCutShortBody.pipe(HttpApiSchema.status(503)),
                StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
            ],
        })
            .annotate(RateLimited, "code-host")
            .annotateMerge(
                OpenApi.annotations({
                    summary: "List one folder of a repository of a project's installation",
                    description:
                        "Reads the files and folders git tracks directly inside one folder of a repository on its default branch from the code host each time, never from a copy and never the levels below, and answers them folders before files, each alphabetical by name ignoring case, none cut off. A repository that tracks nothing answers no entries. Opening files changes nothing on the project. Fails with 404 and the code `ORGANIZATION_NOT_FOUND` or `PROJECT_NOT_FOUND` when the address names none, another organization's project included, with 409 and the code `CODE_HOST_NOT_CONNECTED` when the project has no connection, and nothing is read from the code host, or `ORGANIZATION_NOT_READY` while the organization is still being prepared, with 422 and the code `CODE_HOST_REFUSED` when the code host does not accept the project's credentials or `CODE_HOST_GONE` when the App was uninstalled or suspended or no longer reaches the repository, `FOLDER_GONE` when the repository is reached but the folder is no longer on its default branch, and with 503 and the code `CODE_HOST_BUSY` when the code host or the secret store cannot answer, `FOLDER_CUT_SHORT` when the code host listed the folder only in part, or `STORAGE_UNAVAILABLE` while the store cannot be reached. A failed read is never answered as a shorter or empty list.",
                }),
            ),
    )
    .add(
        HttpApiEndpoint.get("listExclusions", "/organizations/:organization/projects/:project/exclusions", {
            params: namedProjectAddress,
            query: {
                repository: Schema.NonEmptyString.annotate({
                    description: "The repository's full name, `owner/name`, as `listRepositories` gives it.",
                }),
            },
            success: NamedExclusions,
            error: [
                OrganizationNotFoundBody.pipe(HttpApiSchema.status(404)),
                ProjectNotFoundBody.pipe(HttpApiSchema.status(404)),
                StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
            ],
        }).annotateMerge(
            OpenApi.annotations({
                summary: "List the files and folders a project has excluded in one repository",
                description:
                    "Answers the paths excluded in the repository, from its root and in no order, none of them inside another that is listed. Nothing is asked of the code host, so a repository the installation no longer reaches keeps its exclusions. Fails with 404 and the code `ORGANIZATION_NOT_FOUND` or `PROJECT_NOT_FOUND` when the address names none, another organization's project included, with 409 and the code `PROJECT_DELETING` when the project's deletion has started or failed, and with 503 while the store cannot be reached.",
            }),
        ),
    )
    .add(
        HttpApiEndpoint.put("changeExclusion", "/organizations/:organization/projects/:project/exclusions", {
            params: namedProjectAddress,
            payload: ChangeExclusionPayload,
            success: HttpApiSchema.NoContent,
            error: [
                OrganizationNotFoundBody.pipe(HttpApiSchema.status(404)),
                ProjectNotFoundBody.pipe(HttpApiSchema.status(404)),
                ProjectDeletingBody.pipe(HttpApiSchema.status(409)),
                RepositoryNotChosenBody.pipe(HttpApiSchema.status(409)),
                StorageUnavailableBody.pipe(HttpApiSchema.status(503)),
            ],
        })
            .annotateMerge(
                OpenApi.annotations({
                    summary: "Exclude a file or folder of a repository from analysis, or include it again",
                    description:
                        "Sets one path of one repository as excluded or included and answers 204, also when nothing changes, so of two calls at once for a path the later one ends the state. Excluding a folder drops what was excluded inside it, and excluding a path inside an excluded folder keeps nothing, because the folder covers it. The change is recorded as `exclusions changed` with no path, only when something changed. Fails with 404 and the code `ORGANIZATION_NOT_FOUND` or `PROJECT_NOT_FOUND` when the address names none, another organization's project included, with 409 and the code `PROJECT_DELETING` when the project's deletion has started or failed or `REPOSITORY_NOT_CHOSEN` when the project has not chosen the repository and a path is to be excluded in it, and nothing is kept, and with 503 while the store cannot be reached.",
                }),
            )
            .annotate(Audited, ["exclusions changed"]),
    )
    .annotateMerge(OpenApi.annotations({ title: "Projects", description: "The projects of an organization." })) {}
