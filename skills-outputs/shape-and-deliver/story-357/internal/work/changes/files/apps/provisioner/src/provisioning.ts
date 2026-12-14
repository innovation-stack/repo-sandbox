import { ProvisioningFailed } from "@repo-sandbox/domain/organization/errors";
import { CloudResource, type FailureReason, type Organization } from "@repo-sandbox/domain/organization/model";
import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import { forOrganization } from "@repo-sandbox/domain/organization/operations";
import {
    CloudResourceRepository,
    OrganizationConfigurations,
    OrganizationDirectory,
    OrganizationProvisioner,
    OrganizationRepository,
    type PreparationEnd,
} from "@repo-sandbox/domain/organization/ports";
import { DiskImages, LatestRelease } from "@repo-sandbox/domain/release/ports";
import { retry } from "@repo-sandbox/retry/retry-policy";
import { type Cause, Duration, Effect, FiberSet, Option, Semaphore } from "effect";

// Spans and logs here carry the organization's id and counts, never what the provider returned: the provider's failure
// is reduced to its reason (see `OrganizationProvisioner`), and the retry gives up without logging what it gave up on.

/**
 * How long a preparation may run, and how long a removal may stand from the entry that it started, before the
 * organization ends failed or deletion failed with the reason `timeout`: the one place the limits are written. A removal
 * holds nothing while the cloud works, so its limit is generous; failing early would only show a failure for a removal the
 * cloud goes on to finish. A test passes shorter ones. Both are margins over what was measured: a sandbox group was
 * made in 39 to 49 seconds and a resource group removed in 69 seconds.
 */
const defaultLimits = { preparation: Duration.minutes(15), removal: Duration.minutes(30) };

/** The limits one pass works within. */
export type Limits = { readonly preparation: Duration.Input; readonly removal: Duration.Input };

/** The reasons a cloud passes by itself; every other reason needs a person, so the run ends at once. */
const passesByItself: ReadonlySet<typeof FailureReason.Type> = new Set(["unreachable", "quota exceeded"]);

/** One kind of cloud resource an organization keeps. */
type CloudResourceKind = typeof CloudResource.fields.kind.Type;

/** The reason a failure of the provider comes to: its own, or unknown when the retry gave up on something else. */
const reasonOf = (failure: ProvisioningFailed | { readonly last: unknown }): typeof FailureReason.Type =>
    failure instanceof ProvisioningFailed
        ? failure.reason
        : failure.last instanceof ProvisioningFailed
          ? failure.last.reason
          : "unknown";

/**
 * Prepares each kind of cloud resource the organization has not kept, in order, keeping each as it is made. A kind kept
 * before a crash is not asked for again, and one made in the cloud but not kept is made again without error, which the
 * provider guarantees.
 * @param organization an organization that is preparing
 * @param wanted which kinds to prepare, all by default
 */
const prepareMissing = (organization: Organization, wanted: (kind: CloudResourceKind) => boolean = () => true) =>
    Effect.gen(function* () {
        const provisioner = yield* OrganizationProvisioner;
        const resources = yield* CloudResourceRepository;
        const kept = new Set((yield* resources.list).map((resource) => resource.kind));
        for (const kind of CloudResource.fields.kind.literals) {
            if (kept.has(kind) || !wanted(kind)) {
                continue;
            }
            const resource = yield* retry(provisioner.prepare(organization, kind), {
                preset: "background",
                worthRetrying: (failure) => passesByItself.has(failure.reason),
            });
            // The address is kept before the next step starts, so a crash between two steps is repaired by preparing again.
            yield* resources.record(resource);
            yield* Effect.log("Cloud resource kept");
        }
    });

