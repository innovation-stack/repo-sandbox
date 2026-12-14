import { Context, type Effect, type Scope } from "effect";
import type { StorageUnavailable } from "../storage/errors";
import type {
    OrganizationAddressNameRaced,
    OrganizationConfigurationMissing,
    OrganizationConfigurationUnreadable,
    OrganizationFailureReasonRefused,
    OrganizationHasProjects,
    OrganizationNameAlreadyUsed,
    OrganizationNotFound,
    OrganizationStatusMoveRefused,
    OrganizationStillPreparing,
    ProvisionerAlreadyRunning,
    ProvisioningFailed,
} from "./errors";
import type { DiskImage, Release } from "../release/model";
import type {
    CloudResource,
    FailureReason,
    Organization,
    OrganizationConfiguration,
    OrganizationName,
    OrganizationSlug,
} from "./model";

/**
 * The organization a call acts for, the tenant scope: every other repository requires it and filters by its id, so a
 * query that names no organization does not compile. It holds no methods because it is not a store of organizations.
 */
export class OrganizationRepository extends Context.Service<
    OrganizationRepository,
    { readonly id: Organization["id"] }
>()("repo-sandbox/domain/organization/ports/OrganizationRepository") {}

/** What an organization is made from: the store adds its id, its status and its time. */
export type NewOrganization = Pick<Organization, "name" | "slug" | "placement">;

/** What a cloud resource is made from: the store adds its organization and its time. */
export type NewCloudResource = Pick<CloudResource, "kind" | "address">;

/** The status an organization moves to, with the reason when it is a failure; the store refuses a reason outside the closed set. */
export type OrganizationMove =
    | { readonly status: "preparing" | "ready" | "deleting" }
    | { readonly status: "failed" | "deletion failed"; readonly reason: string };

/** How a preparation ended: ready, or failed with the one reason the provider gave. */
export type PreparationEnd =
    { readonly status: "ready" } | { readonly status: "failed"; readonly reason: typeof FailureReason.Type };

