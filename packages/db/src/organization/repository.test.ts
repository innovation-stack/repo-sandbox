import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import { OrganizationDirectory, OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { Effect, Layer, ManagedRuntime, Option } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DbTest, newOrganization } from "../testing";
import { OrganizationDirectoryDb } from "./repository";

// Reading the organization in scope records nothing, so the audit log the directory needs is one that keeps nothing.
const NoAuditLog = Layer.succeed(
    AuditLogRepository,
    AuditLogRepository.of({
        record: () => Effect.void,
        list: () => Effect.succeed([]),
        count: () => Effect.succeed(0),
        ageOfLatest: () => Effect.succeed(Option.none()),
    }),
);

// One database for the file (see `../testing`): create and migrate it here, within its own timeout, not inside the
// first test's.
const runtime = ManagedRuntime.make(
    OrganizationDirectoryDb.pipe(Layer.provide(NoAuditLog), Layer.provideMerge(DbTest)),
);
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

describe("the organization directory", () => {
    it("reads the organization in scope, whichever it is", async () => {
        const { first, second } = await runtime.runPromise(
            Effect.gen(function* () {
                const directory = yield* OrganizationDirectory;
                const one = yield* newOrganization;
                const two = yield* newOrganization;
                const first = yield* directory.current.pipe(Effect.provideService(OrganizationRepository, one));
                const second = yield* directory.current.pipe(Effect.provideService(OrganizationRepository, two));
                return { first, second };
            }),
        );

        expect(first.name).toMatch(/^Customer /);
        expect(second.name).toMatch(/^Customer /);
        expect(second.name).not.toBe(first.name);
    });
});