const prepare = (organization: Organization, limits: Limits) =>
    Effect.gen(function* () {
        const directory = yield* OrganizationDirectory;
        const configurations = yield* OrganizationConfigurations;
        const log = yield* AuditLogRepository;
        // One more than the starts already saved; one provisioner runs at a time, so nothing else counts meanwhile.
        const attempt = (yield* log.count("preparation started")) + 1;
        yield* log.record({ kind: "preparation started", projectId: null, attempt, reason: null });
        yield* Effect.log("Preparation started").pipe(Effect.annotateLogs({ "preparation.attempt": attempt }));
        // The organization's limits are read first: a preparation needs them, and one without them ends failed with the
        // reason, in the same transaction as its entry, so nothing is left half-done. The provider reads them again, as
        // its own request needs them, so nothing but the organization's id crosses the port.
        const end = yield* configurations.current.pipe(
            Effect.andThen(prepareMissing(organization)),
            Effect.as<PreparationEnd>({ status: "ready" }),
            Effect.catchTags({
                OrganizationConfigurationMissing: () =>
                    Effect.succeed<PreparationEnd>({ status: "failed", reason: "configuration missing" }),
                OrganizationConfigurationUnreadable: () =>
                    Effect.succeed<PreparationEnd>({ status: "failed", reason: "configuration unreadable" }),
                ProvisioningFailed: (failure) =>
                    Effect.succeed<PreparationEnd>({ status: "failed", reason: reasonOf(failure) }),
                // The last failure is the provider's own; anything else cannot be told apart, so it is unknown.
                RetryGaveUp: (gaveUp) => Effect.succeed<PreparationEnd>({ status: "failed", reason: reasonOf(gaveUp) }),
            }),
            // A preparation still running when its time is spent is stopped: the organization fails with the reason, and
            // deleting it removes whatever it made.
            Effect.timeoutOrElse({
                duration: limits.preparation,
                orElse: () => Effect.succeed<PreparationEnd>({ status: "failed", reason: "timeout" }),
            }),
        );
        yield* directory.finishPreparation(end, attempt);
        yield* Effect.log(end.status === "ready" ? "Preparation succeeded" : "Preparation failed").pipe(
            Effect.annotateLogs({ "preparation.attempt": attempt }),
        );
    });

/**
 * Prepares one organization: records that it started, reads its configuration, asks the provider for each resource not
 * yet kept, retrying what passes by itself, then ends it ready or failed with the reason. An organization the store
 * cannot be written for stays preparing, to be prepared again by a later pass.
 * @param organization an organization that is preparing
 * @param limits how long the preparation may take
 */
const prepareOrganization = (organization: Organization, limits: Limits) =>
    prepare(organization, limits).pipe(
        Effect.provideService(OrganizationRepository, { id: organization.id }),
        Effect.catchTags({
            StorageUnavailable: () => Effect.logWarning("Storage unavailable: preparation will be retried"),
            // Moved on by something else since the list was read: nothing is left to prepare.
            OrganizationStatusMoveRefused: () => Effect.logWarning("Organization is no longer preparing"),
        }),
        forOrganization(organization.id),
        Effect.withSpan("provisioning.prepareOrganization"),
    );

/**
 * Gives a ready organization what the latest release needs of it: the registry it lacks, made as for a new organization,
 * then the copy of the latest release into its registry and the disk image made from the copy, whose id is kept with the
 * organization and the release, and last the file store it lacks, so a file store that fails does not hold back the
 * organization's release. An organization that holds a disk image of any release is left as it is, a newer release
 * not being rolled out to organizations already given one, and with no release recorded only what the organization lacks
 * is made. Each step changes nothing already made, so a failure at any of them is repaired by the next pass, which is the
 * retry: a pass holds a turn for one attempt, bounded by the preparation limit, and giving an existing organization its
 * file store can wait minutes for Azure to apply the role, so the preparation of a new organization is not kept waiting
 * behind a release that cannot be copied. The organization's status is never touched.
 * @param organization a ready organization
 */
const giveLatestRelease = (organization: Organization) =>
    Effect.gen(function* () {
        const provisioner = yield* OrganizationProvisioner;
        const images = yield* DiskImages;
        const latest = yield* (yield* LatestRelease).current;
        yield* prepareMissing(organization, (kind) => kind !== "file store");
        if (Option.isSome(latest) && !(yield* images.holdsAny)) {
            const release = latest.value;
            yield* provisioner.copyRelease(organization, release);
            yield* Effect.log("Release copied");
            const id = yield* provisioner.createDiskImage(organization, release);
            // The id is kept as soon as the image is ready, so a crash between the two is repaired by finding the image again.
            yield* images.record({ releaseVersion: release.version, id });
            yield* Effect.log("Disk image kept");
        }
        yield* prepareMissing(organization);
    });

/** Whether a reason is one only a person can mend: the cloud's own passing troubles and a time spent are tried again by a pass. */
const needsAPerson = (reason: typeof FailureReason.Type) => !passesByItself.has(reason) && reason !== "timeout";

/**
 * Gives one ready organization the latest release, as `giveLatestRelease` says. A failure of the provider, a storage that
 * cannot be written and a time spent leave the organization as it is, to be given the release by a later pass.
 * @param organization a ready organization
 * @param limits how long the work may take
 * @returns whether the attempt failed for a reason a person must see, so the passes leave the organization alone
 */
