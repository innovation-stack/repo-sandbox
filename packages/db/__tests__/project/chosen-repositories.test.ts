import { CodeHostAppId, CodeHostInstallationId, Repository } from "@repo-sandbox/domain/code-host/model";
import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { ProjectName } from "@repo-sandbox/domain/project/model";
import { ChosenRepositoryRepository, ProjectRepository } from "@repo-sandbox/domain/project/ports";
import { Effect, Layer, ManagedRuntime, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLogRepositoryDb } from "../../src/audit-log/repository";
import { ChosenRepositoryRepositoryDb } from "../../src/project/chosen-repository-repository";
import { ProjectRepositoryDb } from "../../src/project/repository";
import { DbTest, newOrganization } from "../../src/testing";

const runtime = ManagedRuntime.make(
    ChosenRepositoryRepositoryDb.pipe(
        Layer.provideMerge(ProjectRepositoryDb),
        Layer.provideMerge(AuditLogRepositoryDb),
        Layer.provideMerge(DbTest),
    ),
);
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

const name = Schema.decodeSync(ProjectName);
const appId = Schema.decodeSync(CodeHostAppId)("412873");
const installationId = Schema.decodeSync(CodeHostInstallationId)("50219338");
const repository = Schema.decodeSync(Repository)({ fullName: "acme/shop" });

describe("the set of repositories a project analyses, kept in the store", () => {
    it("is gone with the project's code host connection when it is disconnected, and with the project when it is deleted", async () => {
        const result = await runtime.runPromise(
            Effect.gen(function* () {
                const projects = yield* ProjectRepository;
                const chosen = yield* ChosenRepositoryRepository;
                const sql = yield* SqlClient.SqlClient;
                const organization = yield* newOrganization;
                const inOrganization = Effect.provideService(OrganizationRepository, organization);

                /** A connected project whose set and exclusions are kept. */
                const kept = (projectName: string) =>
                    Effect.gen(function* () {
                        const project = yield* projects.create(name(projectName));
                        yield* projects.keepCodeHostIds(project.id, { appId, installationId });
                        yield* projects.connectCodeHost(project.id);
                        yield* chosen.save(project.id, [repository]);
                        yield* sql`insert into exclusions (organization_id, project_id, repository, path, created_at)
                            values (${organization.id}, ${project.id}, ${"acme/shop"}, ${"src/vendor"}, now())`;
                        return project;
                    }).pipe(inOrganization);
                const rowsOf = (id: string) =>
                    Effect.gen(function* () {
                        return {
                            chosen: (yield* sql`select 1 from chosen_repositories where project_id = ${id}`).length,
                            exclusions: (yield* sql`select 1 from exclusions where project_id = ${id}`).length,
                        };
                    });

                const disconnected = yield* kept("Disconnected");
                const before = yield* rowsOf(disconnected.id);
                yield* projects.disconnectCodeHost(disconnected.id).pipe(inOrganization);
                const afterDisconnect = yield* rowsOf(disconnected.id);

                const deleted = yield* kept("Deleted");
                yield* projects.startDeletion(deleted.id, false).pipe(inOrganization);
                yield* projects.finishDeletion(deleted.id, 1).pipe(inOrganization);
                const afterDelete = yield* rowsOf(deleted.id);
                return { before, afterDisconnect, afterDelete };
            }).pipe(Effect.orDie),
        );

        expect(result.before).toEqual({ chosen: 1, exclusions: 1 });
        expect(result.afterDisconnect).toEqual({ chosen: 0, exclusions: 0 });
        expect(result.afterDelete).toEqual({ chosen: 0, exclusions: 0 });
    });
});
