import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { Email, UserDisplayName } from "@repo-sandbox/domain/user/model";
import { UserRepository } from "@repo-sandbox/domain/user/ports";
import { Effect, Layer, ManagedRuntime, Schema } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DbTest, newOrganization } from "../testing";
import { UserRepositoryDb } from "./repository";

const displayName = Schema.decodeSync(UserDisplayName);
const email = Schema.decodeSync(Email);

// One database for the file (see `../testing`): create and migrate it here, within its own timeout, not inside the
// first test's.
const runtime = ManagedRuntime.make(Layer.provideMerge(UserRepositoryDb, DbTest));
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

describe("the user repository", () => {
    it("refuses an email another user of the organization has, whatever its case, and stores nothing", async () => {
        const { refusal, added } = await runtime.runPromise(
            Effect.gen(function* () {
                const repository = yield* UserRepository;
                const organization = yield* newOrganization;
                const inOrganization = Effect.provideService(OrganizationRepository, organization);
                yield* repository
                    .add({ displayName: displayName("Ada"), email: email("ada@example.com") })
                    .pipe(inOrganization);
                const refusal = yield* repository
                    .add({ displayName: displayName("Ada again"), email: email("ADA@Example.com") })
                    .pipe(inOrganization, Effect.flip);
                const added = yield* repository
                    .add({ displayName: displayName("Grace"), email: null })
                    .pipe(inOrganization);
                return { refusal, added };
            }),
        );

        expect(refusal._tag).toBe("UserEmailAlreadyUsed");
        expect(Object.keys(refusal)).not.toContain("email");
        expect(added.email).toBeNull();
    });

    it("accepts the same email in another organization, and any number of users without one", async () => {
        const users = await runtime.runPromise(
            Effect.gen(function* () {
                const repository = yield* UserRepository;
                const first = yield* newOrganization;
                const second = yield* newOrganization;
                const add = (organization: typeof first, address: string | null) =>
                    repository
                        .add({ displayName: displayName("Ada"), email: address === null ? null : email(address) })
                        .pipe(Effect.provideService(OrganizationRepository, organization));
                return [
                    yield* add(first, "ada@example.com"),
                    yield* add(second, "ada@example.com"),
                    yield* add(first, null),
                    yield* add(first, null),
                ];
            }),
        );

        expect(users.map((user) => user.email)).toEqual(["ada@example.com", "ada@example.com", null, null]);
    });
});