const giveRelease = (organization: Organization, limits: Limits) =>
    giveLatestRelease(organization).pipe(
        Effect.as(false),
        Effect.provideService(OrganizationRepository, { id: organization.id }),
        Effect.timeoutOrElse({
            duration: limits.preparation,
            orElse: () =>
                Effect.logWarning("Release not given in time: it will be given by a later pass").pipe(Effect.as(false)),
        }),
        Effect.catchTags({
            StorageUnavailable: () =>
                Effect.logWarning("Storage unavailable: the release will be given by a later pass").pipe(
                    Effect.as(false),
                ),
            ProvisioningFailed: (failure) =>
                Effect.logWarning(
                    needsAPerson(failure.reason)
                        ? "Release not given: a person must look into it"
                        : "Release not given: it will be given by a later pass",
                ).pipe(
                    Effect.annotateLogs({ "release.failure": failure.reason }),
                    Effect.as(needsAPerson(failure.reason)),
                ),
            RetryGaveUp: (gaveUp) =>
                Effect.logWarning(
                    needsAPerson(reasonOf(gaveUp))
                        ? "Release not given: a person must look into it"
                        : "Release not given: it will be given by a later pass",
                ).pipe(
                    Effect.annotateLogs({ "release.failure": reasonOf(gaveUp) }),
                    Effect.as(needsAPerson(reasonOf(gaveUp))),
                ),
        }),
        forOrganization(organization.id),
        Effect.withSpan("provisioning.giveRelease"),
    );

/** How one asking of the cloud ended: it removed everything, it has not finished, or it failed with a reason a person must see. */
type RemovalAsk =
    | { readonly end: "gone" }
    | { readonly end: "pending" }
    | { readonly end: "failed"; readonly reason: typeof FailureReason.Type };

const removeResources = (organization: Organization, limits: Limits) =>
    Effect.gen(function* () {
        const directory = yield* OrganizationDirectory;
        const provisioner = yield* OrganizationProvisioner;
        const log = yield* AuditLogRepository;
        // The call that started the deletion saved its entry, so this is the attempt it began; at least 1 for one begun
        // before entries were kept.
        const attempt = Math.max(1, yield* log.count("deletion started"));
        // The cloud is asked how far the removal is and never waited for, so what it answers while it works costs the pass
        // nothing. A failure that passes by itself leaves the removal for the next pass, which asks again.
        const asked: RemovalAsk = yield* provisioner.remove(organization).pipe(
            Effect.map((state): RemovalAsk => ({ end: state === "gone" ? "gone" : "pending" })),
            Effect.catchTag("ProvisioningFailed", (failed) =>
                Effect.succeed<RemovalAsk>(
                    passesByItself.has(failed.reason) ? { end: "pending" } : { end: "failed", reason: failed.reason },
                ),
            ),
        );
        if (asked.end === "pending") {
            // The limit counts from the entry that the deletion started, by the store's clock, so a restart gives no fresh
            // time. The cloud was asked first, so a removal it has finished is never failed for being late.
            const age = yield* log.ageOfLatest("deletion started");
            if (Option.isNone(age) || !Duration.isGreaterThan(age.value, Duration.fromInputUnsafe(limits.removal))) {
                return;
            }
        }
        // Only once the cloud has confirmed are the saved resources and the record removed, in one step.
        if (asked.end === "gone") {
            yield* directory.finishRemoval(attempt).pipe(
                // A project made while the organization was deleting keeps its record: the removal ends failed.
                Effect.catchTag("OrganizationHasProjects", () =>
                    directory.failRemoval("unknown", attempt).pipe(Effect.asVoid),
                ),
            );
            yield* Effect.log("Removal finished").pipe(Effect.annotateLogs({ "deletion.attempt": attempt }));
            return;
        }
        yield* directory.failRemoval(asked.end === "failed" ? asked.reason : "timeout", attempt);
        yield* Effect.log("Removal failed").pipe(Effect.annotateLogs({ "deletion.attempt": attempt }));
    });

/**
 * Takes one organization that is deleting a step further: asks the provider how far the removal of its cloud resources is,
 * and only once it has confirmed removes the saved resources and the record, with the entry that the deletion finished. A
 * removal that fails ends deletion failed with the reason, and one the cloud has not finished when its limit is spent
 * ends so with the reason `timeout`. Otherwise it stays deleting for the next pass, as it does when the store cannot be
 * written, and asking again is safe.
 * @param organization an organization that is deleting
 * @param limits how long the removal may stand
 */
const removeOrganization = (organization: Organization, limits: Limits) =>
    removeResources(organization, limits).pipe(
        Effect.provideService(OrganizationRepository, { id: organization.id }),
        Effect.catchTags({
            StorageUnavailable: () => Effect.logWarning("Storage unavailable: removal will be retried"),
            // Moved on by something else since the list was read: nothing is left to remove.
            OrganizationStatusMoveRefused: () => Effect.logWarning("Organization is no longer deleting"),
        }),
        forOrganization(organization.id),
        Effect.withSpan("provisioning.removeOrganization"),
    );

