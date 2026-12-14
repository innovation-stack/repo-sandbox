import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import {
    OrganizationAddressNameRaced,
    OrganizationConfigurationMissing,
    OrganizationConfigurationUnreadable,
    OrganizationFailureReasonRefused,
    OrganizationHasProjects,
    OrganizationNameAlreadyUsed,
    OrganizationNotFound,
    OrganizationStatusMoveRefused,
    OrganizationStillPreparing,
} from "@repo-sandbox/domain/organization/errors";
import {
    CloudResource,
    FailureReason,
    Organization,
    OrganizationConfiguration,
    fileStore,
    organizationNetwork,
    organizationRegistry,
    OrganizationStatus,
    statusMoves,
    type OrganizationName,
    type OrganizationSlug,
} from "@repo-sandbox/domain/organization/model";
import {
    CloudResourceRepository,
    type NewCloudResource,
    type NewOrganization,
    OrganizationConfigurations,
    OrganizationDirectory,
    type OrganizationMove,
    OrganizationRepository,
    type PreparationEnd,
} from "@repo-sandbox/domain/organization/ports";
import type { StorageUnavailable } from "@repo-sandbox/domain/storage/errors";
import { and, asc, eq, inArray, like, or, sql } from "drizzle-orm";
import { DateTime, Effect, Layer, Schema } from "effect";
import { SqlError } from "effect/sql";
import { Db } from "../client/db";
import { isForeignKeyViolation, isUniqueViolation, unavailableOrDie } from "../client/failures";
import { cloudResources } from "./schema/cloud-resources";
import { organizationConfigurations } from "./schema/organization-configurations";
import { nameIndex, organizations, slugIndex } from "./schema/organizations";

const decodeOrganization = Schema.decodeUnknownEffect(Organization);
const decodeConfiguration = Schema.decodeUnknownEffect(OrganizationConfiguration);
const decodeCloudResource = Schema.decodeUnknownEffect(CloudResource);
const decodeFailureReason = Schema.decodeUnknownEffect(FailureReason);

// The placement is three columns; `row` is undefined when a statement returns no row, which decoding then refuses.
const toOrganization = (row: typeof organizations.$inferSelect | undefined) =>
    decodeOrganization(
        row === undefined
            ? undefined
            : {
                  id: row.id,
                  name: row.name,
                  slug: row.slug,
                  placement: { cloud: row.placementCloud, region: row.placementRegion },
                  status: row.status,
                  failureReason: row.failureReason,
                  createdAt: row.createdAt,
              },
    );

