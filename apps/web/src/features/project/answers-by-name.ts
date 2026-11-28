import { ORGANIZATION_NOT_FOUND } from "@repo-sandbox/http-api/error-codes";
import type { ListedOrganization } from "@repo-sandbox/http-api/organization/group";
import {
    ChangeExclusionPayload,
    ConnectCodeHostPayload,
    SaveChosenRepositoriesPayload,
    type NamedProject as ApiProject,
} from "@repo-sandbox/http-api/project/group";
import { Effect, Schema } from "effect";
import { ApiClient } from "@/lib/api-client";
import { hasCode } from "@/lib/error-message";

// Every answer about projects is read at an organization's address name and, for one project, at its own: the identifier
// of a project or an organization never reaches a screen, so each is known by its address name.

/** A project as the screens read it. */
export type NamedProject = {
    readonly name: string;
    readonly addressName: string;
    /** Where it stands: deleting or deletion failed once a deletion started, otherwise configured once its code host is connected and needing setup before. */
    readonly status: ApiProject["status"];
};

/** An organization as the screens read it, with its projects already in the order to show. */
export type OrganizationAnswer = {
    readonly name: string;
    readonly addressName: string;
    /** Where its preparation or its removal stands. */
    readonly status: ListedOrganization["status"];
    /** Why its preparation or its removal failed; undefined unless its status is `failed` or `deletion failed`. */
    readonly failureReason: ListedOrganization["failureReason"];
    readonly projects: readonly NamedProject[];
};

/**
 * Whether a failed call failed with the organization's not found code, as the api answers an address that names no
 * organization.
 * @param error what a failed call rejected with
 * @returns true when no organization has the address name
 */
export const isOrganizationNotFound = (error: unknown) => hasCode(error, ORGANIZATION_NOT_FOUND);

/**
 * A project as the screens read it, from what the api answers.
 * @param project the api's project
 * @returns the project known by its address name, with its status
 */
const named = ({ name, slug, status }: ApiProject): NamedProject => ({ name, addressName: slug, status });

/**
 * Reads an organization and its projects by the organization's address name.
 * @param organization the organization's address name
 * @returns the organization's name, address name, status and, when it failed, its reason, and its projects as the api lists them, A to Z ignoring
 * case; it fails with the organization's not found code when none has the address name, and with the storage code when
 * the store cannot be reached
 */
export const listProjectsOfOrganization = (
    organization: string,
): Effect.Effect<OrganizationAnswer, unknown, ApiClient> =>
    Effect.gen(function* () {
        const client = yield* ApiClient;
        const [found, list] = yield* Effect.all(
            [
                client.organization.get({ params: { organization } }),
                client.project.listOfOrganization({ params: { organization } }),
            ],
            { concurrency: "unbounded" },
        );
        return {
            name: found.name,
            addressName: found.slug,
            status: found.status,
            failureReason: found.failureReason,
            projects: list.projects.map(named),
        };
    });

/**
 * Reads one project by its organization's address name and its own.
 * @param organization the organization's address name
 * @param project the project's address name
 * @returns the project with its status; it fails with the organization's or the project's not found code
 */
export const showProject = (organization: string, project: string): Effect.Effect<NamedProject, unknown, ApiClient> =>
    Effect.gen(function* () {
        const client = yield* ApiClient;
        return named(yield* client.project.getOfOrganization({ params: { organization, project } }));
    });

/**
 * Deletes one project by its organization's address name and its own.
 * @param organization the organization's address name
 * @param project the project's address name
 * @returns done when the deletion has started, the project going once its secrets are removed; it fails with the organization's or the project's not found code
 */
export const deleteProjectNamed = (organization: string, project: string): Effect.Effect<void, unknown, ApiClient> =>
    Effect.gen(function* () {
        const client = yield* ApiClient;
        yield* client.project.deleteOfOrganization({ params: { organization, project } });
    });

