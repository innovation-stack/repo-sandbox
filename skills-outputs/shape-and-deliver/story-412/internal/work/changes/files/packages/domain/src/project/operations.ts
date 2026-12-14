import { Effect, Exit, Option, Schema, type Redacted } from "effect";
import type { FailureReason } from "../organization/model";
import { type CodeHostAppId, type CodeHostInstallationId, type Exclusion, Repository } from "../code-host/model";
import {
    CodeHostAlreadyConnected,
    CodeHostBusy,
    CodeHostKeyNotRemoved,
    CodeHostNotConnected,
    ProjectDeleting,
    ProjectNotFound,
    RepositoryNotReached,
} from "./errors";
import { ProjectId, type ProjectName, ProjectSlug } from "./model";
import { ChosenRepositoryRepository, CodeHostBroker, ExclusionRepository, ProjectRepository } from "./ports";

const decodeProjectId = Schema.decodeUnknownOption(ProjectId);
const decodeProjectSlug = Schema.decodeUnknownOption(ProjectSlug);

/**
 * Marks the work as done on one project: the spans it starts and the logs it writes carry the project's id, and so does
 * the span running now. Only the id, never the project's name or address.
 * @param id the project's id
 */
export const forProject =
    (id: typeof ProjectId.Type) =>
    <A, E, R>(work: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
        Effect.annotateCurrentSpan("project.id", id).pipe(
            Effect.andThen(work),
            Effect.annotateSpans({ "project.id": id }),
            Effect.annotateLogs({ "project.id": id }),
        );

/** The projects of the organization a call acts for, alphabetical by name ignoring case. */
export const listProjects = ProjectRepository.use((repository) => repository.list);

/**
 * Creates a project needing setup in the organization a call acts for, from a name alone; its address name is made from the
 * name and never changes. Refused when a project of the organization has the name, whatever its case, or when the name
 * holds no Latin letter or digit.
 * @param name a name that follows the name rules
 * @returns the created project
 */
export const createProject = (name: typeof ProjectName.Type) =>
    ProjectRepository.use((repository) =>
        repository.create(name).pipe(Effect.tap((project) => Effect.annotateCurrentSpan("project.id", project.id))),
    );

/**
 * The id an address holds. An address that is not a project id names no project, so it is not found like any other.
 * @param address the project's id as a person's address holds it
 */
const projectIdOf = (address: string): Effect.Effect<typeof ProjectId.Type, ProjectNotFound> => {
    const id = Option.getOrUndefined(decodeProjectId(address));
    return id === undefined ? Effect.fail(new ProjectNotFound()) : Effect.succeed(id);
};

/**
 * The project of the organization a call acts for that an address names. An address that is not a project id names no
 * project, so it is not found like any other.
 * @param address the project's id as a person's address holds it
 */
export const getProject = (address: string) =>
    Effect.gen(function* () {
        const id = yield* projectIdOf(address);
        const repository = yield* ProjectRepository;
        return yield* repository.get(id).pipe(forProject(id));
    });

/**
 * The project of the organization a call acts for that an address name names. An address that is not an address name
 * names no project, so it is not found like any other; neither is another organization's project.
 * @param address the project's address name as a person's address holds it
 */
export const getProjectBySlug = (address: string) =>
    Effect.gen(function* () {
        const slug = Option.getOrUndefined(decodeProjectSlug(address));
        if (slug === undefined) {
            return yield* new ProjectNotFound();
        }
        const repository = yield* ProjectRepository;
        return yield* repository
            .getBySlug(slug)
            .pipe(Effect.tap((project) => Effect.annotateCurrentSpan("project.id", project.id)));
    });

/**
 * The project of the organization a call acts for that an address name names, for a call that changes it: one whose
 * deletion has started cannot be changed, so it is refused as deleting.
 * @param address the project's address name as a person's address holds it
 */
const changeableProjectBySlug = (address: string) =>
    Effect.gen(function* () {
        const project = yield* getProjectBySlug(address);
        if (project.deletion !== null) {
            return yield* new ProjectDeleting();
        }
        return project;
    });

/** A deletion to carry out: the project and the attempt it is deleting at. */
export type Removal = { readonly id: typeof ProjectId.Type; readonly attempt: number };

/**
 * Starts the deletion of the project of the organization a call acts for that an address name names: its status
 * becomes deleting and its `deletion started` entry is saved, so the call never waits for the secret store; the
 * removal is carried out by whoever called. A project already deleting is done and answers no removal, so two presses
 * at once make one removal and one entry; one whose deletion failed is started again. An address that names no project
 * of the organization is not found, and nothing is deleted.
 * @param address the project's address name as a person's address holds it
 * @param onlyFailed true for a retry, which is refused for a project whose deletion has not failed
 * @returns the removal to carry out, or none when another call has it
 */
const startDeletionOf = (address: string, onlyFailed: boolean) =>
    Effect.gen(function* () {
        const project = yield* getProjectBySlug(address);
        const repository = yield* ProjectRepository;
        const attempt = yield* repository.startDeletion(project.id, onlyFailed).pipe(forProject(project.id));
        return Option.map(attempt, (number): Removal => ({ id: project.id, attempt: number }));
    });

/**
 * Starts the deletion of a project, together with its connection, its exclusions and its key; its name can be used for
 * a new project once it is gone. See {@link startDeletionOf}.
 * @param address the project's address name as a person's address holds it
 * @returns the removal to carry out, or none when another call has it
 */
export const deleteProject = (address: string) => startDeletionOf(address, false);

/**
 * Starts the removal of a project whose deletion failed again, as a new attempt. A project whose deletion has not
 * failed is refused.
 * @param address the project's address name as a person's address holds it
 * @returns the removal to carry out, or none when another call has it
 */
export const retryProjectDeletion = (address: string) => startDeletionOf(address, true);

/**
 * Removes the key of a project that is being deleted from the organization's secret store; a key already gone, or an
 * organization whose secret store is not prepared yet, counts as removed.
 * @param id the project's id
 */
export const removeKeyOfDeletedProject = (id: typeof ProjectId.Type) =>
    CodeHostBroker.use((broker) => broker.removeKey(id)).pipe(
        Effect.catchTag("OrganizationNotReady", () => Effect.void),
        forProject(id),
    );

/**
 * Ends a removal: the project is gone when no failure is given, and marked deletion failed with the closed reason
 * otherwise; each saves its one entry with the attempt. A project that is not deleting at that attempt any more was
 * settled by another call, and is done.
 * @param removal the project and the attempt
 * @param failure why removing the key failed, or none when it did not
 */
export const settleDeletion = (removal: Removal, failure: typeof FailureReason.Type | undefined) =>
    ProjectRepository.use((repository) =>
        failure === undefined
            ? repository.finishDeletion(removal.id, removal.attempt)
            : repository.failDeletion(removal.id, removal.attempt, failure),
    ).pipe(
        Effect.catchTag("ProjectNotFound", () => Effect.void),
        forProject(removal.id),
    );

/**
 * The removals that were under way when the server last stopped, in every organization, each with the organization it
 * belongs to, so a restarted server can carry them on.
 */
export const listUnfinishedRemovals = ProjectRepository.use((repository) => repository.listDeleting);

/**
 * Connects the project of the organization a call acts for that an address name names to its code host: keeps the two ids,
 * keeps the key in the organization's secret store, and asks the code host to accept them. Once it does the connection is
 * made and recorded. When it does not, or anything after the key was kept fails, the key is removed again, so no key
 * stays for a connection that is not made; the ids stay, so the person need not enter them again. A key that cannot be
 * removed is said so, because it may still be kept.
 * @param address the project's address name as a person's address holds it
 * @param credentials the two ids and the private key, which never leaves as plain text
 */
export const connectCodeHost = (
    address: string,
    credentials: {
        readonly appId: typeof CodeHostAppId.Type;
        readonly installationId: typeof CodeHostInstallationId.Type;
        readonly privateKey: Redacted.Redacted;
    },
) =>
    Effect.gen(function* () {
        const project = yield* changeableProjectBySlug(address);
        const repository = yield* ProjectRepository;
        const broker = yield* CodeHostBroker;
        const removeKey = broker.removeKey(project.id).pipe(Effect.mapError(() => new CodeHostKeyNotRemoved()));
        // Before the key is saved nothing is kept, and a connected project's key must stay; once saving starts, any end
        // that is no success, an interruption and a defect included, may have left the key kept, except not ready, which
        // means nothing was kept.
        let keyMayBeKept = false;
        yield* Effect.gen(function* () {
            yield* repository.keepCodeHostIds(project.id, credentials);
            keyMayBeKept = true;
            yield* broker.saveKey(project.id, credentials.privateKey).pipe(
                Effect.tapError((failure) =>
                    failure instanceof CodeHostBusy
                        ? Effect.void
                        : Effect.sync(() => {
                              keyMayBeKept = false;
                          }),
                ),
            );
            yield* broker.checkConnection(project.id).pipe(
                Effect.andThen(
                    repository.connectCodeHost(project.id).pipe(
                        // Another call connected the project first, and the key now kept is that call's.
                        Effect.tapError((failure) =>
                            failure instanceof CodeHostAlreadyConnected
                                ? Effect.sync(() => {
                                      keyMayBeKept = false;
                                  })
                                : Effect.void,
                        ),
                    ),
                ),
            );
        }).pipe(
            Effect.onExit((exit) =>
                Exit.isFailure(exit) && keyMayBeKept ? Effect.uninterruptible(removeKey) : Effect.void,
            ),
            forProject(project.id),
        );
    });

/**
 * Disconnects the project of the organization a call acts for that an address name names from its code host: removes its
 * key from the organization's secret store, then ends the connection and records it. The key goes first, so a key that
 * cannot be removed changes nothing and a retry finishes the disconnection, because removing a key already gone is done.
 * The ids stay, its chosen repositories and their exclusions go with the connection, and nothing is asked of the code host. A project already
 * disconnected is done, so two calls at once end in one.
 * @param address the project's address name as a person's address holds it
 */
export const disconnectCodeHost = (address: string) =>
    Effect.gen(function* () {
        const project = yield* changeableProjectBySlug(address);
        const repository = yield* ProjectRepository;
        const broker = yield* CodeHostBroker;
        yield* broker.removeKey(project.id).pipe(
            Effect.mapError(() => new CodeHostKeyNotRemoved()),
            Effect.andThen(repository.disconnectCodeHost(project.id)),
            forProject(project.id),
        );
    });

/**
 * The repositories the installation of the project of the organization a call acts for reaches, that an address name
 * names, read from the code host each time and never kept, alphabetical by full name ignoring case. A project with no
 * connection made reads nothing from the code host and is refused, so it never looks like an installation that reaches
 * nothing; a read that fails fails whole. The span carries the count, never a name.
 * @param address the project's address name as a person's address holds it
 * @returns the repositories, A to Z; empty when the installation reaches none
 */
export const listRepositoriesOfProject = (address: string) =>
    Effect.gen(function* () {
        const project = yield* getProjectBySlug(address);
        if (project.codeHost.connectedAt === null) {
            return yield* new CodeHostNotConnected();
        }
        const broker = yield* CodeHostBroker;
        const repositories = yield* broker.listRepositories(project.id).pipe(forProject(project.id));
        yield* Effect.annotateCurrentSpan("repository.count", repositories.length);
        return repositories.toSorted((first, second) => {
            const a = first.fullName.toLowerCase();
            const b = second.fullName.toLowerCase();
            return a < b ? -1 : a > b ? 1 : 0;
        });
    });

/**
 * Compares two names, ignoring letter case, the same way for every list the domain orders; two names that differ only in
 * case keep a fixed order.
 * @param first a name
 * @param second a name
 */
const byNameIgnoringCase = (first: string, second: string) => {
    const a = first.toLowerCase();
    const b = second.toLowerCase();
    return a < b ? -1 : a > b ? 1 : first < second ? -1 : first > second ? 1 : 0;
};

/**
 * The repositories a project of the organization a call acts for that an address name names has chosen to analyse,
 * alphabetical by full name ignoring case. Nothing is asked of the code host. It answers what the project keeps, which
 * is none after a disconnection, except for a set that existed before this change shipped. The span carries the
 * count, never a name.
 * @param address the project's address name as a person's address holds it
 * @returns the chosen repositories, A to Z; empty when none is chosen
 */
export const listChosenRepositoriesOfProject = (address: string) =>
    Effect.gen(function* () {
        const project = yield* getProjectBySlug(address);
        const chosen = yield* ChosenRepositoryRepository;
        const repositories = yield* chosen.list(project.id).pipe(forProject(project.id));
        yield* Effect.annotateCurrentSpan("repository.count", repositories.length);
        return repositories.toSorted((first, second) => byNameIgnoringCase(first.fullName, second.fullName));
    });

/**
 * Keeps exactly the given repositories as the set the project of the organization a call acts for that an address name
 * names analyses, saved as a whole. Every one must be a repository the project's installation reaches, read from the
 * code host now; one that is not refuses the save and the project keeps the set it had. A project with no connection
 * made is refused before the code host is asked. Saving the same set again changes nothing. The span carries the count,
 * never a name.
 * @param address the project's address name as a person's address holds it
 * @param fullNames the full names of the repositories to keep, in any order
 */
export const saveChosenRepositoriesOfProject = (address: string, fullNames: readonly string[]) =>
    Effect.gen(function* () {
        const project = yield* changeableProjectBySlug(address);
        if (project.codeHost.connectedAt === null) {
            return yield* new CodeHostNotConnected();
        }
        const broker = yield* CodeHostBroker;
        const chosen = yield* ChosenRepositoryRepository;
        const wanted = [...new Set(fullNames)];
        yield* Effect.annotateCurrentSpan("repository.count", wanted.length);
        yield* Effect.gen(function* () {
            const reached = new Set((yield* broker.listRepositories(project.id)).map(({ fullName }) => fullName));
            if (wanted.some((fullName) => !reached.has(fullName))) {
                return yield* new RepositoryNotReached();
            }
            yield* chosen.save(
                project.id,
                wanted.map((fullName) => new Repository({ fullName })),
            );
        }).pipe(forProject(project.id));
    });

/**
 * The files and folders directly inside one folder of a repository of the project of the organization a call acts for
 * that an address name names, on the repository's default branch, read from the code host each time and never kept:
 * folders before files, each alphabetical by name ignoring case. Reading changes nothing on the project or its
 * organization. A project with no connection made reads nothing from the code host and is refused; a level that cannot
 * be read fails whole and is never answered as a shorter list. The span carries the count, never a name or a path.
 * @param address the project's address name as a person's address holds it
 * @param repository the repository's full name
 * @param folder the folder's path from the repository's root; empty for the first level
 * @returns the entries in the order to show; empty when the folder holds none
 */
export const listFolderOfProject = (address: string, repository: string, folder: string) =>
    Effect.gen(function* () {
        const project = yield* getProjectBySlug(address);
        if (project.codeHost.connectedAt === null) {
            return yield* new CodeHostNotConnected();
        }
        const broker = yield* CodeHostBroker;
        const entries = yield* broker.listFolder(project.id, repository, folder).pipe(forProject(project.id));
        yield* Effect.annotateCurrentSpan("folder.entry.count", entries.length);
        return [
            ...entries
                .filter((entry) => entry.kind === "folder")
                .toSorted((a, b) => byNameIgnoringCase(a.name, b.name)),
            ...entries.filter((entry) => entry.kind === "file").toSorted((a, b) => byNameIgnoringCase(a.name, b.name)),
        ];
    });

/**
 * The paths a project of the organization a call acts for that an address name names has excluded in one repository.
 * Nothing is asked of the code host, so a repository the installation no longer reaches keeps its exclusions, which
 * show again once it is reached. The span carries the count, never a path.
 * @param address the project's address name as a person's address holds it
 * @param repository the repository's full name
 * @returns the excluded paths, in no order; empty when none is
 */
export const listExclusionsOfProject = (address: string, repository: string) =>
    Effect.gen(function* () {
        const project = yield* getProjectBySlug(address);
        const exclusions = yield* ExclusionRepository;
        const paths = yield* exclusions.list(project.id, repository).pipe(forProject(project.id));
        yield* Effect.annotateCurrentSpan("exclusion.count", paths.length);
        return paths;
    });

/**
 * The paths a project of the organization a call acts for has excluded in each of the given repositories, as the project
 * keeps them when it is read: a run's analysis is laid out from them, so a later exclusion or inclusion shows in the next
 * layout and never in one already made. A repository the project no longer chooses has none. The span carries the
 * project's id and the count of paths in all, never a path or a repository.
 * @param id the project's id
 * @param repositories the repositories' full names
 * @returns each repository with its excluded paths, in no order, in the order given; the paths are empty when none is
 */
export const listExclusionsOfRepositories = (id: typeof ProjectId.Type, repositories: readonly string[]) =>
    Effect.gen(function* () {
        const exclusions = yield* ExclusionRepository;
        const each = yield* Effect.forEach(repositories, (repository) =>
            exclusions.list(id, repository).pipe(Effect.map((paths) => ({ repository, paths }))),
        );
        yield* Effect.annotateCurrentSpan(
            "exclusion.count",
            each.reduce((count, { paths }) => count + paths.length, 0),
        );
        return each;
    }).pipe(forProject(id));

/**
 * Excludes a file or folder of one repository of a project of the organization a call acts for that an address name
 * names, or includes it again, and records that exclusions changed. Excluding in a repository the project has not
 * chosen is refused. An address that names no project of the organization is not found, and nothing is changed. The span carries the project's id, never the path.
 * @param address the project's address name as a person's address holds it
 * @param exclusion the repository and the path
 * @param excluded true to exclude, false to include
 */
export const changeExclusionOfProject = (address: string, exclusion: Exclusion, excluded: boolean) =>
    Effect.gen(function* () {
        const project = yield* changeableProjectBySlug(address);
        const exclusions = yield* ExclusionRepository;
        yield* exclusions.change(project.id, exclusion, excluded).pipe(forProject(project.id));
    });
