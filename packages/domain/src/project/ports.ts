import { Context, type Effect, type Option, type Redacted, Schema } from "effect";
import {
    type CodeHostAppId,
    type CodeHostInstallationId,
    DefaultBranch,
    type Exclusion,
    type ExclusionPath,
    type Repository,
} from "../code-host/model";
import type { OrganizationNotFound, OrganizationNotTakingProjects } from "../organization/errors";
import type { FailureReason, Organization } from "../organization/model";
import type { OrganizationRepository } from "../organization/ports";
import type { StorageUnavailable } from "../storage/errors";
import type {
    CodeHostAlreadyConnected,
    CodeHostBusy,
    CodeHostGone,
    CodeHostNotConnected,
    CodeHostRefused,
    DeletionNotFailed,
    FolderCutShort,
    FolderGone,
    OrganizationNotReady,
    ProjectDeleting,
    ProjectNameAlreadyUsed,
    ProjectNameNeedsLettersOrDigits,
    ProjectNotFound,
    RepositoryNotChosen,
    SecretStoreRefused,
} from "./errors";
import type { Project, ProjectId, ProjectName, ProjectSlug } from "./model";

/** @effect-expect-leaking OrganizationRepository */
export class ProjectRepository extends Context.Service<
    ProjectRepository,
    {
        /** Every Project of the organization, alphabetical by name ignoring case, so every screen lists them alike. */
        readonly list: Effect.Effect<readonly Project[], StorageUnavailable, OrganizationRepository>;
        /** The Project of the organization with the id; another organization's Project is not found. */
        readonly get: (
            id: typeof ProjectId.Type,
        ) => Effect.Effect<Project, ProjectNotFound | StorageUnavailable, OrganizationRepository>;
        /** The Project of the organization with the address name; another organization's Project is not found. */
        readonly getBySlug: (
            slug: typeof ProjectSlug.Type,
        ) => Effect.Effect<Project, ProjectNotFound | StorageUnavailable, OrganizationRepository>;
        /**
         * Created needing setup with the address name its name makes, or with -2, -3 and so on after it when another Project
         * of the organization has it, and its `project created` audit log entry saved with it, or neither; refused when a
         * Project of the organization has the name, whatever its case, or when the name holds no Latin letter or digit;
         * and refused as the organization not being found when the organization was deleted since the call began, and as
         * not taking projects when its status is not one that does, read under a lock on the organization, so a Project
         * is never left in an organization being removed. The address name is stored once and never changes.
         */
        readonly create: (
            name: typeof ProjectName.Type,
        ) => Effect.Effect<
            Project,
            | OrganizationNotFound
            | OrganizationNotTakingProjects
            | ProjectNameAlreadyUsed
            | ProjectNameNeedsLettersOrDigits
            | StorageUnavailable,
            OrganizationRepository
        >;
        /**
         * Starts a deletion: marks the Project deleting with the next attempt number, one for a first deletion, and saves
         * its `deletion started` audit log entry with it, or neither. Only one of two calls at once claims it: the
         * answer is the attempt claimed, or none when the Project is already deleting, which is done. A Project whose
         * deletion failed is claimed again, and `onlyFailed` asks for that alone, so a Project with no deletion is
         * refused as having none to retry. Another organization's Project is not found.
         */
        readonly startDeletion: (
            id: typeof ProjectId.Type,
            onlyFailed: boolean,
        ) => Effect.Effect<
            Option.Option<number>,
            DeletionNotFailed | ProjectNotFound | StorageUnavailable,
            OrganizationRepository
        >;
        /**
         * Removes the Project that is deleting at the attempt, so its name is free again, and saves its `deletion
         * finished` audit log entry with the attempt, or neither. A Project that is not deleting at that attempt, whether
         * gone already or not, is not found, so a removal made twice saves one entry.
         */
        readonly finishDeletion: (
            id: typeof ProjectId.Type,
            attempt: number,
        ) => Effect.Effect<void, ProjectNotFound | StorageUnavailable, OrganizationRepository>;
        /**
         * Marks the Project that is deleting at the attempt as deletion failed and saves its `deletion failed` audit log
         * entry with the attempt and the reason, or neither; a Project that is not deleting at that attempt is not found.
         */
        readonly failDeletion: (
            id: typeof ProjectId.Type,
            attempt: number,
            reason: typeof FailureReason.Type,
        ) => Effect.Effect<void, ProjectNotFound | StorageUnavailable, OrganizationRepository>;
        /**
         * Every Project that is deleting, in every organization, with the attempt it is at; it needs no scope, because it
         * is how a restarted server finds the removals to carry on.
         */
        readonly listDeleting: Effect.Effect<
            readonly {
                readonly organizationId: Organization["id"];
                readonly id: typeof ProjectId.Type;
                readonly attempt: number;
            }[],
            StorageUnavailable
        >;
        /**
         * Keeps the ids given on the Project's code host connection, replacing the ones kept before, and leaves the one not
         * given as it is. The first time any id is kept, its `code host connection started` audit log entry is saved with
         * it, or neither. A connection already made is refused, and so is a Project whose deletion has started; another organization's Project is not found.
         */
        readonly keepCodeHostIds: (
            id: typeof ProjectId.Type,
            ids: {
                readonly appId?: typeof CodeHostAppId.Type;
                readonly installationId?: typeof CodeHostInstallationId.Type;
            },
        ) => Effect.Effect<
            void,
            CodeHostAlreadyConnected | ProjectDeleting | ProjectNotFound | StorageUnavailable,
            OrganizationRepository
        >;
        /**
         * Marks the Project's code host connection made now, and saves its `code host connected` audit log entry with it,
         * or neither; another organization's Project is not found, and one already connected is refused, so only one of
         * two calls at once connects it.
         */
        readonly connectCodeHost: (
            id: typeof ProjectId.Type,
        ) => Effect.Effect<
            void,
            CodeHostAlreadyConnected | ProjectDeleting | ProjectNotFound | StorageUnavailable,
            OrganizationRepository
        >;
        /**
         * Ends the Project's code host connection and keeps its ids, and removes its chosen Repositories with their
         * Exclusions in the same change, and saves its `code host disconnected` audit log entry with it, or neither; another organization's Project is not found, and one whose deletion has started is refused. One already not
         * connected is done and saves no entry, so of two calls at once both are done and only one records it.
         */
        readonly disconnectCodeHost: (
            id: typeof ProjectId.Type,
        ) => Effect.Effect<void, ProjectDeleting | ProjectNotFound | StorageUnavailable, OrganizationRepository>;
    }
