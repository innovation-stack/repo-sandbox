import type { OrganizationId } from "@repo-sandbox/domain/organization/model";
import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import { ProjectId, ProjectName, ProjectSlug } from "@repo-sandbox/domain/project/model";
import { ProjectRepository } from "@repo-sandbox/domain/project/ports";
import { StorageUnavailable } from "@repo-sandbox/domain/storage/errors";
import { Effect, Layer, ManagedRuntime, Option, Schema } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Db } from "../client/db";
import { DbTest, newOrganization } from "../testing";
import { ProjectRepositoryDb } from "./repository";
import { projects } from "./schema/projects";

const name = Schema.decodeSync(ProjectName);
const projectId = Schema.decodeSync(ProjectId);
const slug = Schema.decodeSync(ProjectSlug);

/** Deletes a project as a deletion does: it starts, then its removal finishes. */
const deleted = Effect.fnUntraced(function* (id: typeof ProjectId.Type) {
    const repository = yield* ProjectRepository;
    yield* repository.startDeletion(id, false);
    yield* repository.finishDeletion(id, 1);
});

// The project store records through the audit log's port; the audit log's own table is tested in its capability.
const recorded: unknown[] = [];
const AuditLogRecording = Layer.succeed(AuditLogRepository, {
    record: (entry) =>
        Effect.sync(() => {
            recorded.push(entry);
        }),
    list: () => Effect.succeed([]),
    count: () => Effect.succeed(0),
    ageOfLatest: () => Effect.succeed(Option.none()),
});
const AuditLogRefusing = Layer.succeed(AuditLogRepository, {
    record: () => Effect.fail(new StorageUnavailable({ reason: "unreachable", fix: "Retry." })),
    list: () => Effect.succeed([]),
    count: () => Effect.succeed(0),
    ageOfLatest: () => Effect.succeed(Option.none()),
});

// One database for the file (see `../testing`): create and migrate it here, within its own timeout, not inside the
// first test's.
const runtime = ManagedRuntime.make(
    ProjectRepositoryDb.pipe(Layer.provide(AuditLogRecording), Layer.provideMerge(DbTest)),
);
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());
const refusing = ManagedRuntime.make(
    ProjectRepositoryDb.pipe(Layer.provide(AuditLogRefusing), Layer.provideMerge(DbTest)),
);
beforeAll(() => refusing.runPromise(Effect.void), 30_000);
afterAll(() => refusing.dispose());

const inOrganization = (organization: { readonly id: typeof OrganizationId.Type }) =>
    Effect.provideService(OrganizationRepository, organization);