/**
 * Starts the removal of a project whose deletion failed again.
 * @param organization the organization's address name
 * @param project the project's address name
 * @returns done when the removal has started; it fails with the code that says the deletion had not failed, or the
 * project was not there
 */
export const retryDeletionNamed = (organization: string, project: string): Effect.Effect<void, unknown, ApiClient> =>
    Effect.gen(function* () {
        const client = yield* ApiClient;
        yield* client.project.retryDeletion({ params: { organization, project } });
    });

/**
 * A project's code host connection as the screens read it: the two ids kept so far, empty while none is kept, and
 * whether the connection is made. The private key is never part of it.
 */
export type CodeHostAnswer = {
    readonly appId: string;
    readonly installationId: string;
    readonly connected: boolean;
};

/**
 * Reads the code host connection of one project by its organization's address name and its own.
 * @param organization the organization's address name
 * @param project the project's address name
 * @returns the connection; it fails with the organization's or the project's not found code
 */
export const showCodeHost = (
    organization: string,
    project: string,
): Effect.Effect<CodeHostAnswer, unknown, ApiClient> =>
    Effect.gen(function* () {
        const client = yield* ApiClient;
        const found = yield* client.project.getCodeHost({ params: { organization, project } });
        return { appId: found.appId ?? "", installationId: found.installationId ?? "", connected: found.connected };
    });

/**
 * Connects one project to its code host with the two ids and the private key, which goes in and is never answered back.
 * @param organization the organization's address name
 * @param project the project's address name
 * @param credentials the App id, the installation id and the private key as typed
 * @returns done once the code host accepted them; it fails with the code that says if the code host refused them, could
 * not answer, or the key may still be kept
 */
export const connectCodeHostNamed = (
    organization: string,
    project: string,
    credentials: { readonly appId: string; readonly installationId: string; readonly privateKey: string },
): Effect.Effect<void, unknown, ApiClient> =>
    Effect.gen(function* () {
        const client = yield* ApiClient;
        const payload = yield* Schema.decodeEffect(ConnectCodeHostPayload)(credentials);
        yield* client.project.connectCodeHost({ params: { organization, project }, payload });
    });

/**
 * Disconnects one project from its code host: the key is removed and the connection ended, and the ids stay.
 * @param organization the organization's address name
 * @param project the project's address name
 * @returns done once the connection is ended, also when it already was; it fails with the code that says if the key
 * could not be removed, so nothing changed
 */
export const disconnectCodeHostNamed = (
    organization: string,
    project: string,
): Effect.Effect<void, unknown, ApiClient> =>
    Effect.gen(function* () {
        const client = yield* ApiClient;
        yield* client.project.disconnectCodeHost({ params: { organization, project } });
    });

/** A repository the project's installation reaches as the screens read it: its full name and its default branch. */
export type RepositoryAnswer = {
    readonly fullName: string;
    readonly defaultBranch: string;
};

/**
 * Reads the repositories the installation of one project reaches, by its organization's address name and its own. The
 * code host is read each time the api is asked.
 * @param organization the organization's address name
 * @param project the project's address name
 * @returns the repositories as the api lists them, A to Z by full name ignoring case, none cut off; it fails with the
 * code that says if the project is not found or not connected, the code host refused, could not answer or no longer
 * reaches the installation, or the store could not be reached
 */
export const showRepositories = (
    organization: string,
    project: string,
): Effect.Effect<readonly RepositoryAnswer[], unknown, ApiClient> =>
    Effect.gen(function* () {
        const client = yield* ApiClient;
        const found = yield* client.project.listRepositories({ params: { organization, project } });
        return found.repositories.map(({ name, defaultBranch }) => ({ fullName: name, defaultBranch }));
    });

/**
 * Reads the repositories one project has chosen to analyse, by its organization's address name and its own. Nothing is
 * asked of the code host.
 * @param organization the organization's address name
 * @param project the project's address name
 * @returns the full names the project keeps, A to Z ignoring case; it fails with the code that says if the project is
 * not found or the store could not be reached
 */