>()("repo-sandbox/domain/project/ports/ProjectRepository") {}

/** @effect-expect-leaking OrganizationRepository */
export class ExclusionRepository extends Context.Service<
    ExclusionRepository,
    {
        /**
         * The paths the Project has excluded in the repository, in no order, each one a person excluded and none inside a
         * folder that is excluded too; another organization's Project has none to read.
         */
        readonly list: (
            id: typeof ProjectId.Type,
            repository: string,
        ) => Effect.Effect<readonly (typeof ExclusionPath.Type)[], StorageUnavailable, OrganizationRepository>;
        /**
         * Sets the Exclusion as the Project keeps it: excluded, which drops whatever was excluded inside it and keeps
         * nothing when a folder above it is excluded already, or included again. Of two calls at once for a Project the
         * later one ends the state, and a call that changes nothing is done. A call that changes something saves its
         * `exclusions changed` audit log entry, with no path, in the same change, or neither; another organization's
         * Project is not found, and one whose deletion has started is refused. Excluding in a repository the Project has
         * not chosen is refused and keeps nothing; including there changes nothing and is done.
         */
        readonly change: (
            id: typeof ProjectId.Type,
            exclusion: Exclusion,
            excluded: boolean,
        ) => Effect.Effect<
            void,
            ProjectDeleting | ProjectNotFound | RepositoryNotChosen | StorageUnavailable,
            OrganizationRepository
        >;
    }
>()("repo-sandbox/domain/project/ports/ExclusionRepository") {}