describe("the project repository", () => {
    it("lists only the projects of the organization in scope", async () => {
        const { first, listed } = await runtime.runPromise(
            Effect.gen(function* () {
                const repository = yield* ProjectRepository;
                const first = yield* newOrganization;
                const second = yield* newOrganization;
                yield* repository.create(name("Alpha")).pipe(inOrganization(first));
                yield* repository.create(name("Beta")).pipe(inOrganization(second));
                const listed = yield* repository.list.pipe(inOrganization(first));
                return { first, listed };
            }),
        );

        expect(listed.map((project) => project.name)).toEqual(["Alpha"]);
        expect(listed.map((project) => project.organizationId)).toEqual([first.id]);
    });

    it("gets a project of the organization in scope by its id, and finds none of another organization", async () => {
        const { found, ofAnother, unknown } = await runtime.runPromise(
            Effect.gen(function* () {
                const repository = yield* ProjectRepository;
                const first = yield* newOrganization;
                const second = yield* newOrganization;
                const created = yield* repository.create(name("Alpha")).pipe(inOrganization(first));
                const found = yield* repository.get(created.id).pipe(inOrganization(first));
                const ofAnother = yield* repository.get(created.id).pipe(inOrganization(second), Effect.flip);
                const unknown = yield* repository
                    .get(projectId(Bun.randomUUIDv7()))
                    .pipe(inOrganization(first), Effect.flip);
                return { found, ofAnother, unknown };
            }),
        );

        expect(found.name).toBe("Alpha");
        expect(ofAnother._tag).toBe("ProjectNotFound");
        expect(unknown._tag).toBe("ProjectNotFound");
    });

    it("gets a project of the organization in scope by its address name, and finds none that only another organization has", async () => {
        const { found, ofAnother, unknown } = await runtime.runPromise(
            Effect.gen(function* () {
                const repository = yield* ProjectRepository;
                const first = yield* newOrganization;
                const second = yield* newOrganization;
                yield* repository.create(name("Billing Team")).pipe(inOrganization(first));
                const found = yield* repository.getBySlug(slug("billing-team")).pipe(inOrganization(first));
                const ofAnother = yield* repository
                    .getBySlug(slug("billing-team"))
                    .pipe(inOrganization(second), Effect.flip);
                const unknown = yield* repository.getBySlug(slug("nothing")).pipe(inOrganization(first), Effect.flip);
                return { found, ofAnother, unknown };
            }),
        );

        expect([found.name, found.slug]).toEqual(["Billing Team", "billing-team"]);
        expect(ofAnother._tag).toBe("ProjectNotFound");
        expect(unknown._tag).toBe("ProjectNotFound");
    });

    it("lists projects alphabetically by name ignoring case", async () => {
        const listed = await runtime.runPromise(
            Effect.gen(function* () {
                const repository = yield* ProjectRepository;
                const organization = yield* newOrganization;
                for (const project of ["beta", "Alpha", "Delta", "charlie"]) {
                    yield* repository.create(name(project)).pipe(inOrganization(organization));
                }
                return yield* repository.list.pipe(inOrganization(organization));
            }),
        );

        expect(listed.map((project) => project.name)).toEqual(["Alpha", "beta", "charlie", "Delta"]);
    });

    it("refuses a name that differs only by case in the same organization", async () => {
        const { refusal, listed } = await runtime.runPromise(
            Effect.gen(function* () {
                const repository = yield* ProjectRepository;
                const organization = yield* newOrganization;
                yield* repository.create(name("Alpha")).pipe(inOrganization(organization));
                const refusal = yield* repository.create(name("alpha")).pipe(inOrganization(organization), Effect.flip);
                const listed = yield* repository.list.pipe(inOrganization(organization));
                return { refusal, listed };
            }),
        );

        expect(refusal._tag).toBe("ProjectNameAlreadyUsed");
        expect(listed.map((project) => project.name)).toEqual(["Alpha"]);
    });

    it("accepts the same name in another organization", async () => {
        const { second, created } = await runtime.runPromise(
            Effect.gen(function* () {
                const repository = yield* ProjectRepository;
                const first = yield* newOrganization;
                const second = yield* newOrganization;
                yield* repository.create(name("Alpha")).pipe(inOrganization(first));
                const created = yield* repository.create(name("alpha")).pipe(inOrganization(second));
                return { second, created };
            }),
        );

        expect(created.name).toBe("alpha");
        expect(created.organizationId).toBe(second.id);
    });

    it("creates a project needing setup, and refuses its name to any other project", async () => {
        const { created, refusal } = await runtime.runPromise(
            Effect.gen(function* () {
                const repository = yield* ProjectRepository;
                const organization = yield* newOrganization;
                const created = yield* repository.create(name("Billing")).pipe(inOrganization(organization));
                const refusal = yield* repository
                    .create(name("billing"))
                    .pipe(inOrganization(organization), Effect.flip);
                return { created, refusal };
            }),
        );

        expect(created.name).toBe("Billing");
        expect(refusal._tag).toBe("ProjectNameAlreadyUsed");
    });

    it("gives two projects made at once from names with one address name the address name and its -2", async () => {
        const slugs = await runtime.runPromise(
            Effect.gen(function* () {
                const repository = yield* ProjectRepository;
                const organization = yield* newOrganization;
                const made = yield* Effect.forEach(
                    ["Billing Team", "Billing  Team"],
                    (typed) => repository.create(name(typed)).pipe(inOrganization(organization)),
                    { concurrency: "unbounded" },
                );
                return made.map((project) => project.slug).sort();
            }),
        );

        expect(slugs).toEqual(["billing-team", "billing-team-2"]);
    });

    it("deletes a project of the organization in scope, which frees its name and leaves the others", async () => {
        const { listed, recreated, found } = await runtime.runPromise(
            Effect.gen(function* () {
                const repository = yield* ProjectRepository;
                const organization = yield* newOrganization;
                const doomed = yield* repository.create(name("Alpha")).pipe(inOrganization(organization));
                yield* repository.create(name("Beta")).pipe(inOrganization(organization));
                yield* deleted(doomed.id).pipe(inOrganization(organization));
                const found = yield* repository.get(doomed.id).pipe(inOrganization(organization), Effect.flip);
                const recreated = yield* repository.create(name("alpha")).pipe(inOrganization(organization));
                const listed = yield* repository.list.pipe(inOrganization(organization));
                return { listed, recreated, found };
            }),
        );

        expect(found._tag).toBe("ProjectNotFound");
        expect(recreated.name).toBe("alpha");
        expect(listed.map((project) => project.name)).toEqual(["alpha", "Beta"]);
    });

    it("finds no project of another organization to delete, and one that is gone is not found again", async () => {
        const { ofAnother, stillThere, twice } = await runtime.runPromise(
            Effect.gen(function* () {
                const repository = yield* ProjectRepository;
                const first = yield* newOrganization;
                const second = yield* newOrganization;
                const created = yield* repository.create(name("Alpha")).pipe(inOrganization(first));
                const ofAnother = yield* repository
                    .startDeletion(created.id, false)
                    .pipe(inOrganization(second), Effect.flip);
                const stillThere = yield* repository.get(created.id).pipe(inOrganization(first));
                yield* deleted(created.id).pipe(inOrganization(first));
                const twice = yield* repository.finishDeletion(created.id, 1).pipe(inOrganization(first), Effect.flip);
                return { ofAnother, stillThere, twice };
            }),
        );

        expect(ofAnother._tag).toBe("ProjectNotFound");
        expect(stillThere.name).toBe("Alpha");
        expect(twice._tag).toBe("ProjectNotFound");
    });

    it("records one entry with the project it created and one with the project it deleted", async () => {
        const before = recorded.length;
        const created = await runtime.runPromise(
            Effect.gen(function* () {
                const repository = yield* ProjectRepository;
                const organization = yield* newOrganization;
                const created = yield* repository.create(name("Alpha")).pipe(inOrganization(organization));
                yield* deleted(created.id).pipe(inOrganization(organization));
                return created;
            }),
        );

        expect(recorded.slice(before)).toEqual([
            { kind: "project created", projectId: created.id, attempt: 1, reason: null },
            { kind: "deletion started", projectId: created.id, attempt: 1, reason: null },
            { kind: "deletion finished", projectId: created.id, attempt: 1, reason: null },
        ]);
    });

    it("claims a deletion once, keeps it visible, numbers a retry's attempt and refuses a retry of what has not failed", async () => {
        const { first, second, retryTooSoon, failed, retried, gone } = await runtime.runPromise(
            Effect.gen(function* () {
                const repository = yield* ProjectRepository;
                const organization = yield* newOrganization;
                const created = yield* repository.create(name("Alpha")).pipe(inOrganization(organization));
                const retryTooSoon = yield* repository
                    .startDeletion(created.id, true)
                    .pipe(inOrganization(organization), Effect.flip);
                const [first, second] = yield* Effect.all(
                    [repository.startDeletion(created.id, false), repository.startDeletion(created.id, false)],
                    { concurrency: "unbounded" },
                ).pipe(inOrganization(organization));
                yield* repository.failDeletion(created.id, 1, "forbidden").pipe(inOrganization(organization));
                const failed = yield* repository.get(created.id).pipe(inOrganization(organization));
                const retried = yield* repository.startDeletion(created.id, true).pipe(inOrganization(organization));
                yield* repository.finishDeletion(created.id, 2).pipe(inOrganization(organization));
                const gone = yield* repository.get(created.id).pipe(inOrganization(organization), Effect.flip);
                return { first, second, retryTooSoon, failed, retried, gone };
            }),
        );

        expect(retryTooSoon._tag).toBe("DeletionNotFailed");
        expect([first, second].filter(Option.isSome)).toHaveLength(1);
        expect(failed.deletion).toEqual({ state: "deletion failed", attempt: 1 });
        expect(retried).toEqual(Option.some(2));
        expect(gone._tag).toBe("ProjectNotFound");
    });

    it("creates no project and deletes none when its entry cannot be recorded", async () => {
        const { refusedCreate, refusedDelete, listed } = await refusing.runPromise(
            Effect.gen(function* () {
                const db = yield* Db;
                const repository = yield* ProjectRepository;
                const organization = yield* newOrganization;
                const refusedCreate = yield* repository
                    .create(name("Alpha"))
                    .pipe(inOrganization(organization), Effect.flip);
                const kept = projectId(Bun.randomUUIDv7());
                yield* db.insert(projects).values({
                    id: kept,
                    organizationId: organization.id,
                    name: "Kept",
                    slug: "kept",
                    createdAt: new Date(),
                });
                const refusedDelete = yield* repository
                    .startDeletion(kept, false)
                    .pipe(inOrganization(organization), Effect.flip);
                const listed = yield* repository.list.pipe(inOrganization(organization));
                return { refusedCreate, refusedDelete, listed };
            }),
        );

        expect([refusedCreate._tag, refusedDelete._tag]).toEqual(["StorageUnavailable", "StorageUnavailable"]);
        expect(listed.map((project) => project.name)).toEqual(["Kept"]);
    });
});
