import type { CodeHostAppId, CodeHostInstallationId } from "@repo-sandbox/domain/code-host/model";
import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import { OrganizationNotFound, OrganizationNotTakingProjects } from "@repo-sandbox/domain/organization/errors";
import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import {
    CodeHostAlreadyConnected,
    DeletionNotFailed,
    ProjectDeleting,
    ProjectNameAlreadyUsed,
    ProjectNameNeedsLettersOrDigits,
    ProjectNotFound,
} from "@repo-sandbox/domain/project/errors";
import {
    type FailureReason,
    nextFreeSlug,
    OrganizationId,
    OrganizationStatus,
    slugOf,
    takesProjects,
} from "@repo-sandbox/domain/organization/model";
import { Project, ProjectId, type ProjectName, type ProjectSlug } from "@repo-sandbox/domain/project/model";
import { ProjectRepository } from "@repo-sandbox/domain/project/ports";
import type { StorageUnavailable } from "@repo-sandbox/domain/storage/errors";
import { and, asc, eq, isNotNull, isNull, like, or, sql } from "drizzle-orm";
import { DateTime, Effect, Layer, Option, Schema } from "effect";
import { SqlError } from "effect/sql";
import { Db } from "../client/db";
import { isUniqueViolation, unavailableOrDie } from "../client/failures";
import { chosenRepositories } from "./schema/chosen-repositories";
import { exclusions } from "./schema/exclusions";
import { activeNameIndex, projects, slugIndex } from "./schema/projects";

const decodeProject = Schema.decodeUnknownEffect(Project);
const decodeOrganizationStatus = Schema.decodeUnknownEffect(OrganizationStatus);

/** Two projects made at once from names with the same address name: the unique index refuses the second, which tries again. */
class SlugRaced extends Schema.TaggedError<SlugRaced>()("SlugRaced", {}) {}

// `row` is undefined when an insert returns no row; decoding it then fails, as before.
const toProject = (row: typeof projects.$inferSelect | undefined) =>
    decodeProject({
        ...row,
        codeHost:
            row === undefined
                ? undefined
                : {
                      appId: row.codeHostAppId,
                      installationId: row.codeHostInstallationId,
                      connectedAt: row.codeHostConnectedAt,
                  },
        deletion:
            row === undefined || row.deletionState === null
                ? null
                : { state: row.deletionState, attempt: row.deletionAttempt },
    });