/** @effect-expect-leaking OrganizationRepository */
export class ChosenRepositoryRepository extends Context.Service<
    ChosenRepositoryRepository,
    {
        /** The Repositories the Project has chosen, in no order; another organization's Project has none to read. */
        readonly list: (
            id: typeof ProjectId.Type,
        ) => Effect.Effect<readonly Repository[], StorageUnavailable, OrganizationRepository>;
        /**
         * Keeps exactly the given Repositories as the Project's chosen set, saved as a whole: one given twice is kept
         * once, one chosen before and not given is removed with its Exclusions, one newly given starts with none (any kept for it earlier goes), and one given again keeps what it had.
         * The Project's connection is read under the lock the change takes, so a set is never kept for a Project that is
         * not connected. A call that changes nothing is done; one that changes something saves its `repositories saved`
         * audit log entry, with no name, in the same change, or neither. Another organization's Project is not found, and
         * one whose deletion has started is refused.
         */
        readonly save: (
            id: typeof ProjectId.Type,
            repositories: readonly Repository[],
        ) => Effect.Effect<
            void,
            CodeHostNotConnected | ProjectDeleting | ProjectNotFound | StorageUnavailable,
            OrganizationRepository
        >;
    }
>()("repo-sandbox/domain/project/ports/ChosenRepositoryRepository") {}

/**
 * A repository of the code host that a Project's installation reaches, with the branch RepoSandbox reads; the person has
 * not necessarily chosen it.
 */
export class ReachedRepository extends Schema.Class<ReachedRepository>(
    "repo-sandbox/domain/project/ports/ReachedRepository",
)(
    Schema.Struct({
        fullName: Schema.NonEmptyString,
        defaultBranch: DefaultBranch,
    }),
) {}

/** One thing directly inside a folder of a repository: a file or a folder, by its own name. */
export type FolderEntry = { readonly name: string; readonly kind: "file" | "folder" };

/**
 * What the product asks of the broker, the only reader of a Project's code host key and the only caller of its code
 * host: it keeps the key in the organization's secret store, which an organization not prepared yet has none of.
 * @effect-expect-leaking OrganizationRepository
 */
export class CodeHostBroker extends Context.Service<
    CodeHostBroker,
    {
        /** Keeps the Project's key, replacing an earlier one; nothing answers it back. */
        readonly saveKey: (
            id: typeof ProjectId.Type,
            key: Redacted.Redacted,
        ) => Effect.Effect<void, CodeHostBusy | OrganizationNotReady, OrganizationRepository>;
        /** Asks the code host to accept the Project's kept key with the ids kept on the Project. */
        readonly checkConnection: (
            id: typeof ProjectId.Type,
        ) => Effect.Effect<void, CodeHostBusy | CodeHostRefused | OrganizationNotReady, OrganizationRepository>;
        /**
         * Every repository the Project's installation reaches, read from the code host each time and in no order; a
         * failed read, also a later page of it, fails and never answers a shorter list. An installation the code host no
         * longer reaches is told apart from a refusal.
         */
        readonly listRepositories: (
            id: typeof ProjectId.Type,
        ) => Effect.Effect<
            readonly ReachedRepository[],
            CodeHostBusy | CodeHostGone | CodeHostRefused | OrganizationNotReady,
            OrganizationRepository
        >;
        /**
         * The files and folders git tracks directly inside one folder of one repository on its default branch, in no
         * order and never the levels below; the first level when the folder is empty text. A repository that tracks
         * nothing answers none. A level the code host cut short fails and never answers a shorter list; a repository
         * or an installation the code host no longer reaches is told apart from a refusal.
         */
        readonly listFolder: (
            id: typeof ProjectId.Type,
            repository: string,
            folder: string,
        ) => Effect.Effect<
            readonly FolderEntry[],
            CodeHostBusy | CodeHostGone | CodeHostRefused | FolderCutShort | FolderGone | OrganizationNotReady,
            OrganizationRepository
        >;
        /**
         * Removes the Project's key, also when it has none: removing a key already gone is done. A refusal only a person
         * can fix is told apart from a failure that time may fix.
         */
        readonly removeKey: (
            id: typeof ProjectId.Type,
        ) => Effect.Effect<void, CodeHostBusy | OrganizationNotReady | SecretStoreRefused, OrganizationRepository>;
    }
>()("repo-sandbox/domain/project/ports/CodeHostBroker") {}
