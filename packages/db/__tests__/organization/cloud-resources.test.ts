import { CloudResourceRepository, OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { Effect, Layer, ManagedRuntime } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CloudResourceRepositoryDb } from "../../src/organization/repository";
import { DbTest, newOrganization } from "../../src/testing";

const runtime = ManagedRuntime.make(Layer.provideMerge(CloudResourceRepositoryDb, DbTest));
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

describe("an organization's cloud resources", () => {
    it("keep the first address when the same kind is recorded twice, and another organization sees none of them", async () => {
        const { own, others } = await runtime.runPromise(
            Effect.gen(function* () {
                const resources = yield* CloudResourceRepository;
                const owner = yield* newOrganization;
                const other = yield* newOrganization;
                const asOwner = Effect.provideService(OrganizationRepository, owner);
                yield* resources.record({ kind: "secret store", address: "https://first.example/" }).pipe(asOwner);
                yield* resources.record({ kind: "secret store", address: "https://second.example/" }).pipe(asOwner);
                const own = yield* resources.list.pipe(asOwner);
                const others = yield* resources.list.pipe(Effect.provideService(OrganizationRepository, other));
                return { own, others };
            }),
        );

        expect(own.map((resource) => [resource.kind, resource.address])).toEqual([
            ["secret store", "https://first.example/"],
        ]);
        expect(others).toEqual([]);
    });
});
