import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import type { Exclusion, ExclusionPath } from "@repo-sandbox/domain/code-host/model";
import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { ProjectDeleting, ProjectNotFound, RepositoryNotChosen } from "@repo-sandbox/domain/project/errors";
import type { ProjectId } from "@repo-sandbox/domain/project/model";
import { ExclusionRepository } from "@repo-sandbox/domain/project/ports";
import { and, eq, inArray, sql } from "drizzle-orm";
import { DateTime, Effect, Layer } from "effect";
import { SqlError } from "effect/sql";
import { Db } from "../client/db";
import { unavailableOrDie } from "../client/failures";
import { chosenRepositories } from "./schema/chosen-repositories";
import { exclusions } from "./schema/exclusions";
import { projects } from "./schema/projects";

/**
 * The folders above a path.
 * @param path a path from a repository's root
 * @returns `src` and `src/lib` for `src/lib/money.ts`; none for a path at the root
 */
const foldersAbove = (path: string): string[] => {
    const names = path.split("/");
    return names.slice(0, -1).map((_name, index) => names.slice(0, index + 1).join("/"));
};

export const ExclusionRepositoryDb = Layer.effect(
    ExclusionRepository,
    Effect.gen(function* () {
        const db = yield* Db;
        // Its own query joins the transaction a method here opens, because both run on the one client.
        const auditLog = yield* AuditLogRepository;
        const list = Effect.fn("ExclusionRepository.list")(function* (id: typeof ProjectId.Type, repository: string) {
            const organization = yield* OrganizationRepository;
            const rows = yield* db
                .select({ path: exclusions.path })
                .from(exclusions)
                // The organization and the project, so another organization's project has none to read.
                .where(
                    and(
                        eq(exclusions.organizationId, organization.id),
                        eq(exclusions.projectId, id),
                        eq(exclusions.repository, repository),
                    ),
                )
                .pipe(Effect.catch(unavailableOrDie));
            // The column holds only what the table's checks and the domain's rules both accept, so each is a path already.
            return rows.map((row) => row.path as typeof ExclusionPath.Type);
        });
        const change = Effect.fn("ExclusionRepository.change")(function* (
            id: typeof ProjectId.Type,
            exclusion: Exclusion,
            excluded: boolean,
        ) {
            const organization = yield* OrganizationRepository;
            const createdAt = yield* DateTime.nowAsDate;
            const { repository, path } = exclusion;
            yield* db
                .transaction((tx) =>
                    Effect.gen(function* () {
                        const [project] = yield* tx
                            .select({ id: projects.id, deletionState: projects.deletionState })
                            .from(projects)
                            // Both ids, so another organization's project is not found rather than changed.
                            .where(and(eq(projects.organizationId, organization.id), eq(projects.id, id)))
                            // The row is locked until the transaction ends, so two changes of one project's exclusions
                            // run one after the other and the later one ends the state, never a mix of both.
                            .for("update")
                            .pipe(Effect.catch(unavailableOrDie));
                        if (project === undefined) {
                            return yield* new ProjectNotFound();
                        }
                        // A project being deleted takes no change, read under the same lock the deletion's claim waits for.
                        if (project.deletionState !== null) {
                            return yield* new ProjectDeleting();
                        }
                        const ofRepository = and(eq(exclusions.projectId, id), eq(exclusions.repository, repository));
                        let changed: boolean;
                        if (excluded) {
                            // Read under the project's lock, which saving the chosen set takes too, so a repository
                            // being removed from the set never gains an exclusion that outlives it.
                            const [chosen] = yield* tx
                                .select({ repository: chosenRepositories.repository })
                                .from(chosenRepositories)
                                .where(
                                    and(
                                        eq(chosenRepositories.projectId, id),
                                        eq(chosenRepositories.repository, repository),
                                    ),
                                )
                                .pipe(Effect.catch(unavailableOrDie));
                            if (chosen === undefined) {
                                return yield* new RepositoryNotChosen();
                            }
                            const covering = foldersAbove(path);
                            const [covered] =
                                covering.length === 0
                                    ? []
                                    : yield* tx
                                          .select({ path: exclusions.path })
                                          .from(exclusions)
                                          .where(and(ofRepository, inArray(exclusions.path, covering)))
                                          .limit(1)
                                          .pipe(Effect.catch(unavailableOrDie));
                            if (covered !== undefined) {
                                return;
                            }
                            // What was excluded inside the path is dropped, since the path covers it; not remembered.
                            const dropped = yield* tx
                                .delete(exclusions)
                                .where(and(ofRepository, sql`starts_with(${exclusions.path}, ${`${path}/`})`))
                                .returning({ path: exclusions.path })
                                .pipe(Effect.catch(unavailableOrDie));
                            const added = yield* tx
                                .insert(exclusions)
                                .values({ organizationId: organization.id, projectId: id, repository, path, createdAt })
                                .onConflictDoNothing()
                                .returning({ path: exclusions.path })
                                .pipe(Effect.catch(unavailableOrDie));
                            changed = dropped.length > 0 || added.length > 0;
                        } else {
                            const removed = yield* tx
                                .delete(exclusions)
                                .where(and(ofRepository, eq(exclusions.path, path)))
                                .returning({ path: exclusions.path })
                                .pipe(Effect.catch(unavailableOrDie));
                            changed = removed.length > 0;
                        }
                        if (changed) {
                            yield* auditLog.record({
                                kind: "exclusions changed",
                                projectId: id,
                                attempt: 1,
                                reason: null,
                            });
                        }
                    }),
                )
                .pipe(Effect.catchIf(SqlError.isSqlError, unavailableOrDie));
        });
        return ExclusionRepository.of({ list, change });
    }),
);
