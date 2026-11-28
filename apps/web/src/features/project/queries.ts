import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { CreateProjectPayload } from "@repo-sandbox/http-api/project/group";
import { Effect, Schema } from "effect";
import { ApiClient, type AppRuntime } from "@/lib/api-client";
import {
    changeExclusionNamed,
    connectCodeHostNamed,
    deleteProjectNamed,
    disconnectCodeHostNamed,
    listProjectsOfOrganization,
    retryDeletionNamed,
    saveChosenRepositoriesNamed,
    showChosenRepositories,
    showCodeHost,
    showExclusions,
    showFolder,
    showProject,
    showRepositories,
} from "./answers-by-name";
import { sortedNames } from "./repository-choice/state";
import { applyChange, type Change } from "./repository-files/model";

/** The key every answer about projects is cached under, which creating a project refreshes. */
export const projectsKey = ["projects"] as const;

/**
 * The key an organization's answer is cached under, below the projects'.
 * @param organization the organization's address name as the address holds it
 * @returns the key
 */
const organizationKey = (organization: string) => [...projectsKey, "of", organization] as const;

/**
 * The key one project is cached under, below its organization's.
 * @param organization the organization's address name
 * @param project the project's address name
 * @returns the key
 */
const projectKey = (organization: string, project: string) => [...organizationKey(organization), project] as const;

/**
 * An organization's name, address name and projects, already in the order to show. It fails with the organization's not
 * found code when no organization has the address name.
 * @param runtime the app's runtime, from the router's context
 * @param organization the organization's address name as the address holds it
 * @returns the query options a loader primes and a screen reads
 */
export const organizationQuery = (runtime: AppRuntime, organization: string) =>
    queryOptions({
        queryKey: organizationKey(organization),
        queryFn: () => runtime.runPromise(listProjectsOfOrganization(organization)),
    });

/** How long the page of a preparing or deleting organization, or of a project being deleted, waits before asking for its status again. */
const preparingPollMilliseconds = 3000;

/**
 * An organization's answer that asks again by itself while the organization is preparing or deleting, or one of its
 * projects is deleting, and stops once it is ready, failed or its deletion failed and no project is deleting, so the list
 * drops a project once it is gone. Same key as {@link organizationQuery}, so both share one cached answer. A failed ask keeps the last answer,
 * which the screen reads as `isRefetchError`.
 * @param runtime the app's runtime, from the router's context
 * @param organization the organization's address name as the address holds it
 * @returns the query options a screen that follows the status reads
 */
export const followedOrganizationQuery = (runtime: AppRuntime, organization: string) =>
    queryOptions({
        ...organizationQuery(runtime, organization),
        refetchInterval: (query) =>
            query.state.data?.status === "preparing" ||
            query.state.data?.status === "deleting" ||
            query.state.data?.projects.some((project) => project.status === "deleting") === true
                ? preparingPollMilliseconds
                : false,
    });

/**
 * One project of an organization, by the names the address holds. It fails with the organization's or the project's
 * not found code when the address holds none.
 * @param runtime the app's runtime, from the router's context
 * @param organization the organization's address name
 * @param project the project's address name
 * @returns the query options a loader primes and a screen reads; its key sits under the organization's, so a change to
 * the projects invalidates both. It holds the project's status, so a screen reads it without `"static"`: the status
 * changes while the screen is open, and an invalidation never reads a static query again.
 */
export const projectQuery = (runtime: AppRuntime, organization: string, project: string) =>
    queryOptions({
        queryKey: projectKey(organization, project),
        queryFn: () => runtime.runPromise(showProject(organization, project)),
        staleTime: Infinity,
        // A project being deleted is asked again by itself until it is gone or its deletion failed.
        refetchInterval: (query) => (query.state.data?.status === "deleting" ? preparingPollMilliseconds : false),
    });

/**
 * Reads again every answer that shows a project's status, which follows its code host connection: the organization's
 * list and the project's own, so the Projects tab and the project's tab are read together and never differ. Both are
 * read again here because neither is `"static"`, which an invalidation leaves alone.
 * @param queryClient the app's query client, from the router's context
 * @param runtime the app's runtime, from the router's context
 * @param organization the organization's address name
 * @param project the project's address name
 * @returns resolves once both are read again
 */
