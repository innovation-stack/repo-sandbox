import { Context, type Effect } from "effect";
import type { Repository } from "../code-host/model";
import type { OrganizationRepository } from "../organization/ports";
import type { NoRepositoryChosen, ProjectNotFound } from "../project/errors";
import type { ProjectId } from "../project/model";
import type { DiskImage } from "../release/model";
import type { StorageUnavailable } from "../storage/errors";
import type { RunMoveRefused, RunNotFound } from "./errors";
import type {
    ActionName,
    RequestKey,
    Run,
    RunFailureReason,
    RunId,
    RunState,
    RunStateChange,
    StageName,
} from "./model";

/** The state a run moves to, with the reason when it is a failure; nothing moves to requested, where a run starts. */
export type RunMove =
    | { readonly state: Exclude<typeof RunState.Type, "requested" | "failed"> }
    | { readonly state: "failed"; readonly reason: typeof RunFailureReason.Type };

/** @effect-expect-leaking OrganizationRepository */
export class RunRepository extends Context.Service<
    RunRepository,
    {
        /**
         * The run of the organization in scope that the project and the request key name: the one already made, or one
         * made now in requested, for the action given, with its first state change and a copy of the repositories given as
         * the run's own set, or neither. Two calls at once with the same project and key make one run and both answer it. A run already made
         * is answered as it is, with the set it has, whatever the repositories given. None given and no run made yet is
         * refused, and no run is made. A project the organization does not have, or one removed since the call began, is
         * not found and no run is made.
         */
        readonly request: (
            project: typeof ProjectId.Type,
            key: typeof RequestKey.Type,
            repositories: readonly Repository[],
            action: typeof ActionName.Type,
        ) => Effect.Effect<Run, NoRepositoryChosen | ProjectNotFound | StorageUnavailable, OrganizationRepository>;
        /**
         * The repositories the run of the organization in scope was made with, alphabetical by full name; they do not
         * change when the project's chosen set does. Another organization's run is not found.
         */
        readonly repositories: (
            id: typeof RunId.Type,
        ) => Effect.Effect<readonly Repository[], RunNotFound | StorageUnavailable, OrganizationRepository>;
        /** The run of the organization in scope with the id; another organization's run is not found. */
        readonly get: (
            id: typeof RunId.Type,
        ) => Effect.Effect<Run, RunNotFound | StorageUnavailable, OrganizationRepository>;
        /**
         * Moves the run of the organization in scope to the state, keeping the reason of a failure, and records the state
         * change with the state it left, or neither. Refused unless the run moves allow it from the run's state, read
         * under a lock on the run, so of two moves at once the second is judged from the state the first left, and a
         * refused run stays as it is. Another organization's run is not found.
         */
        readonly move: (
            id: typeof RunId.Type,
            to: RunMove,
        ) => Effect.Effect<Run, RunMoveRefused | RunNotFound | StorageUnavailable, OrganizationRepository>;
        /**
         * Every run that still waits to be prepared, whichever organization it belongs to, oldest first: those requested and
         * those provisioning, which a broker that stopped halfway left. It needs no scope, because it is how the broker
         * finds the scopes to work in.
         */
        readonly listWaiting: Effect.Effect<readonly Run[], StorageUnavailable>;
        /**
         * Records the disk image the run of the organization in scope boots its sandbox from, and answers the id the run
         * holds: the one given when none was recorded, otherwise the one first recorded, which is kept, so a run prepared
         * again boots from the same image whatever the organization holds since. Another organization's run is not found.
         */
        readonly recordDiskImage: (
            id: typeof RunId.Type,
            diskImage: DiskImage["id"],
        ) => Effect.Effect<DiskImage["id"], RunNotFound | StorageUnavailable, OrganizationRepository>;
        /**
         * Every run that is ready or running, whichever organization it belongs to, oldest first: the runs whose program
         * is to be started or checked. It needs no scope, because it is how the broker finds the scopes to work in.
         */
        readonly listActive: Effect.Effect<readonly Run[], StorageUnavailable>;
        /**
         * Records that the run of the organization in scope finished a stage, and moves the run to stage done, in one
         * step under the lock on the run, so a stage is never recorded for a run that could not move. A stage already
         * recorded is recorded once: the run is answered as it is and nothing changes. Refused, with nothing recorded,
         * unless the run moves allow stage done from the run's state. Another organization's run is not found.
         */
        readonly recordStageDone: (
            id: typeof RunId.Type,
            stage: typeof StageName.Type,
        ) => Effect.Effect<Run, RunMoveRefused | RunNotFound | StorageUnavailable, OrganizationRepository>;
        /** The stages the run of the organization in scope has finished, in the order they finished; another organization's run is not found. */
        readonly stagesDone: (
            id: typeof RunId.Type,
        ) => Effect.Effect<
            readonly (typeof StageName.Type)[],
            RunNotFound | StorageUnavailable,
            OrganizationRepository
        >;
        /** Every state change of the run of the organization in scope, oldest first; another organization's run is not found. */
        readonly changes: (
            id: typeof RunId.Type,
        ) => Effect.Effect<readonly RunStateChange[], RunNotFound | StorageUnavailable, OrganizationRepository>;
    }
>()("repo-sandbox/domain/run/ports/RunRepository") {}