/** @effect-expect-leaking OrganizationRepository */
export class OrganizationDirectory extends Context.Service<
    OrganizationDirectory,
    {
        /** The organization in scope, as the store holds it. */
        readonly current: Effect.Effect<Organization, StorageUnavailable, OrganizationRepository>;
        /** Every organization, A to Z ignoring letter case, whoever asks: it needs no scope, because it is not one organization's. */
        readonly list: Effect.Effect<readonly Organization[], StorageUnavailable>;
        /** The organization that has the address name; it needs no scope, because it is how a call finds its scope. */
        readonly getBySlug: (
            slug: typeof OrganizationSlug.Type,
        ) => Effect.Effect<Organization, OrganizationNotFound | StorageUnavailable>;
        /**
         * Created preparing, with a copy of the placement it is given, its own configuration with the defaults the
         * migration fixed, and its `organization created` audit log entry saved with it, in one transaction, so it holds
         * its placement, its status, its configuration and its entry or does not exist.
         * Refused when another organization has the name, whatever its case. Its address name follows the rules the
         * caller applied and is not yet used; one that another organization took since is refused so the caller can ask
         * for the next.
         */
        readonly create: (
            organization: NewOrganization,
        ) => Effect.Effect<
            Organization,
            OrganizationAddressNameRaced | OrganizationNameAlreadyUsed | StorageUnavailable
        >;
        /**
         * Starts the removal of the organization the address name names: it moves to deleting, with its `deletion started`
         * audit log entry, in one transaction, and stays whole, its name and address name reserved, until the provisioner
         * has removed its resources. A ready or failed organization starts, and one whose deletion failed starts again as
         * a new attempt; one already deleting is left as it is. Refused while it has a project of any status, checked
         * under the organization's lock so a project made at the same moment is either seen or waits, and while it is
         * preparing. It needs no scope, because the organization it names is the one acted on, and no other changes.
         */
        readonly startRemoval: (
            slug: typeof OrganizationSlug.Type,
        ) => Effect.Effect<
            Organization["id"],
            OrganizationHasProjects | OrganizationNotFound | OrganizationStillPreparing | StorageUnavailable
        >;
        /** The address names of every organization that is `base` or starts with `base-`, which a new address name must avoid. */
        readonly addressNamesFrom: (base: string) => Effect.Effect<ReadonlySet<string>, StorageUnavailable>;
        /** The organization the address name names; none is not found. */
        readonly findByAddressName: (
            addressName: typeof OrganizationSlug.Type,
        ) => Effect.Effect<Organization, OrganizationNotFound | StorageUnavailable>;
        /** Whether no organization has the name, whatever its letter case. */
        readonly isNameFree: (name: typeof OrganizationName.Type) => Effect.Effect<boolean, StorageUnavailable>;
        /**
         * Moves the organization in scope to the status, keeping the reason of a failure. Refused unless the domain's
         * status moves allow it from the organization's status, so an organization that cannot move stays as it is; a
         * failure whose reason is none of the closed set is refused too, and nothing is kept.
         */
        readonly move: (
            to: OrganizationMove,
        ) => Effect.Effect<
            Organization,
            OrganizationFailureReasonRefused | OrganizationStatusMoveRefused | StorageUnavailable,
            OrganizationRepository
        >;
        /**
         * Every organization that is preparing, oldest first, whichever it is; it needs no scope, because it is how the
         * provisioner finds the scopes to work in.
         */
        readonly listPreparing: Effect.Effect<readonly Organization[], StorageUnavailable>;
        /** Every organization that is deleting, oldest first, whichever it is; it needs no scope, for the same reason as `listPreparing`. */
        readonly listDeleting: Effect.Effect<readonly Organization[], StorageUnavailable>;
        /**
         * Every ready organization that keeps no organization registry, no organization network or no file store, or that
         * holds no disk image of the latest recorded release while one is recorded, oldest first, whichever it is; it needs no scope,
         * for the same reason as `listPreparing`. A preparing, failed or deleting organization is never among them, and an organization that holds
         * all of them is not, so asking again lists only what a pass has not yet finished.
         */
        readonly listAwaitingRelease: Effect.Effect<readonly Organization[], StorageUnavailable>;
        /**
         * Moves the organization in scope, which is preparing, to ready or failed and saves its `preparation succeeded`
         * or `preparation failed` audit log entry, with the attempt it is given and the failure's reason,
         * in one transaction: it holds the new status and its entry or neither. Refused when it is not preparing.
         */
        readonly finishPreparation: (
            end: PreparationEnd,
            attempt: number,
        ) => Effect.Effect<Organization, OrganizationStatusMoveRefused | StorageUnavailable, OrganizationRepository>;
        /**
         * Ends the removal of the organization in scope, which is deleting, once the cloud has confirmed its resources are
         * gone: its saved cloud resources, its users, its configuration and its record are removed and its
         * `deletion finished` audit log entry, with the attempt it is given, is saved, in one transaction. Refused when it
         * is not deleting, and when a project was made in it since, which the record cannot outlive.
         */
        readonly finishRemoval: (
            attempt: number,
        ) => Effect.Effect<
            void,
            OrganizationHasProjects | OrganizationStatusMoveRefused | StorageUnavailable,
            OrganizationRepository
        >;
        /**
         * Moves the organization in scope, which is deleting, to deletion failed with the failure's reason and saves its
         * `deletion failed` audit log entry, with the attempt it is given, in one transaction. Its resources stay as they
         * are. Refused when it is not deleting.
         */
        readonly failRemoval: (
            reason: typeof FailureReason.Type,
            attempt: number,
        ) => Effect.Effect<Organization, OrganizationStatusMoveRefused | StorageUnavailable, OrganizationRepository>;
    }
>()("repo-sandbox/domain/organization/ports/OrganizationDirectory") {}

/** @effect-expect-leaking OrganizationRepository */
export class CloudResourceRepository extends Context.Service<
    CloudResourceRepository,
    {
        /**
         * Keeps the organization in scope's cloud resource of the kind at the address; one already kept of that kind
         * is returned as it is, with the address first recorded, so a run that starts again changes nothing further.
         * Its resources go with the organization's record, when its removal ends.
         */
        readonly record: (
            resource: NewCloudResource,
        ) => Effect.Effect<CloudResource, StorageUnavailable, OrganizationRepository>;
        /** Every cloud resource of the organization in scope, in order of kind, never another organization's. */
        readonly list: Effect.Effect<readonly CloudResource[], StorageUnavailable, OrganizationRepository>;
    }
