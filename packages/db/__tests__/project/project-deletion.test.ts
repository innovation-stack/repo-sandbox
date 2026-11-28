import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import { CodeHostAppId, CodeHostInstallationId } from "@repo-sandbox/domain/code-host/model";
import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { ProjectName } from "@repo-sandbox/domain/project/model";
import { ProjectRepository } from "@repo-sandbox/domain/project/ports";
import { Effect, Layer, ManagedRuntime, Option, Schema } from "effect";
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
const appId = Schema.decodeSync(CodeHostAppId)("412873");
const installationId = Schema.decodeSync(CodeHostInstallationId)("50219338");

/** A project in an organization of its own, with the stores acting for that organization. */
const inNewProject = <A, E>(use: (project: Effect.Success<ReturnType<typeof createdProject>>) => Effect.Effect<A, E>) =>
    runtime.runPromise(createdProject().pipe(Effect.flatMap(use), Effect.orDie));

const createdProject = () =>
    Effect.gen(function* () {
        const projects = yield* ProjectRepository;
        const log = yield* AuditLogRepository;
        const sql = yield* SqlClient.SqlClient;
        const organization = yield* newOrganization;
        const inOrganization = Effect.provideService(OrganizationRepository, organization);
        const project = yield* projects.create(name("Shop")).pipe(inOrganization);
        return {
            project,
            organization,
            sql,
            start: (onlyFailed: boolean) => projects.startDeletion(project.id, onlyFailed).pipe(inOrganization),
            finish: (attempt: number) => projects.finishDeletion(project.id, attempt).pipe(inOrganization),
            fail: (attempt: number) => projects.failDeletion(project.id, attempt, "unreachable").pipe(inOrganization),
            keepIds: projects.keepCodeHostIds(project.id, { appId, installationId }).pipe(inOrganization),
            list: projects.list.pipe(inOrganization),
            entries: log.list({ project: project.id, before: undefined, limit: 50 }).pipe(
                inOrganization,
                Effect.map((all) => all.filter((entry) => entry.kind.startsWith("deletion"))),
            ),
        };
    });

describe("deleting a project in the store", () => {
    it("removes the project with its code host connection and its exclusions, and leaves it out of the list", async () => {
        const { listed, exclusions, rows } = await inNewProject((made) =>
            Effect.gen(function* () {
                yield* made.keepIds;
                yield* made.sql`insert into exclusions (organization_id, project_id, repository, path, created_at)
                    values (${made.organization.id}, ${made.project.id}, ${"acme/shop"}, ${"src/vendor"}, now())`;
                yield* made.start(false);
                yield* made.finish(1);
                return {
                    listed: (yield* made.list).map((project) => project.name),
                    exclusions: yield* made.sql`select 1 from exclusions where project_id = ${made.project.id}`,
                    rows: yield* made.sql`select 1 from projects where id = ${made.project.id}`,
                };
            }),
        );

        expect(listed).toEqual([]);
        expect(exclusions).toHaveLength(0);
        expect(rows).toHaveLength(0);
    });

    it("starts one removal and records one entry when two presses of Delete come at once", async () => {
        const { answers, kinds } = await inNewProject((made) =>
            Effect.gen(function* () {
                const answers = yield* Effect.all([made.start(false), made.start(false)], { concurrency: 2 });
                return { answers, kinds: (yield* made.entries).map((entry) => entry.kind) };
            }),
        );

        expect(answers.filter(Option.isSome)).toHaveLength(1);
        expect(kinds).toEqual(["deletion started"]);
    });

    it("records each attempt that starts, fails or finishes, with its number and, for a failure, its reason", async () => {
        const entries = await inNewProject((made) =>
            Effect.gen(function* () {
                yield* made.start(false);
                yield* made.fail(1);
                yield* made.start(true);
                yield* made.finish(2);
                return yield* made.entries;
            }),
        );

        expect([...entries].reverse().map(({ kind, attempt, reason }) => ({ kind, attempt, reason }))).toEqual([
            { kind: "deletion started", attempt: 1, reason: null },
            { kind: "deletion failed", attempt: 1, reason: "unreachable" },
            { kind: "deletion started", attempt: 2, reason: null },
            { kind: "deletion finished", attempt: 2, reason: null },
        ]);
    });
});