const refreshStatus = (queryClient: QueryClient, runtime: AppRuntime, organization: string, project: string) =>
    Promise.all([
        queryClient.invalidateQueries({ queryKey: organizationQuery(runtime, organization).queryKey, exact: true }),
        queryClient.invalidateQueries({ queryKey: projectQuery(runtime, organization, project).queryKey, exact: true }),
    ]);

/**
 * The key a project's code host connection is cached under, below the project's.
 * @param organization the organization's address name
 * @param project the project's address name
 * @returns the key
 */
const codeHostKey = (organization: string, project: string) =>
    [...projectKey(organization, project), "code-host"] as const;

/**
 * The ids kept for one project's code host connection and whether it is made, by the names the address holds. It fails
 * with the organization's or the project's not found code when the address holds none.
 * @param runtime the app's runtime, from the router's context
 * @param organization the organization's address name
 * @param project the project's address name
 * @returns the query options a screen reads; its key sits under the project's
 */
export const codeHostQuery = (runtime: AppRuntime, organization: string, project: string) =>
    queryOptions({
        queryKey: codeHostKey(organization, project),
        queryFn: () => runtime.runPromise(showCodeHost(organization, project)),
    });

/**
 * The repositories the installation of one connected project reaches, read from the code host each time the screen is
 * opened and never kept after it closes, so nothing is stale. A failed read is not tried again by itself: whether trying
 * again can help is the person's to see, and one that fails after a list was shown keeps that list, which the screen reads
 * as `isRefetchError`. Only a screen of a connected project reads it, so a project with no connection reads nothing.
 * @param runtime the app's runtime, from the router's context
 * @param organization the organization's address name
 * @param project the project's address name
 * @returns the query options a screen reads; its key sits under the project's
 */
export const repositoriesQuery = (runtime: AppRuntime, organization: string, project: string) =>
    queryOptions({
        queryKey: [...projectKey(organization, project), "repositories"] as const,
        queryFn: () => runtime.runPromise(showRepositories(organization, project)),
        retry: false,
        gcTime: 0,
        refetchOnWindowFocus: false,
    });

/**
 * The key the repositories a project has chosen are cached under, below the project's.
 * @param organization the organization's address name
 * @param project the project's address name
 * @returns the key
 */
const chosenRepositoriesKey = (organization: string, project: string) =>
    [...projectKey(organization, project), "chosen-repositories"] as const;

/**
 * The repositories one project has chosen to analyse, A to Z. Nothing is asked of the code host. A failed read is not
 * tried again by itself, and one that fails after the answer was kept keeps it, which the screen reads as
 * `isRefetchError`. Only a screen of a connected project reads it.
 * @param runtime the app's runtime, from the router's context
 * @param organization the organization's address name
 * @param project the project's address name
 * @returns the query options a screen reads; its key sits under the project's
 */
export const chosenRepositoriesQuery = (runtime: AppRuntime, organization: string, project: string) =>
    queryOptions({
        queryKey: chosenRepositoriesKey(organization, project),
        queryFn: () => runtime.runPromise(showChosenRepositories(organization, project)),
        retry: false,
        refetchOnWindowFocus: false,
    });

/**
 * One level of a repository of a connected project, read from the code host once and kept while the page stays open, so
 * a folder opened before, or a panel opened again, shows at once; the key sits under the project's, so a change to the
 * project reads again. A level that failed is read again whenever it is asked for again, and is never tried again by
 * itself: whether trying again can help is the person's to see.
 * @param runtime the app's runtime, from the router's context
 * @param organization the organization's address name
 * @param project the project's address name
 * @param repository the repository's full name
 * @param folder the folder's path from the repository's root, empty for the first level
 * @returns the query options a panel reads; its key sits under the project's
 */
export const folderQuery = (
    runtime: AppRuntime,
    organization: string,
    project: string,
    repository: string,
    folder: string,
) =>
    queryOptions({
        queryKey: [...projectKey(organization, project), "folder", repository, folder] as const,
        queryFn: () => runtime.runPromise(showFolder(organization, project, repository, folder)),
        staleTime: Infinity,
        gcTime: Infinity,
        retry: false,
        refetchOnWindowFocus: false,
    });

