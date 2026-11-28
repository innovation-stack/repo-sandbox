import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { ProjectName } from "@repo-sandbox/domain/project/model";
import { ProjectRepository } from "@repo-sandbox/domain/project/ports";
import { Deferred, Effect, Fiber, Layer, ManagedRuntime, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLogRepositoryDb } from "../../src/audit-log/repository";
import { ProjectRepositoryDb } from "../../src/project/repository";
import { DbTest, newOrganization } from "../../src/testing";

const runtime = ManagedRuntime.make(
    ProjectRepositoryDb.pipe(Layer.provideMerge(AuditLogRepositoryDb), Layer.provideMerge(DbTest)),
);
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

const name = Schema.decodeSync(ProjectName);

describe("creating a project while the organization's removal is starting", () => {
    it("waits for the removal, then is refused as not taking projects, and leaves no project", async () => {
        const { waited, refusal, listed } = await runtime.runPromise(
            Effect.gen(function* () {
                const repository = yield* ProjectRepository;
                const sql = yield* SqlClient.SqlClient;
                const organization = yield* newOrganization;
                const inOrganization = Effect.provideService(OrganizationRepository, organization);
                const locked = yield* Deferred.make<boolean>();
                const release = yield* Deferred.make<boolean>();
                // The removal as it starts: the organization's row locked, its status changed, then committed.
                const removal = yield* Effect.forkChild(
                    sql.withTransaction(
                        Effect.gen(function* () {
                            yield* sql`select id from organizations where id = ${organization.id} for update`;
                            yield* Deferred.succeed(locked, true);
                            yield* Deferred.await(release);
                            yield* sql`update organizations set status = 'deleting' where id = ${organization.id}`;
                        }),
                    ),
                );
                yield* Deferred.await(locked);
                const creating = yield* Effect.forkChild(
                    repository.create(name("Late")).pipe(inOrganization, Effect.flip),
                );
                yield* Effect.sleep("300 millis");
                const waited = creating.pollUnsafe() === undefined;
                yield* Deferred.succeed(release, true);
                yield* Fiber.join(removal);
                const refusal = yield* Fiber.join(creating);
                const listed = yield* repository.list.pipe(inOrganization);
                return { waited, refusal, listed };
            }).pipe(Effect.orDie),
        );

        expect(waited).toBe(true);
        expect(refusal).toMatchObject({ _tag: "OrganizationNotTakingProjects", status: "deleting" });
        expect(listed).toEqual([]);
    });
});