export const OrganizationDirectoryDb = Layer.effect(
    OrganizationDirectory,
    Effect.gen(function* () {
        const db = yield* Db;
        // Its own queries join the transaction `create` opens, because both run on the one client.
        const auditLog = yield* AuditLogRepository;
        const current = Effect.gen(function* () {
            const scope = yield* OrganizationRepository;
            const [row] = yield* db
                .select()
                .from(organizations)
                .where(eq(organizations.id, scope.id))
                .pipe(Effect.catch(unavailableOrDie));
            // The scope's id names a stored organization, so a missing row is a defect, not a failure to show.
            return yield* toOrganization(row).pipe(Effect.orDie);
        }).pipe(Effect.withSpan("OrganizationDirectory.current"));
        const list = Effect.gen(function* () {
            const rows = yield* db
                .select()
                .from(organizations)
                // The expression of the unique name index, so no two organizations tie.
                .orderBy(asc(sql`lower(${organizations.name})`))
                .pipe(Effect.catch(unavailableOrDie));
            return yield* Effect.forEach(rows, (row) => toOrganization(row).pipe(Effect.orDie));
        }).pipe(Effect.withSpan("OrganizationDirectory.list"));
        const getBySlug = Effect.fn("OrganizationDirectory.getBySlug")(function* (slug: typeof OrganizationSlug.Type) {
            const [row] = yield* db
                .select()
                .from(organizations)
                .where(eq(organizations.slug, slug))
                .pipe(Effect.catch(unavailableOrDie));
            if (row === undefined) {
                return yield* new OrganizationNotFound();
            }
            return yield* toOrganization(row).pipe(Effect.orDie);
        });
        // One transaction holds the row with its placement and status, its configuration and the audit log entry, so a
        // refusal leaves none of them, and no organization exists without a configuration.
        const create = Effect.fn("OrganizationDirectory.create")(function* (organization: NewOrganization) {
            const createdAt = yield* DateTime.nowAsDate;
            return yield* db
                .transaction((tx) =>
                    Effect.gen(function* () {
                        const [row] = yield* tx
                            .insert(organizations)
                            .values({
                                id: Bun.randomUUIDv7(),
                                name: organization.name,
                                slug: organization.slug,
                                placementCloud: organization.placement.cloud,
                                placementRegion: organization.placement.region,
                                status: "preparing",
                                failureReason: null,
                                createdAt,
                            })
                            .returning()
                            .pipe(
                                Effect.catch(
                                    (
                                        error,
                                    ): Effect.Effect<
                                        never,
                                        OrganizationAddressNameRaced | OrganizationNameAlreadyUsed | StorageUnavailable
                                    > => {
                                        if (isUniqueViolation(error, nameIndex)) {
                                            return Effect.fail(new OrganizationNameAlreadyUsed());
                                        }
                                        return isUniqueViolation(error, slugIndex)
                                            ? Effect.fail(new OrganizationAddressNameRaced())
                                            : unavailableOrDie(error);
                                    },
                                ),
                            );
                        const created = yield* toOrganization(row).pipe(Effect.orDie);
                        // Only the key: every limit is the default the migration fixed.
                        yield* tx
                            .insert(organizationConfigurations)
                            .values({ organizationId: created.id })
                            .pipe(Effect.catch(unavailableOrDie));
                        // The entry belongs to the organization just made, whichever organization the call acts for.
                        yield* auditLog
                            .record({ kind: "organization created", projectId: null, attempt: 1, reason: null })
                            .pipe(Effect.provideService(OrganizationRepository, { id: created.id }));
                        return created;
                    }),
                )
                // What the transaction itself failed with (opening or committing it), not what its body failed with.
                .pipe(Effect.catchIf(SqlError.isSqlError, unavailableOrDie));
        });
        const addressNamesFrom = Effect.fn("OrganizationDirectory.addressNamesFrom")(function* (base: string) {
            // The address names that start like the new one; an address name has no `%` or `_`.
            const rows = yield* db
                .select({ slug: organizations.slug })
                .from(organizations)
                .where(or(eq(organizations.slug, base), like(organizations.slug, `${base}-%`)))
                .pipe(Effect.catch(unavailableOrDie));
            return new Set(rows.map((row) => row.slug));
        });
        const findByAddressName = Effect.fn("OrganizationDirectory.findByAddressName")(function* (
            addressName: typeof OrganizationSlug.Type,
        ) {
            const [row] = yield* db
                .select()
                .from(organizations)
                .where(eq(organizations.slug, addressName))
                .pipe(Effect.catch(unavailableOrDie));
            if (row === undefined) {
                return yield* new OrganizationNotFound();
            }
            return yield* toOrganization(row).pipe(Effect.orDie);
        });
        const isNameFree = Effect.fn("OrganizationDirectory.isNameFree")(function* (
            name: typeof OrganizationName.Type,
        ) {
            const [row] = yield* db
                .select({ id: organizations.id })
                // The expression of the unique name index, so the answer is the one creating would give.
                .from(organizations)
                .where(eq(sql`lower(${organizations.name})`, sql`lower(${name})`))
                .limit(1)
                .pipe(Effect.catch(unavailableOrDie));
            return row === undefined;
        });
        // One transaction holds the checks, the move to deleting and its audit log entry. The row is locked first and its
        // status read under the lock, so a preparation cannot finish between the check and the move, and a project made
        // at the same moment either committed before, which the project check then sees, or waits for this transaction.
        // The row stays, so its name and address name stay reserved until the provisioner ends the removal.
        const startRemoval = Effect.fn("OrganizationDirectory.startRemoval")(function* (
            slug: typeof OrganizationSlug.Type,
        ) {
            return yield* db
                .transaction((tx) =>
                    Effect.gen(function* () {
                        const [row] = yield* tx
                            .select()
                            .from(organizations)
                            .where(eq(organizations.slug, slug))
                            .for("update")
                            .pipe(Effect.catch(unavailableOrDie));
                        if (row === undefined) {
                            return yield* new OrganizationNotFound();
                        }
                        const organization = yield* toOrganization(row).pipe(Effect.orDie);
                        if (organization.status === "preparing") {
                            return yield* new OrganizationStillPreparing();
                        }
                        // Already deleting: another call started it and the provisioner has it, so nothing changes.
                        if (organization.status === "deleting") {
                            return organization.id;
                        }
                        // Read by name: a repository never imports another capability's table, and the foreign key from
                        // projects to organizations is what ties the two.
                        const [project] = yield* tx
                            .select({ id: sql<string>`id` })
                            .from(sql`projects`)
                            .where(sql`organization_id = ${organization.id}`)
                            .limit(1)
                            .pipe(Effect.catch(unavailableOrDie));
                        if (project !== undefined) {
                            return yield* new OrganizationHasProjects();
                        }
                        yield* tx
                            .update(organizations)
                            .set({ status: "deleting", failureReason: null })
                            .where(eq(organizations.id, organization.id))
                            .pipe(Effect.catch(unavailableOrDie));
                        const scope = { id: organization.id };
                        // One more than the starts already saved, so a retry after a failure is the next attempt.
                        const attempt =
                            (yield* auditLog
                                .count("deletion started")
                                .pipe(Effect.provideService(OrganizationRepository, scope))) + 1;
                        yield* auditLog
                            .record({ kind: "deletion started", projectId: null, attempt, reason: null })
                            .pipe(Effect.provideService(OrganizationRepository, scope));
                        return organization.id;
                    }),
                )
                .pipe(Effect.catchIf(SqlError.isSqlError, unavailableOrDie));
        });
        const move = Effect.fn("OrganizationDirectory.move")(function* (to: OrganizationMove) {
            const scope = yield* OrganizationRepository;
            // The statuses the domain allows to move to the one asked; the update names them, so two moves at once
            // cannot both succeed.
            const from = OrganizationStatus.literals.filter((status) => statusMoves[status].includes(to.status));
            if (from.length === 0) {
                return yield* new OrganizationStatusMoveRefused();
            }
            // The reason is checked here, before any write, so one outside the closed set keeps nothing and moves nothing.
            const failureReason =
                to.status === "failed" || to.status === "deletion failed"
                    ? yield* decodeFailureReason(to.reason).pipe(
                          Effect.mapError(() => new OrganizationFailureReasonRefused()),
                      )
                    : null;
            const [row] = yield* db
                .update(organizations)
                .set({ status: to.status, failureReason })
                .where(and(eq(organizations.id, scope.id), inArray(organizations.status, from)))
                .returning()
                .pipe(Effect.catch(unavailableOrDie));
            if (row === undefined) {
                return yield* new OrganizationStatusMoveRefused();
            }
            return yield* toOrganization(row).pipe(Effect.orDie);
        });
        const listPreparing = Effect.gen(function* () {
            const rows = yield* db
                .select()
                .from(organizations)
                .where(eq(organizations.status, "preparing"))
                // Oldest first, so organizations are prepared in the order they were created.
                .orderBy(asc(organizations.createdAt), asc(organizations.id))
                .pipe(Effect.catch(unavailableOrDie));
            return yield* Effect.forEach(rows, (row) => toOrganization(row).pipe(Effect.orDie));
        }).pipe(Effect.withSpan("OrganizationDirectory.listPreparing"));
        const listDeleting = Effect.gen(function* () {
            const rows = yield* db
                .select()
                .from(organizations)
                .where(eq(organizations.status, "deleting"))
                // Oldest first, so organizations are removed in the order they were created.
                .orderBy(asc(organizations.createdAt), asc(organizations.id))
                .pipe(Effect.catch(unavailableOrDie));
            return yield* Effect.forEach(rows, (row) => toOrganization(row).pipe(Effect.orDie));
        }).pipe(Effect.withSpan("OrganizationDirectory.listDeleting"));
        // The release tables are named in the statement, not imported: a repository reaches only its own capability.
        // A ready organization lacks its registry, its network or its file store, or holds no disk image of any release while
        // one is recorded: giving an organization that already holds one a newer release is not done here.
        const listAwaitingRelease = Effect.gen(function* () {
            const rows = yield* db
                .select()
                .from(organizations)
                .where(
                    sql`${organizations.status} = 'ready' and (
                        not exists (
                            select 1 from ${cloudResources}
                            where ${cloudResources.organizationId} = ${organizations.id}
                                and ${cloudResources.kind} = ${organizationRegistry}
                        )
                        or not exists (
                            select 1 from ${cloudResources}
                            where ${cloudResources.organizationId} = ${organizations.id}
                                and ${cloudResources.kind} = ${organizationNetwork}
                        )
                        or not exists (
                            select 1 from ${cloudResources}
                            where ${cloudResources.organizationId} = ${organizations.id}
                                and ${cloudResources.kind} = ${fileStore}
                        )
                        or (
                            exists (select 1 from releases)
                            and not exists (
                                select 1 from disk_images
                                where disk_images.organization_id = ${organizations.id}
                            )
                        )
                    )`,
                )
                // Oldest first, so organizations are given a release in the order they were created.
                .orderBy(asc(organizations.createdAt), asc(organizations.id))
                .pipe(Effect.catch(unavailableOrDie));
            return yield* Effect.forEach(rows, (row) => toOrganization(row).pipe(Effect.orDie));
        }).pipe(Effect.withSpan("OrganizationDirectory.listAwaitingRelease"));
        // One transaction holds the move and its audit log entry, so a crash leaves neither without the other.
        const finishPreparation = Effect.fn("OrganizationDirectory.finishPreparation")(function* (
            end: PreparationEnd,
            attempt: number,
        ) {
            const scope = yield* OrganizationRepository;
            return yield* db
                .transaction(() =>
                    Effect.gen(function* () {
                        const organization = yield* move(end);
                        yield* auditLog.record(
                            end.status === "ready"
                                ? { kind: "preparation succeeded", projectId: null, attempt, reason: null }
                                : { kind: "preparation failed", projectId: null, attempt, reason: end.reason },
                        );
                        return organization;
                    }).pipe(Effect.provideService(OrganizationRepository, scope)),
                )
                .pipe(
                    Effect.catchIf(SqlError.isSqlError, unavailableOrDie),
                    // The reason is one of the eight by its type, so the store can refuse it only by a defect.
                    Effect.catchTag("OrganizationFailureReasonRefused", Effect.die),
                );
        });
        // One transaction removes the organization's saved resources, its record (its users and configuration go with the
        // row, by their foreign keys) and writes the entry that the deletion finished, so Azure's confirmation leaves all of
        // it or none. The row is locked first, so a call that started the removal again cannot move it meanwhile.
        const finishRemoval = Effect.fn("OrganizationDirectory.finishRemoval")(function* (attempt: number) {
            const scope = yield* OrganizationRepository;
            return yield* db
                .transaction((tx) =>
                    Effect.gen(function* () {
                        const [row] = yield* tx
                            .select({ id: organizations.id })
                            .from(organizations)
                            .where(and(eq(organizations.id, scope.id), eq(organizations.status, "deleting")))
                            .for("update")
                            .pipe(Effect.catch(unavailableOrDie));
                        if (row === undefined) {
                            return yield* new OrganizationStatusMoveRefused();
                        }
                        yield* tx
                            .delete(cloudResources)
                            .where(eq(cloudResources.organizationId, scope.id))
                            .pipe(Effect.catch(unavailableOrDie));
                        yield* tx
                            .delete(organizations)
                            .where(eq(organizations.id, scope.id))
                            .pipe(
                                Effect.catch(
                                    (error): Effect.Effect<never, OrganizationHasProjects | StorageUnavailable> =>
                                        // Only a project's foreign key refuses the removal: one made while the organization was deleting.
                                        isForeignKeyViolation(error)
                                            ? Effect.fail(new OrganizationHasProjects())
                                            : unavailableOrDie(error),
                                ),
                            );
                        yield* auditLog.record({
                            kind: "deletion finished",
                            projectId: null,
                            attempt,
                            reason: null,
                        });
                    }).pipe(Effect.provideService(OrganizationRepository, scope)),
                )
                .pipe(Effect.catchIf(SqlError.isSqlError, unavailableOrDie));
        });
        // One transaction holds the move to deletion failed and its audit log entry, so a crash leaves neither without the other.
        const failRemoval = Effect.fn("OrganizationDirectory.failRemoval")(function* (
            reason: typeof FailureReason.Type,
            attempt: number,
        ) {
            const scope = yield* OrganizationRepository;
            return yield* db
                .transaction(() =>
                    Effect.gen(function* () {
                        const organization = yield* move({ status: "deletion failed", reason });
                        yield* auditLog.record({ kind: "deletion failed", projectId: null, attempt, reason });
                        return organization;
                    }).pipe(Effect.provideService(OrganizationRepository, scope)),
                )
                .pipe(
                    Effect.catchIf(SqlError.isSqlError, unavailableOrDie),
                    // The reason is one of the closed set by its type, so the store can refuse it only by a defect.
                    Effect.catchTag("OrganizationFailureReasonRefused", Effect.die),
                );
        });
        return OrganizationDirectory.of({
            current,
            list,
            getBySlug,
            create,
            startRemoval,
            addressNamesFrom,
            findByAddressName,
            isNameFree,
            move,
            listPreparing,
            listDeleting,
            listAwaitingRelease,
            finishPreparation,
            finishRemoval,
            failRemoval,
        });
    }),
);

