import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import { Repository } from "@repo-sandbox/domain/code-host/model";
import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { CodeHostNotConnected, ProjectDeleting, ProjectNotFound } from "@repo-sandbox/domain/project/errors";
import type { ProjectId } from "@repo-sandbox/domain/project/model";
import { ChosenRepositoryRepository } from "@repo-sandbox/domain/project/ports";
import { and, eq, inArray } from "drizzle-orm";
import { DateTime, Effect, Layer, Schema } from "effect";
import { SqlError } from "effect/sql";
import { Db } from "../client/db";
import { unavailableOrDie } from "../client/failures";
import { chosenRepositories } from "./schema/chosen-repositories";
import { exclusions } from "./schema/exclusions";
import { projects } from "./schema/projects";

const decodeRepository = Schema.decodeUnknownEffect(Repository);

export const ChosenRepositoryRepositoryDb = Layer.effect(
    ChosenRepositoryRepository,
    Effect.gen(function* () {
        const db = yield* Db;
        // Its own query joins the transaction a method here opens, because both run on the one client.
        const auditLog = yield* AuditLogRepository;
        const list = Effect.fn("ChosenRepositoryRepository.list")(function* (id: typeof ProjectId.Type) {
            const organization = yield* OrganizationRepository;
            const rows = yield* db
                .select({ fullName: chosenRepositories.repository })
                .from(chosenRepositories)
                // The organization and the project, so another organization's project has none to read.
                .where(
                    and(eq(chosenRepositories.organizationId, organization.id), eq(chosenRepositories.projectId, id)),
                )
                .pipe(Effect.catch(unavailableOrDie));
            return yield* Effect.forEach(rows, (row) => decodeRepository(row).pipe(Effect.orDie));
        });
        const save = Effect.fn("ChosenRepositoryRepository.save")(function* (
            id: typeof ProjectId.Type,
            repositories: readonly Repository[],
        ) {
            const organization = yield* OrganizationRepository;
            const createdAt = yield* DateTime.nowAsDate;
            const wanted = new Set(repositories.map(({ fullName }) => fullName));
            yield* db
                .transaction((tx) =>
                    Effect.gen(function* () {
                        const [project] = yield* tx
                            .select({
                                deletionState: projects.deletionState,
                                connectedAt: projects.codeHostConnectedAt,
                            })
                            .from(projects)
                            // Both ids, so another organization's project is not found rather than changed.
                            .where(and(eq(projects.organizationId, organization.id), eq(projects.id, id)))
                            // The row is locked until the transaction ends, so two saves of one project's set run one
                            // after the other, a disconnection cannot slip in between the connection read here and the
                            // set kept, and the later save ends the state, never a mix of both.
                            .for("update")
                            .pipe(Effect.catch(unavailableOrDie));
                        if (project === undefined) {
                            return yield* new ProjectNotFound();
                        }
                        if (project.deletionState !== null) {
                            return yield* new ProjectDeleting();
                        }
                        if (project.connectedAt === null) {
                            return yield* new CodeHostNotConnected();
                        }
                        const ofProject = and(
                            eq(chosenRepositories.organizationId, organization.id),
                            eq(chosenRepositories.projectId, id),
                        );
                        const kept = new Set(
                            (yield* tx
                                .select({ repository: chosenRepositories.repository })
                                .from(chosenRepositories)
                                .where(ofProject)
                                .pipe(Effect.catch(unavailableOrDie))).map((row) => row.repository),
                        );
                        const removed = [...kept].filter((repository) => !wanted.has(repository));
                        const added = [...wanted].filter((repository) => !kept.has(repository));
                        if (removed.length > 0 || added.length > 0) {
                            // A repository leaves with what was excluded in it, and one that joins starts with none, also
                            // when an exclusion of it was written without a chosen set (by the server of before this
                            // change during a rollout), so choosing a repository again never brings an old one back.
                            yield* tx
                                .delete(exclusions)
                                .where(
                                    and(
                                        eq(exclusions.organizationId, organization.id),
                                        eq(exclusions.projectId, id),
                                        inArray(exclusions.repository, [...removed, ...added]),
                                    ),
                                )
                                .pipe(Effect.catch(unavailableOrDie));
                        }
                        if (removed.length > 0) {
                            yield* tx
                                .delete(chosenRepositories)
                                .where(and(ofProject, inArray(chosenRepositories.repository, removed)))
                                .pipe(Effect.catch(unavailableOrDie));
                        }
                        if (added.length > 0) {
                            yield* tx
                                .insert(chosenRepositories)
                                .values(
                                    added.map((repository) => ({
                                        organizationId: organization.id,
                                        projectId: id,
                                        repository,
                                        createdAt,
                                    })),
                                )
                                .pipe(Effect.catch(unavailableOrDie));
                        }
                        if (removed.length > 0 || added.length > 0) {
                            yield* auditLog.record({
                                kind: "repositories saved",
                                projectId: id,
                                attempt: 1,
                                reason: null,
                            });
                        }
                    }),
                )
                .pipe(Effect.catchIf(SqlError.isSqlError, unavailableOrDie));
        });
        return ChosenRepositoryRepository.of({ list, save });
    }),
);