/**
 * The paths a project has excluded in one repository, read when the panel opens and kept in step with the changes made
 * while it is open. A failed read is not tried again by itself: whether trying again can help is the person's to see.
 * @param runtime the app's runtime, from the router's context
 * @param organization the organization's address name
 * @param project the project's address name
 * @param repository the repository's full name
 * @returns the query options a panel reads; its key sits under the project's
 */
export const exclusionsQuery = (runtime: AppRuntime, organization: string, project: string, repository: string) =>
    queryOptions({
        queryKey: [...projectKey(organization, project), "exclusions", repository] as const,
        queryFn: () => runtime.runPromise(showExclusions(organization, project, repository)),
        retry: false,
        refetchOnWindowFocus: false,
    });

/**
 * Excludes one file or folder of a repository, or includes it again, and keeps the answer of the paths excluded as the
 * api now holds them: the change is applied to it at once, so a read that fails afterwards cannot show the old state, and
 * the paths are read again for what the api ended with.
 * @param runtime the app's runtime, from the router's context
 * @param queryClient the app's query client, from the router's context
 * @param organization the organization's address name
 * @param project the project's address name
 * @param repository the repository's full name
 * @param change the path and whether it is excluded or included
 * @returns resolves once the change is saved; it rejects with the api's failure, and then nothing is changed
 */
export const changeExclusion = async (
    runtime: AppRuntime,
    queryClient: QueryClient,
    organization: string,
    project: string,
    repository: string,
    change: Change,
) => {
    await runtime.runPromise(changeExclusionNamed(organization, project, repository, change));
    const { queryKey } = exclusionsQuery(runtime, organization, project, repository);
    queryClient.setQueryData(queryKey, (saved) => applyChange(saved ?? new Set<string>(), change));
    await queryClient.invalidateQueries({ queryKey, exact: true });
};

/**
 * Keeps exactly the given repositories as the ones a project analyses and shows them as kept at once, so a read that
 * fails afterwards cannot show the old set; the set is read again for what the api ended with, and the exclusions are
 * read again because a repository left out loses its own. A refusal changes nothing, so nothing is read again.
 * @param runtime the app's runtime, from the router's context
 * @param queryClient the app's query client, from the router's context
 * @param organization the organization's address name
 * @param project the project's address name
 * @param repositories the full names of the whole set, in any order
 * @returns resolves once the set is kept; it rejects with the api's failure, whose code says if the installation no
 * longer reaches one of them
 */
export const saveChosenRepositories = async (
    runtime: AppRuntime,
    queryClient: QueryClient,
    organization: string,
    project: string,
    repositories: readonly string[],
) => {
    await runtime.runPromise(saveChosenRepositoriesNamed(organization, project, repositories));
    const { queryKey } = chosenRepositoriesQuery(runtime, organization, project);
    queryClient.setQueryData(queryKey, sortedNames(new Set(repositories)));
    await Promise.all([
        queryClient.invalidateQueries({ queryKey, exact: true }),
        queryClient.invalidateQueries({ queryKey: [...projectKey(organization, project), "exclusions"] }),
    ]);
};

/**
 * Whether no project of the organization holds a name, ignoring letter case, asked once the person paused in typing. It
 * reads the organization's list afresh, so a project created since the page opened counts; creating still refuses a
 * name taken after this answer.
 * @param queryClient the app's query client, from the router's context
 * @param runtime the app's runtime, from the router's context
 * @param organization the organization's address name
 * @param name a name that follows the name rules
 * @returns true when no project holds the name
 */
export async function isNameFree(
    queryClient: QueryClient,
    runtime: AppRuntime,
    organization: string,
    name: string,
): Promise<boolean> {
    const list = await queryClient.query({ ...organizationQuery(runtime, organization), staleTime: 0 });
    const wanted = name.normalize("NFC").toLowerCase();
    return !list.projects.some((project) => project.name.toLowerCase() === wanted);
}