export const CloudResourceRepositoryDb = Layer.effect(
    CloudResourceRepository,
    Effect.gen(function* () {
        const db = yield* Db;
        const record = Effect.fn("CloudResourceRepository.record")(function* (resource: NewCloudResource) {
            const scope = yield* OrganizationRepository;
            const createdAt = yield* DateTime.nowAsDate;
            const [row] = yield* db
                .insert(cloudResources)
                .values({ organizationId: scope.id, kind: resource.kind, address: resource.address, createdAt })
                // A kind already kept keeps its first address: the update sets the key to itself so the row comes back.
                .onConflictDoUpdate({
                    target: [cloudResources.organizationId, cloudResources.kind],
                    set: { organizationId: scope.id },
                })
                .returning()
                .pipe(Effect.catch(unavailableOrDie));
            return yield* decodeCloudResource(row).pipe(Effect.orDie);
        });
        const list = Effect.gen(function* () {
            const scope = yield* OrganizationRepository;
            const rows = yield* db
                .select()
                .from(cloudResources)
                // The organization first and always, so a read never holds another's resource.
                .where(eq(cloudResources.organizationId, scope.id))
                .orderBy(asc(cloudResources.kind))
                .pipe(Effect.catch(unavailableOrDie));
            return yield* Effect.forEach(rows, (row) => decodeCloudResource(row).pipe(Effect.orDie));
        }).pipe(Effect.withSpan("CloudResourceRepository.list"));
        return CloudResourceRepository.of({ record, list });
    }),
);

export const OrganizationConfigurationsDb = Layer.effect(
    OrganizationConfigurations,
    Effect.gen(function* () {
        const db = yield* Db;
        const current = Effect.gen(function* () {
            const scope = yield* OrganizationRepository;
            const [row] = yield* db
                .select()
                .from(organizationConfigurations)
                .where(eq(organizationConfigurations.organizationId, scope.id))
                .pipe(Effect.catch(unavailableOrDie));
            if (row === undefined) {
                return yield* new OrganizationConfigurationMissing();
            }
            // A row the domain refuses is kept as it is and named, never repaired or read as a default.
            return yield* decodeConfiguration(row).pipe(
                Effect.mapError(() => new OrganizationConfigurationUnreadable()),
            );
        }).pipe(Effect.withSpan("OrganizationConfigurations.current"));
        return OrganizationConfigurations.of({ current });
    }),
);
