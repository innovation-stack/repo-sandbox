import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { ProjectName } from "@repo-sandbox/domain/project/model";
import { ProjectRepository } from "@repo-sandbox/domain/project/ports";
import { Effect, Layer, ManagedRuntime, Schema } from "effect";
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

describe("a project name", () => {
    it("is refused as taken when another project differs from it only by case", async () => {
        const { refusal, listed } = await runtime.runPromise(
            Effect.gen(function* () {
                const repository = yield* ProjectRepository;
                const organization = yield* newOrganization;
                const inOrganization = Effect.provideService(OrganizationRepository, organization);
                yield* repository.create(name("Billing")).pipe(inOrganization);
                const refusal = yield* repository.create(name("billing")).pipe(inOrganization, Effect.flip);
                const listed = yield* repository.list.pipe(inOrganization);
                return { refusal, listed };
            }),
        );

        expect(refusal._tag).toBe("ProjectNameAlreadyUsed");
        expect(listed.map((project) => project.name)).toEqual(["Billing"]);
    });
});