>()("repo-sandbox/domain/organization/ports/CloudResourceRepository") {}

/**
 * Reads the organization in scope's configuration, the only place its limits are kept. Nothing in the product changes it
 * yet: only a migration does.
 *
 * @effect-expect-leaking OrganizationRepository
 */
export class OrganizationConfigurations extends Context.Service<
    OrganizationConfigurations,
    {
        /** The organization in scope's configuration; none kept is missing, and one the domain refuses is unreadable. */
        readonly current: Effect.Effect<
            OrganizationConfiguration,
            OrganizationConfigurationMissing | OrganizationConfigurationUnreadable | StorageUnavailable,
            OrganizationRepository
        >;
    }
>()("repo-sandbox/domain/organization/ports/OrganizationConfigurations") {}

/**
 * Lets one provisioner run at a time. It is held until the scope that acquired it closes, and released when the
 * process holding it is gone, however it ended, so a provisioner that was killed leaves nothing to clean up.
 */
export class ProvisionerLock extends Context.Service<
    ProvisionerLock,
    {
        /** Takes the lock for the scope, or is refused at once when another provisioner holds it; it never waits. */
        readonly acquire: Effect.Effect<void, ProvisionerAlreadyRunning | StorageUnavailable, Scope.Scope>;
    }
>()("repo-sandbox/domain/organization/ports/ProvisionerLock") {}

/** What asking the cloud to remove an organization's resources answered: they are `gone`, or the cloud is `still deleting` them. */
export type RemovalState = "gone" | "still deleting";

/**
 * @definition Provisioning is making an organization's cloud resources real, one organization at a time, with a status
 * the product shows; it is not deploying the product.
 *
 * What provisioning asks of a cloud, as a service the provisioner calls: the real provider talks to the cloud, and the
 * in-memory one stands in for it in tests and local runs.
 */
export class OrganizationProvisioner extends Context.Service<
    OrganizationProvisioner,
    {
        /**
         * Prepares the organization's cloud resource of the kind in its placement and gives back where it can be reached.
         * The provisioner asks for each kind in the order of `CloudResource.fields.kind` and keeps each answer, so a restart asks
         * only for the kinds not kept. Preparing a kind again finishes what an earlier call began and changes nothing
         * already made, so a run that starts again is safe. It fails with the one reason the cloud gave, never its message.
         */
        readonly prepare: (
            organization: Pick<Organization, "id" | "placement">,
            kind: CloudResource["kind"],
        ) => Effect.Effect<NewCloudResource, ProvisioningFailed>;
        /**
         * Copies the release, by its digest, from the application's registry into the organization's registry, so the
         * organization's registry then holds the very digest the application's does. Copying a release already copied
         * changes nothing. It fails with the one reason the cloud gave, never its message.
         */
        readonly copyRelease: (
            organization: Pick<Organization, "id" | "placement">,
            release: Pick<Release, "digest">,
        ) => Effect.Effect<void, ProvisioningFailed>;
        /**
         * Makes the disk image of a release already copied into the organization's registry, in the organization's sandbox
         * group, and gives back its id once it is ready to boot a sandbox. The pull token it needs lives only inside this
         * call and is removed when the call ends, whatever the end. An image of this release already made in the group is
         * found and its id given back, so asking again never makes a second. It fails with the one reason the cloud gave.
         */
        readonly createDiskImage: (
            organization: Pick<Organization, "id" | "placement">,
            release: Pick<Release, "digest">,
        ) => Effect.Effect<DiskImage["id"], ProvisioningFailed>;
        /**
         * Asks the cloud to remove every cloud resource the organization owns, kept or not: it works from the organization
         * alone, so what a failed or interrupted preparation left goes too. It never waits for the cloud to finish: it
         * answers `gone` once the cloud has confirmed, and `still deleting` while it has not, and the provisioner asks again
         * on a later pass. A resource already gone counts as removed, and asking again changes nothing, so a removal can be
         * asked for as often as needed. It fails with the one reason the cloud gave.
         */
        readonly remove: (organization: Pick<Organization, "id">) => Effect.Effect<RemovalState, ProvisioningFailed>;
    }
>()("repo-sandbox/domain/organization/ports/OrganizationProvisioner") {}