/**
 * The provisioner's passes over one run. A pass takes every organization that is deleting a step further, which waits for
 * nothing, and hands each organization that is preparing, and each ready one still lacking its registry or holding
 * no disk image while a release is recorded, and not already being worked on, to the next free turn: a turn is one of `concurrency`, taken in
 * the order the organizations are handed over (oldest first), and a pass ends without waiting for any of them. So an
 * organization created while others are prepared is handed a turn by the very next pass, and a removal that stands for
 * long holds nothing. A restart loses only what the store and the cloud also hold.
 * @param limits how long a preparation may take and how long a removal may stand
 * @param concurrency how many organizations are prepared at once; one by default, and never fewer
 * @returns `pass`, to run at every poll, and `settled`, which ends once every preparation handed over has ended
 */
export const makeProvisioning = (limits: Limits = defaultLimits, concurrency = 1) =>
    Effect.gen(function* () {
        const running = yield* FiberSet.make<unknown, never>();
        const turns = yield* Semaphore.make(Math.max(1, concurrency));
        // Only this process hands out turns, and one pass at a time, so no organization is handed over twice.
        const handedOver = new Set<Organization["id"]>();
        // What a preparation died of when it was not a failure the pass reports: the next pass fails with it, as a pass that
        // prepared in line would have, so a defect never goes unseen.
        let unexpected: Cause.Cause<never> | undefined;
        // Organizations whose last attempt at a release failed for a reason a person must see: a pass leaves them alone, as
        // trying again would only repeat the same calls to the cloud every few seconds. A restart, which is what a mended
        // configuration or role asks for, tries them again.
        const needingAPerson = new Set<Organization["id"]>();

        const inTurn = <R>(organization: Organization, work: Effect.Effect<void, never, R>) =>
            work.pipe(
                turns.withPermits(1),
                Effect.catchCause((cause) =>
                    Effect.sync(() => {
                        unexpected ??= cause;
                    }),
                ),
                Effect.ensuring(Effect.sync(() => handedOver.delete(organization.id))),
            );

        const pass = Effect.gen(function* () {
            if (unexpected !== undefined) {
                return yield* Effect.failCause(unexpected);
            }
            const directory = yield* OrganizationDirectory;
            const preparing = yield* directory.listPreparing;
            const deleting = yield* directory.listDeleting;
            const awaiting = yield* directory.listAwaitingRelease;
            const waiting = preparing.filter((organization) => !handedOver.has(organization.id));
            const releasing = awaiting.filter(
                (organization) => !handedOver.has(organization.id) && !needingAPerson.has(organization.id),
            );
            if (waiting.length > 0 || releasing.length > 0) {
                yield* Effect.log("Provisioning organizations").pipe(
                    Effect.annotateLogs({
                        "organizations.preparing": waiting.length,
                        "organizations.awaiting-release": releasing.length,
                        "organizations.deleting": deleting.length,
                    }),
                );
            }
            yield* Effect.forEach(deleting, (organization) => removeOrganization(organization, limits), {
                discard: true,
            });
            for (const organization of waiting) {
                handedOver.add(organization.id);
                yield* FiberSet.run(running, inTurn(organization, prepareOrganization(organization, limits)));
            }
            for (const organization of releasing) {
                handedOver.add(organization.id);
                yield* FiberSet.run(
                    running,
                    inTurn(
                        organization,
                        giveRelease(organization, limits).pipe(
                            Effect.tap((stuck) => Effect.sync(() => stuck && needingAPerson.add(organization.id))),
                            Effect.asVoid,
                        ),
                    ),
                );
            }
        }).pipe(
            Effect.catchTag("StorageUnavailable", () =>
                Effect.logWarning("Storage unavailable: the pass will be retried"),
            ),
            Effect.withSpan("provisioning.pass"),
        );

        const settled = FiberSet.awaitEmpty(running).pipe(
            Effect.andThen(
                Effect.suspend(() => (unexpected === undefined ? Effect.void : Effect.failCause(unexpected))),
            ),
        );

        return { pass, settled };
    });

/**
 * One pass to its end: the same as `makeProvisioning`'s pass, then the wait for every preparation it handed over, one at
 * a time. A run that goes on uses `makeProvisioning`; this is what a test or a single run asks for.
 * @param limits how long a preparation may take and how long a removal may stand
 * @param concurrency how many organizations are prepared at once
 */
export const provision = (limits: Limits = defaultLimits, concurrency = 1) =>
    Effect.gen(function* () {
        const { pass, settled } = yield* makeProvisioning(limits, concurrency);
        yield* pass;
        yield* settled;
    }).pipe(Effect.scoped);
