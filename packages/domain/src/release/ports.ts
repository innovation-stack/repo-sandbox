import { Context, type Effect, type Option } from "effect";
import type { OrganizationRepository } from "../organization/ports";
import type { StorageUnavailable } from "../storage/errors";
import type { ReleaseAlreadyRecorded } from "./errors";
import type { DiskImage, Release } from "./model";

export class ReleaseRepository extends Context.Service<
    ReleaseRepository,
    {
        /** Whether a release of this version is already recorded, so a build can stop before it pushes anything. */
        readonly isRecorded: (version: Release["version"]) => Effect.Effect<boolean, StorageUnavailable>;
        /** Records a published release; one whose version is already recorded is refused, and the first is kept. */
        readonly record: (release: Release) => Effect.Effect<void, ReleaseAlreadyRecorded | StorageUnavailable>;
    }
>()("repo-sandbox/domain/release/ports/ReleaseRepository") {}

/** Reads the latest recorded release, which is what every organization's disk image is made from. */
export class LatestRelease extends Context.Service<
    LatestRelease,
    {
        /** The release built last, by its build time, or none while no release is recorded; versions of one day cannot be ordered. */
        readonly current: Effect.Effect<Option.Option<Release>, StorageUnavailable>;
    }
>()("repo-sandbox/domain/release/ports/LatestRelease") {}

/**
 * The disk images of the organization in scope, one for each release at most.
 *
 * @effect-expect-leaking OrganizationRepository
 */
export class DiskImages extends Context.Service<
    DiskImages,
    {
        /** Whether the organization in scope holds a disk image of any release: one that does is not given a newer release. */
        readonly holdsAny: Effect.Effect<boolean, StorageUnavailable, OrganizationRepository>;
        /**
         * The organization in scope's disk image made last, whatever its release, or none while it holds none. An
         * organization holds one image for each release and is given a new release only while it holds none, so this is the
         * image of the only release it holds.
         */
        readonly newest: Effect.Effect<Option.Option<DiskImage>, StorageUnavailable, OrganizationRepository>;
        /** The organization in scope's disk image of the release with this version, or none. */
        readonly of: (
            version: Release["version"],
        ) => Effect.Effect<Option.Option<DiskImage>, StorageUnavailable, OrganizationRepository>;
        /**
         * Records the organization in scope's disk image of a release with its id; one already recorded for that release is
         * returned as it is, with the id first recorded, so a run that starts again changes nothing further. It goes with the
         * organization's record, when its removal ends.
         */
        readonly record: (
            image: Pick<DiskImage, "releaseVersion" | "id">,
        ) => Effect.Effect<DiskImage, StorageUnavailable, OrganizationRepository>;
    }
>()("repo-sandbox/domain/release/ports/DiskImages") {}
