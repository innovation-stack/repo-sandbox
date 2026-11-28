import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { ProjectId, ProjectName } from "@repo-sandbox/domain/project/model";
import { ProjectRepository } from "@repo-sandbox/domain/project/ports";
import { Effect, Layer, ManagedRuntime, Schema } from "effect";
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
const projectId = Schema.decodeSync(ProjectId);

describe("a project's address name", () => {
    it("is billing-team-2 for Billing Team when the organization already has a project addressed billing-team", async () => {
        const slug = await runtime.runPromise(
            Effect.gen(function* () {
                const repository = yield* ProjectRepository;
                const organization = yield* newOrganization;
                const inOrganization = Effect.provideService(OrganizationRepository, organization);
                const sql = yield* SqlClient.SqlClient;
                yield* sql`insert into projects (id, organization_id, name, slug, created_at) values (${Bun.randomUUIDv7()}, ${organization.id}, ${"Billing"}, ${"billing-team"}, now())`;
                const created = yield* repository.create(name("Billing Team")).pipe(inOrganization);
                return created.slug;
            }).pipe(Effect.orDie),
        );

        expect(slug).toBe("billing-team-2");
    });

    it("is unchanged when the project is read though its name would now make another", async () => {
        const { got, listed } = await runtime.runPromise(
            Effect.gen(function* () {
                const repository = yield* ProjectRepository;
                const organization = yield* newOrganization;
                const inOrganization = Effect.provideService(OrganizationRepository, organization);
                const sql = yield* SqlClient.SqlClient;
                const id = projectId(Bun.randomUUIDv7());
                yield* sql`insert into projects (id, organization_id, name, slug, created_at) values (${id}, ${organization.id}, ${"Billing Team"}, ${"old-billing"}, now())`;
                // Saving another project of the organization leaves this one as it was.
                yield* repository.create(name("Other")).pipe(inOrganization);
                const got = yield* repository.get(id).pipe(inOrganization);
                const listed = yield* repository.list.pipe(inOrganization);
                return { got, listed };
            }).pipe(Effect.orDie),
        );

        expect(got.slug).toBe("old-billing");
        expect(listed.find((project) => project.name === "Billing Team")?.slug).toBe("old-billing");
    });

    it("is the same as before for a new project that takes the name of a deleted one", async () => {
        const slugs = await runtime.runPromise(
            Effect.gen(function* () {
                const repository = yield* ProjectRepository;
                const organization = yield* newOrganization;
                const inOrganization = Effect.provideService(OrganizationRepository, organization);
                const first = yield* repository.create(name("Billing Team")).pipe(inOrganization);
                yield* repository.startDeletion(first.id, false).pipe(inOrganization);
                yield* repository.finishDeletion(first.id, 1).pipe(inOrganization);
                const second = yield* repository.create(name("Billing Team")).pipe(inOrganization);
                return [first.slug, second.slug];
            }).pipe(Effect.orDie),
        );

        expect(slugs).toEqual(["billing-team", "billing-team"]);
    });
});