/**
 * Creates a project from a name alone, in the organization an address name names.
 * @param runtime the app's runtime, from the router's context
 * @param organization the organization's address name
 * @param name a name that follows the name rules
 * @returns the created project's name, address name and status, and no identifier; it rejects with the api's failure,
 * whose code says if the organization does not exist, or the name is taken or makes no address name
 */
export const createProject = (runtime: AppRuntime, organization: string, name: string) =>
    runtime.runPromise(
        Effect.gen(function* () {
            const client = yield* ApiClient;
            const payload = yield* Schema.decodeEffect(CreateProjectPayload)({ name });
            return yield* client.project.createInOrganization({ params: { organization }, payload });
        }),
    );

/**
 * Starts the deletion of one project of an organization and reads its status again, so the page shows it deleting; the
 * project goes, and its name can be used for a new project, once its secrets are removed.
 * @param runtime the app's runtime, from the router's context
 * @param queryClient the app's query client, from the router's context
 * @param organization the organization's address name
 * @param project the project's address name
 * @returns resolves when the deletion has started; it rejects with the failure whose code says if the project was not
 * there or the store could not be reached
 */
export const deleteProject = async (
    runtime: AppRuntime,
    queryClient: QueryClient,
    organization: string,
    project: string,
) => {
    await runtime.runPromise(deleteProjectNamed(organization, project));
    await refreshStatus(queryClient, runtime, organization, project);
};

/**
 * Starts the removal of a project whose deletion failed again and reads its status again, so the page shows it deleting.
 * @param runtime the app's runtime, from the router's context
 * @param queryClient the app's query client, from the router's context
 * @param organization the organization's address name
 * @param project the project's address name
 * @returns resolves when the removal has started; it rejects with the failure whose code says if the deletion had not
 * failed
 */
export const retryProjectDeletion = async (
    runtime: AppRuntime,
    queryClient: QueryClient,
    organization: string,
    project: string,
) => {
    await runtime.runPromise(retryDeletionNamed(organization, project));
    await refreshStatus(queryClient, runtime, organization, project);
};

/**
 * Connects a project to its code host with the credentials typed, and reads the connection and the project's status
 * again whether it was made or not, because the ids are kept even when the code host refuses the credentials.
 * @param runtime the app's runtime, from the router's context
 * @param queryClient the app's query client, from the router's context
 * @param organization the organization's address name
 * @param project the project's address name
 * @param credentials the App id, the installation id and the private key
 * @returns resolves once the code host accepted them and the connection is read back; it rejects with the api's failure,
 * whose code says if the code host refused them, could not answer, or the key may still be kept
 */
export const connectCodeHost = async (
    runtime: AppRuntime,
    queryClient: QueryClient,
    organization: string,
    project: string,
    credentials: { readonly appId: string; readonly installationId: string; readonly privateKey: string },
) => {
    try {
        await runtime.runPromise(connectCodeHostNamed(organization, project, credentials));
    } finally {
        await Promise.all([
            queryClient.invalidateQueries({ queryKey: codeHostKey(organization, project), exact: true }),
            refreshStatus(queryClient, runtime, organization, project),
        ]);
    }
};

/**
 * Disconnects a project from its code host and reads the connection, the project's status, the repositories and the
 * chosen ones again, so the page shows the connect step, needing setup and no repositories. A failed disconnection changes nothing, so nothing is read again.
 * @param runtime the app's runtime, from the router's context
 * @param queryClient the app's query client, from the router's context
 * @param organization the organization's address name
 * @param project the project's address name
 * @returns resolves once the connection is ended and read back; it rejects with the api's failure, whose code says if the
 * key could not be removed
 */
export const disconnectCodeHost = async (
    runtime: AppRuntime,
    queryClient: QueryClient,
    organization: string,
    project: string,
) => {
    await runtime.runPromise(disconnectCodeHostNamed(organization, project));
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: codeHostKey(organization, project), exact: true }),
        queryClient.invalidateQueries({
            queryKey: repositoriesQuery(runtime, organization, project).queryKey,
            exact: true,
        }),
        queryClient.invalidateQueries({ queryKey: chosenRepositoriesKey(organization, project), exact: true }),
        refreshStatus(queryClient, runtime, organization, project),
    ]);
};
