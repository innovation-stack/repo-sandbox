import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import { OrganizationStatusMoveRefused } from "@repo-sandbox/domain/organization/errors";
import { OrganizationName, OrganizationSlug, Placement } from "@repo-sandbox/domain/organization/model";
import { OrganizationDirectory, OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { Effect, Layer, ManagedRuntime, Schema } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLogRepositoryDb } from "../../src/audit-log/repository";
import { OrganizationDirectoryDb } from "../../src/organization/repository";
import { DbTest } from "../../src/testing";

const runtime = ManagedRuntime.make(
    OrganizationDirectoryDb.pipe(Layer.provideMerge(AuditLogRepositoryDb), Layer.provideMerge(DbTest)),
);
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

const placement = new Placement({ cloud: "azure", region: "swedencentral" });

// Created preparing, as every new organization is.
const createPreparing = (word: string) =>
    OrganizationDirectory.use((directory) =>
        directory.create({
            name: Schema.decodeSync(OrganizationName)(word),
            slug: Schema.decodeSync(OrganizationSlug)(word),
            placement,
        }),
    );

const started = (attempt: number) =>
    AuditLogRepository.use((log) =>
        log.record({ kind: "preparation started", projectId: null, attempt, reason: null }),
    );

describe("preparing an organization in the store", () => {
    it("lists the organizations that are preparing, and one that finished no more", async () => {
        const { before, after, id } = await runtime.runPromise(
            Effect.gen(function* () {
                const directory = yield* OrganizationDirectory;
                const created = yield* createPreparing("listed");
                const asCreated = Effect.provideService(OrganizationRepository, { id: created.id });
                const before = (yield* directory.listPreparing).map((organization) => organization.id);
                yield* started(1).pipe(asCreated);
                yield* directory.finishPreparation({ status: "ready" }, 1).pipe(asCreated);
                const after = (yield* directory.listPreparing).map((organization) => organization.id);
                return { before, after, id: created.id };
            }),
        );

        expect(before).toContain(id);
        expect(after).not.toContain(id);
    });

    it("saves the end with the same attempt and the reason of a failure, or leaves nothing when the organization is no longer preparing", async () => {
        const { starts, entries, refused } = await runtime.runPromise(
            Effect.gen(function* () {
                const directory = yield* OrganizationDirectory;
                const log = yield* AuditLogRepository;
                const created = yield* createPreparing("attempted");
                const asCreated = Effect.provideService(OrganizationRepository, { id: created.id });
                yield* started(1).pipe(asCreated);
                // A restart after a crash: the organization is still preparing, so it starts again.
                yield* started(2).pipe(asCreated);
                const starts = yield* log.count("preparation started").pipe(asCreated);
                yield* directory.finishPreparation({ status: "failed", reason: "quota exceeded" }, 2).pipe(asCreated);
                const refused = yield* directory.finishPreparation({ status: "ready" }, 2).pipe(asCreated, Effect.flip);
                const entries = yield* log.list({ project: undefined, before: undefined, limit: 50 }).pipe(asCreated);
                return { starts, entries, refused };
            }),
        );

        expect(starts).toBe(2);
        expect(entries.map((entry) => [entry.kind, entry.attempt, entry.reason]).reverse()).toEqual([
            ["organization created", 1, null],
            ["preparation started", 1, null],
            ["preparation started", 2, null],
            ["preparation failed", 2, "quota exceeded"],
        ]);
        // The refused end left no entry behind: the list above holds only the failure.
        expect(refused).toBeInstanceOf(OrganizationStatusMoveRefused);
    });
});