export const showChosenRepositories = (
    organization: string,
    project: string,
): Effect.Effect<readonly string[], unknown, ApiClient> =>
    Effect.gen(function* () {
        const client = yield* ApiClient;
        const found = yield* client.project.listChosenRepositories({ params: { organization, project } });
        return found.repositories.map(({ name }) => name);
    });

/**
 * Keeps exactly the given repositories as the ones one project analyses, whatever it kept before.
 * @param organization the organization's address name
 * @param project the project's address name
 * @param repositories the full names of the whole set, in any order
 * @returns done once the set is kept; it fails with the code that says if the installation no longer reaches one of
 * them (and then the project's set is as it was), the project is not found or not connected, the code host refused,
 * could not answer or no longer reaches the installation, or the store could not be reached
 */
export const saveChosenRepositoriesNamed = (
    organization: string,
    project: string,
    repositories: readonly string[],
): Effect.Effect<void, unknown, ApiClient> =>
    Effect.gen(function* () {
        const client = yield* ApiClient;
        const payload = yield* Schema.decodeEffect(SaveChosenRepositoriesPayload)({ repositories });
        yield* client.project.saveChosenRepositories({ params: { organization, project }, payload });
    });

/** One thing directly inside a folder of a repository, as the screens read it: its own name and whether it is a file or a folder. */
export type FolderEntryAnswer = {
    readonly name: string;
    readonly kind: "file" | "folder";
};

/**
 * Reads one folder of a repository of the installation of one project, by its organization's address name and its own.
 * The code host is read each time the api is asked.
 * @param organization the organization's address name
 * @param project the project's address name
 * @param repository the repository's full name
 * @param folder the folder's path from the repository's root; empty for the first level
 * @returns the files and folders directly inside it, folders before files and A to Z ignoring case, none cut off; it
 * fails with the code that says if the project is not found or not connected, the code host refused, could not answer,
 * cut the folder short or no longer reaches the repository, or the store could not be reached
 */
export const showFolder = (
    organization: string,
    project: string,
    repository: string,
    folder: string,
): Effect.Effect<readonly FolderEntryAnswer[], unknown, ApiClient> =>
    Effect.gen(function* () {
        const client = yield* ApiClient;
        const found = yield* client.project.listFolder({
            params: { organization, project },
            query: folder === "" ? { repository } : { repository, folder },
        });
        return found.entries.map(({ name, type }) => ({ name, kind: type }));
    });

/**
 * Reads the paths a project has excluded in one repository, by its organization's address name and its own.
 * @param organization the organization's address name
 * @param project the project's address name
 * @param repository the repository's full name
 * @returns the excluded paths, none inside another that is listed; it fails with the code that says if the project is not
 * found or the store could not be reached
 */
export const showExclusions = (
    organization: string,
    project: string,
    repository: string,
): Effect.Effect<ReadonlySet<string>, unknown, ApiClient> =>
    Effect.gen(function* () {
        const client = yield* ApiClient;
        const found = yield* client.project.listExclusions({
            params: { organization, project },
            query: { repository },
        });
        return new Set<string>(found.paths);
    });

/**
 * Excludes one file or folder of a repository for one project, or includes it again.
 * @param organization the organization's address name
 * @param project the project's address name
 * @param repository the repository's full name
 * @param change the path and whether it is excluded or included
 * @returns done when the change is saved; it fails with the code that says if the project is not found or the store could
 * not be reached
 */
export const changeExclusionNamed = (
    organization: string,
    project: string,
    repository: string,
    change: { readonly path: string; readonly excluded: boolean },
): Effect.Effect<void, unknown, ApiClient> =>
    Effect.gen(function* () {
        const client = yield* ApiClient;
        const payload = yield* Schema.decodeEffect(ChangeExclusionPayload)({ repository, ...change });
        yield* client.project.changeExclusion({ params: { organization, project }, payload });
    });