export const ProjectRepositoryDb = Layer.effect(
    ProjectRepository,
    Effect.gen(function* () {
        const db = yield* Db;
        // Its own queries join the transaction a method here opens, because both run on the one client.
        const auditLog = yield* AuditLogRepository;
        const list = Effect.gen(function* () {
            const organization = yield* OrganizationRepository;
            const rows = yield* db
                .select()
                .from(projects)
                .where(eq(projects.organizationId, organization.id))
                // The expression of the unique name index, so no two projects of an organization tie.
                .orderBy(asc(sql`lower(${projects.name})`))
                .pipe(Effect.catch(unavailableOrDie));
            return yield* Effect.forEach(rows, (row) => toProject(row).pipe(Effect.orDie));
        }).pipe(Effect.withSpan("ProjectRepository.list"));
        const get = Effect.fn("ProjectRepository.get")(function* (id: typeof ProjectId.Type) {
            const organization = yield* OrganizationRepository;
            const [row] = yield* db
                .select()
                .from(projects)
                // Both ids, so another organization's project is not found rather than refused.
                .where(and(eq(projects.organizationId, organization.id), eq(projects.id, id)))
                .pipe(Effect.catch(unavailableOrDie));
            if (row === undefined) {
                return yield* new ProjectNotFound();
            }
            return yield* toProject(row).pipe(Effect.orDie);
        });
        const getBySlug = Effect.fn("ProjectRepository.getBySlug")(function* (slug: typeof ProjectSlug.Type) {
            const organization = yield* OrganizationRepository;
            const [row] = yield* db
                .select()
                .from(projects)
                // The organization and the address name, so another organization's project is not found rather than refused.
                .where(and(eq(projects.organizationId, organization.id), eq(projects.slug, slug)))
                .pipe(Effect.catch(unavailableOrDie));
            if (row === undefined) {
                return yield* new ProjectNotFound();
            }
            return yield* toProject(row).pipe(Effect.orDie);
        });
        const create = Effect.fn("ProjectRepository.create")(function* (name: typeof ProjectName.Type) {
            const base = slugOf(name);
            if (base === undefined) {
                return yield* new ProjectNameNeedsLettersOrDigits();
            }
            const organization = yield* OrganizationRepository;
            const createdAt = yield* DateTime.nowAsDate;
            const attempt = db
                .transaction((tx) =>
                    Effect.gen(function* () {
                        // The organization's row is read under a shared lock, by name since a repository never imports
                        // another capability's table: a removal that has not started waits for this transaction, and one
                        // that has is seen here, so a project is never left in an organization being removed.
                        const [held] = yield* tx
                            .select({ status: sql<string>`status` })
                            .from(sql`organizations`)
                            .where(sql`id = ${organization.id}`)
                            .for("share")
                            .pipe(Effect.catch(unavailableOrDie));
                        if (held === undefined) {
                            return yield* new OrganizationNotFound();
                        }
                        const status = yield* decodeOrganizationStatus(held.status).pipe(Effect.orDie);
                        if (!takesProjects(status)) {
                            return yield* new OrganizationNotTakingProjects({ status });
                        }
                        // The address names that start like the new one; an address name has no `%` or `_`.
                        const used = yield* tx
                            .select({ slug: projects.slug })
                            .from(projects)
                            .where(
                                and(
                                    eq(projects.organizationId, organization.id),
                                    or(eq(projects.slug, base), like(projects.slug, `${base}-%`)),
                                ),
                            )
                            .pipe(Effect.catch(unavailableOrDie));
                        const slug = nextFreeSlug(base, new Set(used.map((row) => row.slug)));
                        const [row] = yield* tx
                            .insert(projects)
                            .values({
                                id: Bun.randomUUIDv7(),
                                organizationId: organization.id,
                                name,
                                slug,
                                createdAt,
                            })
                            .returning()
                            .pipe(
                                Effect.catch(
                                    (
                                        error,
                                    ): Effect.Effect<
                                        never,
                                        ProjectNameAlreadyUsed | SlugRaced | StorageUnavailable
                                    > => {
                                        if (isUniqueViolation(error, activeNameIndex)) {
                                            return Effect.fail(new ProjectNameAlreadyUsed());
                                        }
                                        return isUniqueViolation(error, slugIndex)
                                            ? Effect.fail(new SlugRaced())
                                            : unavailableOrDie(error);
                                    },
                                ),
                            );
                        const project = yield* toProject(row).pipe(Effect.orDie);
                        yield* auditLog.record({
                            kind: "project created",
                            projectId: project.id,
                            attempt: 1,
                            reason: null,
                        });
                        return project;
                    }),
                )
                // What the transaction itself failed with (opening or committing it), not what its body failed with.
                .pipe(Effect.catchIf(SqlError.isSqlError, unavailableOrDie));
            // The loser of a race reads the winner's address name and takes the next one; three losses in a row is a defect.
            return yield* attempt.pipe(
                Effect.retry({ while: (error) => error._tag === "SlugRaced", times: 3 }),
                Effect.catchTag("SlugRaced", Effect.die),
            );
        });
        const startDeletion = Effect.fn("ProjectRepository.startDeletion")(function* (
            id: typeof ProjectId.Type,
            onlyFailed: boolean,
        ) {
            const organization = yield* OrganizationRepository;
            return yield* db
                .transaction((tx) =>
                    Effect.gen(function* () {
                        const claimed = yield* tx
                            .update(projects)
                            .set({
                                deletionState: "deleting",
                                deletionAttempt: sql`coalesce(${projects.deletionAttempt}, 0) + 1`,
                            })
                            // Both ids, so another organization's project is not found rather than deleted; and only
                            // while not deleting, so of two calls at once one claims it and the other finds it claimed.
                            .where(
                                and(
                                    eq(projects.organizationId, organization.id),
                                    eq(projects.id, id),
                                    onlyFailed
                                        ? eq(projects.deletionState, "deletion failed")
                                        : or(
                                              isNull(projects.deletionState),
                                              eq(projects.deletionState, "deletion failed"),
                                          ),
                                ),
                            )
                            .returning({ attempt: projects.deletionAttempt })
                            .pipe(Effect.catch(unavailableOrDie));
                        const [claim] = claimed;
                        if (claim !== undefined) {
                            const attempt = claim.attempt ?? 1;
                            yield* auditLog.record({ kind: "deletion started", projectId: id, attempt, reason: null });
                            return Option.some(attempt);
                        }
                        const [existing] = yield* tx
                            .select({ state: projects.deletionState })
                            .from(projects)
                            .where(and(eq(projects.organizationId, organization.id), eq(projects.id, id)))
                            .pipe(Effect.catch(unavailableOrDie));
                        if (existing === undefined) {
                            return yield* new ProjectNotFound();
                        }
                        // Deleting already: another call has the removal. Otherwise a retry found nothing failed.
                        return existing.state === "deleting" ? Option.none<number>() : yield* new DeletionNotFailed();
                    }),
                )
                .pipe(Effect.catchIf(SqlError.isSqlError, unavailableOrDie));
        });
        // The unique name index is on the row, so removing the row frees the name; the connection, the chosen repositories and the exclusions go with it.
        const finishDeletion = Effect.fn("ProjectRepository.finishDeletion")(function* (
            id: typeof ProjectId.Type,
            attempt: number,
        ) {
            const organization = yield* OrganizationRepository;
            yield* db
                .transaction((tx) =>
                    Effect.gen(function* () {
                        const removed = yield* tx
                            .delete(projects)
                            // Both ids, and only the attempt that is deleting, so a removal made twice finds nothing the
                            // second time and saves one entry.
                            .where(
                                and(
                                    eq(projects.organizationId, organization.id),
                                    eq(projects.id, id),
                                    eq(projects.deletionState, "deleting"),
                                    eq(projects.deletionAttempt, attempt),
                                ),
                            )
                            .returning({ id: projects.id })
                            .pipe(Effect.catch(unavailableOrDie));
                        if (removed.length === 0) {
                            return yield* new ProjectNotFound();
                        }
                        yield* auditLog.record({ kind: "deletion finished", projectId: id, attempt, reason: null });
                    }),
                )
                .pipe(Effect.catchIf(SqlError.isSqlError, unavailableOrDie));
        });
        const failDeletion = Effect.fn("ProjectRepository.failDeletion")(function* (
            id: typeof ProjectId.Type,
            attempt: number,
            reason: typeof FailureReason.Type,
        ) {
            const organization = yield* OrganizationRepository;
            yield* db
                .transaction((tx) =>
                    Effect.gen(function* () {
                        const failed = yield* tx
                            .update(projects)
                            .set({ deletionState: "deletion failed" })
                            .where(
                                and(
                                    eq(projects.organizationId, organization.id),
                                    eq(projects.id, id),
                                    eq(projects.deletionState, "deleting"),
                                    eq(projects.deletionAttempt, attempt),
                                ),
                            )
                            .returning({ id: projects.id })
                            .pipe(Effect.catch(unavailableOrDie));
                        if (failed.length === 0) {
                            return yield* new ProjectNotFound();
                        }
                        yield* auditLog.record({ kind: "deletion failed", projectId: id, attempt, reason });
                    }),
                )
                .pipe(Effect.catchIf(SqlError.isSqlError, unavailableOrDie));
        });
        // Across organizations, as the directory lists what is preparing: it is how a restart finds its scopes.
        const listDeleting = db
            .select({ organizationId: projects.organizationId, id: projects.id, attempt: projects.deletionAttempt })
            .from(projects)
            .where(eq(projects.deletionState, "deleting"))
            .pipe(
                Effect.catch(unavailableOrDie),
                Effect.map((rows) => rows.map((row) => ({ ...row, attempt: row.attempt ?? 1 }))),
                Effect.flatMap((rows) =>
                    Effect.forEach(rows, (row) =>
                        Schema.decodeUnknownEffect(
                            Schema.Struct({ organizationId: OrganizationId, id: ProjectId, attempt: Schema.Int }),
                        )(row).pipe(Effect.orDie),
                    ),
                ),
                Effect.withSpan("ProjectRepository.listDeleting"),
            );
        const keepCodeHostIds = Effect.fn("ProjectRepository.keepCodeHostIds")(function* (
            id: typeof ProjectId.Type,
            ids: {
                readonly appId?: typeof CodeHostAppId.Type;
                readonly installationId?: typeof CodeHostInstallationId.Type;
            },
        ) {
            const organization = yield* OrganizationRepository;
            yield* db
                .transaction((tx) =>
                    Effect.gen(function* () {
                        const [row] = yield* tx
                            .select()
                            .from(projects)
                            // Both ids, so another organization's project is not found rather than changed.
                            .where(and(eq(projects.organizationId, organization.id), eq(projects.id, id)))
                            // The row is locked until the transaction ends, so a second call sees the ids the first kept.
                            .for("update")
                            .pipe(Effect.catch(unavailableOrDie));
                        if (row === undefined) {
                            return yield* new ProjectNotFound();
                        }
                        // A project being deleted takes no change, so no key is saved for it.
                        if (row.deletionState !== null) {
                            return yield* new ProjectDeleting();
                        }
                        if (row.codeHostConnectedAt !== null) {
                            return yield* new CodeHostAlreadyConnected();
                        }
                        const values = {
                            ...(ids.appId === undefined ? {} : { codeHostAppId: ids.appId }),
                            ...(ids.installationId === undefined ? {} : { codeHostInstallationId: ids.installationId }),
                        };
                        if (Object.keys(values).length === 0) {
                            return;
                        }
                        yield* tx
                            .update(projects)
                            .set(values)
                            .where(and(eq(projects.organizationId, organization.id), eq(projects.id, id)))
                            .pipe(Effect.catch(unavailableOrDie));
                        // The connection starts with the first id kept, and is told once.
                        if (row.codeHostAppId === null && row.codeHostInstallationId === null) {
                            yield* auditLog.record({
                                kind: "code host connection started",
                                projectId: id,
                                attempt: 1,
                                reason: null,
                            });
                        }
                    }),
                )
                .pipe(Effect.catchIf(SqlError.isSqlError, unavailableOrDie));
        });
        const connectCodeHost = Effect.fn("ProjectRepository.connectCodeHost")(function* (id: typeof ProjectId.Type) {
            const organization = yield* OrganizationRepository;
            const connectedAt = yield* DateTime.nowAsDate;
            yield* db
                .transaction((tx) =>
                    Effect.gen(function* () {
                        const connected = yield* tx
                            .update(projects)
                            .set({ codeHostConnectedAt: connectedAt })
                            // Both ids, so another organization's project is not found rather than connected; and only
                            // while not connected, so of two calls at once one connects it and the other is refused.
                            .where(
                                and(
                                    eq(projects.organizationId, organization.id),
                                    eq(projects.id, id),
                                    isNull(projects.codeHostConnectedAt),
                                    // Nor while a deletion has started, so a connection never outlives the key's removal.
                                    isNull(projects.deletionState),
                                ),
                            )
                            .returning({ id: projects.id })
                            .pipe(Effect.catch(unavailableOrDie));
                        if (connected.length === 0) {
                            const [existing] = yield* tx
                                .select({ id: projects.id, deletionState: projects.deletionState })
                                .from(projects)
                                .where(and(eq(projects.organizationId, organization.id), eq(projects.id, id)))
                                .pipe(Effect.catch(unavailableOrDie));
                            if (existing === undefined) {
                                return yield* new ProjectNotFound();
                            }
                            return yield* existing.deletionState !== null
                                ? new ProjectDeleting()
                                : new CodeHostAlreadyConnected();
                        }
                        yield* auditLog.record({
                            kind: "code host connected",
                            projectId: id,
                            attempt: 1,
                            reason: null,
                        });
                    }),
                )
                .pipe(Effect.catchIf(SqlError.isSqlError, unavailableOrDie));
        });
        const disconnectCodeHost = Effect.fn("ProjectRepository.disconnectCodeHost")(function* (
            id: typeof ProjectId.Type,
        ) {
            const organization = yield* OrganizationRepository;
            yield* db
                .transaction((tx) =>
                    Effect.gen(function* () {
                        const disconnected = yield* tx
                            .update(projects)
                            // Only the connection's end is written here: the ids and every other column stay as they were.
                            .set({ codeHostConnectedAt: null })
                            // Both ids, so another organization's project is not found rather than disconnected; and only
                            // while connected, so of two calls at once one ends it and records it, and the other finds it
                            // ended.
                            .where(
                                and(
                                    eq(projects.organizationId, organization.id),
                                    eq(projects.id, id),
                                    isNotNull(projects.codeHostConnectedAt),
                                    // Nor while a deletion has started, which ends the connection itself.
                                    isNull(projects.deletionState),
                                ),
                            )
                            .returning({ id: projects.id })
                            .pipe(Effect.catch(unavailableOrDie));
                        if (disconnected.length > 0) {
                            // The chosen set belongs to the connection, and an exclusion to a chosen repository, so both
                            // go with it in the same change; a reconnected project chooses again.
                            yield* tx
                                .delete(chosenRepositories)
                                .where(
                                    and(
                                        eq(chosenRepositories.organizationId, organization.id),
                                        eq(chosenRepositories.projectId, id),
                                    ),
                                )
                                .pipe(Effect.catch(unavailableOrDie));
                            yield* tx
                                .delete(exclusions)
                                .where(
                                    and(eq(exclusions.organizationId, organization.id), eq(exclusions.projectId, id)),
                                )
                                .pipe(Effect.catch(unavailableOrDie));
                            yield* auditLog.record({
                                kind: "code host disconnected",
                                projectId: id,
                                attempt: 1,
                                reason: null,
                            });
                            return;
                        }
                        const [existing] = yield* tx
                            .select({ id: projects.id, deletionState: projects.deletionState })
                            .from(projects)
                            .where(and(eq(projects.organizationId, organization.id), eq(projects.id, id)))
                            .pipe(Effect.catch(unavailableOrDie));
                        if (existing === undefined) {
                            return yield* new ProjectNotFound();
                        }
                        if (existing.deletionState !== null) {
                            return yield* new ProjectDeleting();
                        }
                    }),
                )
                .pipe(Effect.catchIf(SqlError.isSqlError, unavailableOrDie));
        });
        return ProjectRepository.of({
            list,
            get,
            getBySlug,
            create,
            startDeletion,
            finishDeletion,
            failDeletion,
            listDeleting,
            keepCodeHostIds,
            connectCodeHost,
            disconnectCodeHost,
        });
    }),
);
