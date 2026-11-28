import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import {
    OrganizationHasProjects,
    OrganizationNotFound,
    OrganizationStatusMoveRefused,
    OrganizationStillPreparing,
} from "@repo-sandbox/domain/organization/errors";
import { OrganizationName, OrganizationSlug, Placement } from "@repo-sandbox/domain/organization/model";
import {
    CloudResourceRepository,
    OrganizationDirectory,
    OrganizationRepository,
} from "@repo-sandbox/domain/organization/ports";
import { ProjectName } from "@repo-sandbox/domain/project/model";
import { ProjectRepository } from "@repo-sandbox/domain/project/ports";
import { Effect, Layer, ManagedRuntime, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLogRepositoryDb } from "../../src/audit-log/repository";
import { CloudResourceRepositoryDb, OrganizationDirectoryDb } from "../../src/organization/repository";
import { ProjectRepositoryDb } from "../../src/project/repository";
import { DbTest } from "../../src/testing";

const runtime = ManagedRuntime.make(
    Layer.mergeAll(OrganizationDirectoryDb, CloudResourceRepositoryDb).pipe(
        Layer.provideMerge(ProjectRepositoryDb),
        Layer.provideMerge(AuditLogRepositoryDb),
        Layer.provideMerge(DbTest),
    ),
);
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

const organizationName = Schema.decodeSync(OrganizationName);
const organizationSlug = Schema.decodeSync(OrganizationSlug);
const projectName = Schema.decodeSync(ProjectName);
const placement = new Placement({ cloud: "azure", region: "swedencentral" });

/** An organization created as every one is, preparing, then moved to the status asked for. */
const organizationIn = (word: string, status: "preparing" | "ready" | "failed") =>
    Effect.gen(function* () {
        const directory = yield* OrganizationDirectory;
        const slug = organizationSlug(word.toLowerCase().replaceAll(" ", "-"));
        const created = yield* directory.create({
            name: organizationName(word),
            slug,
            placement,
        });
        const scope = Effect.provideService(OrganizationRepository, { id: created.id });
        if (status === "ready") {
            yield* directory.finishPreparation({ status: "ready" }, 1).pipe(scope);
        } else if (status === "failed") {
            yield* directory.finishPreparation({ status: "failed", reason: "quota exceeded" }, 1).pipe(scope);
        }
        return { id: created.id, slug, scope };
    });

/** The kinds of the audit log entries kept for the organization, whether or not it is still there. */
const entriesOf = (id: string) =>
    AuditLogRepository.use((log) =>
        log.list({ project: undefined, before: undefined, limit: 50 }).pipe(
            Effect.provideService(OrganizationRepository, { id }),
            Effect.map((entries) => entries.map((entry) => entry.kind)),
        ),
    );

describe("deleting an organization in the store", () => {
    it("starts the deletion of a ready organization with no project: it stays, deleting, with its name reserved and listed for the provisioner", async () => {
        const { organization, nameFree, deleting, kinds } = await runtime.runPromise(
            Effect.gen(function* () {
                const directory = yield* OrganizationDirectory;
                const made = yield* organizationIn("Going Soon", "ready");
                yield* directory.startRemoval(made.slug);
                const organization = yield* directory.findByAddressName(made.slug);
                const nameFree = yield* directory.isNameFree(organizationName("Going Soon"));
                const deleting = yield* directory.listDeleting;
                return {
                    organization,
                    nameFree,
                    deleting: deleting.map((one) => one.id),
                    kinds: yield* entriesOf(made.id),
                };
            }),
        );

        expect(organization.status).toBe("deleting");
        expect(nameFree).toBe(false);
        expect(deleting).toContain(organization.id);
        expect(kinds).toContain("deletion started");
    });

    it("starts the deletion of an organization that failed, and refuses one that is still preparing with nothing changed", async () => {
        const { failed, refused, stillThere, kinds } = await runtime.runPromise(
            Effect.gen(function* () {
                const directory = yield* OrganizationDirectory;
                const failedOne = yield* organizationIn("Failed One", "failed");
                const preparing = yield* organizationIn("Busy One", "preparing");
                yield* directory.startRemoval(failedOne.slug);
                const failed = yield* directory.findByAddressName(failedOne.slug);
                const refused = yield* directory.startRemoval(preparing.slug).pipe(Effect.flip);
                const stillThere = yield* directory.findByAddressName(preparing.slug);
                return { failed, refused, stillThere, kinds: yield* entriesOf(preparing.id) };
            }),
        );

        expect(failed.status).toBe("deleting");
        expect(refused).toBeInstanceOf(OrganizationStillPreparing);
        expect(stillThere.status).toBe("preparing");
        expect(kinds).not.toContain("deletion started");
    });

    it("refuses an organization that has a project, whatever the organization's status, and changes nothing", async () => {
        const { refused, organization, projects, kinds } = await runtime.runPromise(
            Effect.gen(function* () {
                const directory = yield* OrganizationDirectory;
                const projectsStore = yield* ProjectRepository;
                const made = yield* organizationIn("Has Work", "ready");
                yield* projectsStore.create(projectName("Billing")).pipe(made.scope);
                const refused = yield* directory.startRemoval(made.slug).pipe(Effect.flip);
                const organization = yield* directory.findByAddressName(made.slug);
                const projects = yield* projectsStore.list.pipe(made.scope);
                return { refused, organization, projects, kinds: yield* entriesOf(made.id) };
            }),
        );

        expect(refused).toBeInstanceOf(OrganizationHasProjects);
        expect(organization.status).toBe("ready");
        expect(projects.map((project) => project.name)).toEqual(["Billing"]);
        expect(kinds).not.toContain("deletion started");
    });

    it("moves a failed deletion to deletion failed with its reason and entry, and a new Delete starts the deletion again", async () => {
        const { failed, again, kinds } = await runtime.runPromise(
            Effect.gen(function* () {
                const directory = yield* OrganizationDirectory;
                const made = yield* organizationIn("Stuck One", "ready");
                yield* directory.startRemoval(made.slug);
                yield* directory.failRemoval("timeout", 1).pipe(made.scope);
                const failed = yield* directory.findByAddressName(made.slug);
                yield* directory.startRemoval(made.slug);
                const again = yield* directory.findByAddressName(made.slug);
                return { failed, again, kinds: yield* entriesOf(made.id) };
            }),
        );

        expect(failed.status).toBe("deletion failed");
        expect(failed.failureReason).toBe("timeout");
        expect(again.status).toBe("deleting");
        expect(again.failureReason).toBeNull();
        expect(kinds.filter((kind) => kind === "deletion started")).toHaveLength(2);
        expect(kinds).toContain("deletion failed");
    });

    it("refuses to finish or fail the removal of an organization that is not deleting", async () => {
        const { finished, failed } = await runtime.runPromise(
            Effect.gen(function* () {
                const directory = yield* OrganizationDirectory;
                const made = yield* organizationIn("Not Deleting", "ready");
                const finished = yield* directory.finishRemoval(1).pipe(made.scope, Effect.flip);
                const failed = yield* directory.failRemoval("unknown", 1).pipe(made.scope, Effect.flip);
                yield* directory.findByAddressName(made.slug);
                return { finished, failed };
            }),
        );

        expect(finished).toBeInstanceOf(OrganizationStatusMoveRefused);
        expect(failed).toBeInstanceOf(OrganizationStatusMoveRefused);
    });

    it("finishes the removal in one step: its resources and record go, its name and address name can be used again, and the entry that it finished is kept", async () => {
        const { found, resources, nameFree, again, kinds, otherResources } = await runtime.runPromise(
            Effect.gen(function* () {
                const directory = yield* OrganizationDirectory;
                const store = yield* CloudResourceRepository;
                const made = yield* organizationIn("Gone Soon", "ready");
                const other = yield* organizationIn("Left Alone", "ready");
                yield* store.record({ kind: "resource group", address: "group" }).pipe(made.scope);
                yield* store.record({ kind: "secret store", address: "https://vault.example/" }).pipe(made.scope);
                yield* store.record({ kind: "resource group", address: "other group" }).pipe(other.scope);
                yield* directory.startRemoval(made.slug);
                yield* directory.finishRemoval(1).pipe(made.scope);
                const found = yield* directory.findByAddressName(made.slug).pipe(Effect.flip);
                const resources = yield* store.list.pipe(made.scope);
                const nameFree = yield* directory.isNameFree(organizationName("Gone Soon"));
                const again = yield* directory.create({
                    name: organizationName("Gone Soon"),
                    slug: made.slug,
                    placement,
                });
                const otherResources = yield* store.list.pipe(other.scope);
                return { found, resources, nameFree, again, kinds: yield* entriesOf(made.id), otherResources };
            }),
        );

        expect(found).toBeInstanceOf(OrganizationNotFound);
        expect(resources).toEqual([]);
        expect(nameFree).toBe(true);
        expect(again.name).toBe("Gone Soon");
        expect(kinds).toContain("deletion finished");
        expect(kinds).not.toContain("organization deleted");
        expect(otherResources).toHaveLength(1);
    });

    it("refuses to finish the removal when a project was made in the organization meanwhile, and keeps the organization, its resources and no finished entry", async () => {
        const { refused, organization, resources, kinds } = await runtime.runPromise(
            Effect.gen(function* () {
                const directory = yield* OrganizationDirectory;
                const store = yield* CloudResourceRepository;
                const sql = yield* SqlClient.SqlClient;
                const made = yield* organizationIn("Late Work", "ready");
                yield* store.record({ kind: "resource group", address: "group" }).pipe(made.scope);
                yield* directory.startRemoval(made.slug);
                // Written straight in: creating a project is refused once the removal started, and this proves the
                // removal's own guard for a project that got in some other way.
                yield* sql`insert into projects (id, organization_id, name, slug, created_at) values (${Bun.randomUUIDv7()}, ${made.id}, 'Late', 'late', now())`;
                const refused = yield* directory.finishRemoval(1).pipe(made.scope, Effect.flip);
                const organization = yield* directory.findByAddressName(made.slug);
                const resources = yield* store.list.pipe(made.scope);
                return { refused, organization, resources, kinds: yield* entriesOf(made.id) };
            }),
        );

        expect(refused).toBeInstanceOf(OrganizationHasProjects);
        expect(organization.status).toBe("deleting");
        expect(resources).toHaveLength(1);
        expect(kinds).not.toContain("deletion finished");
    });

    it("leaves every project and name of another organization untouched when one is deleted", async () => {
        const { otherProjects, otherNameFree, otherFound } = await runtime.runPromise(
            Effect.gen(function* () {
                const directory = yield* OrganizationDirectory;
                const projectsStore = yield* ProjectRepository;
                const kept = yield* organizationIn("Kept One", "ready");
                const doomed = yield* organizationIn("Doomed One", "ready");
                yield* projectsStore.create(projectName("Shop")).pipe(kept.scope);
                yield* directory.startRemoval(doomed.slug);
                yield* directory.finishRemoval(1).pipe(doomed.scope);
                const otherProjects = yield* projectsStore.list.pipe(kept.scope);
                const otherNameFree = yield* directory.isNameFree(organizationName("Kept One"));
                const otherFound = yield* directory.findByAddressName(kept.slug);
                return { otherProjects, otherNameFree, otherFound };
            }),
        );

        expect(otherProjects.map((project) => project.name)).toEqual(["Shop"]);
        expect(otherNameFree).toBe(false);
        expect(otherFound.name).toBe("Kept One");
    });

    it("never leaves a project without its organization when one is created at the same moment the deletion starts", async () => {
        const outcomes = await runtime.runPromise(
            Effect.forEach(
                Array.from({ length: 8 }, (_, index) => `Racing ${String(index)}`),
                (word) =>
                    Effect.gen(function* () {
                        const directory = yield* OrganizationDirectory;
                        const projectsStore = yield* ProjectRepository;
                        const made = yield* organizationIn(word, "ready");
                        const [start, creation] = yield* Effect.all(
                            [
                                directory.startRemoval(made.slug).pipe(Effect.result),
                                projectsStore.create(projectName("Late")).pipe(made.scope, Effect.result),
                            ],
                            { concurrency: "unbounded" },
                        );
                        // The provisioner's end of the deletion, which runs only when the deletion started.
                        const finish =
                            start._tag === "Success"
                                ? yield* directory.finishRemoval(1).pipe(made.scope, Effect.result)
                                : undefined;
                        const organization = yield* directory.findByAddressName(made.slug).pipe(Effect.result);
                        const projects =
                            organization._tag === "Success" ? yield* projectsStore.list.pipe(made.scope) : [];
                        return {
                            removed: finish?._tag === "Success",
                            created: creation._tag === "Success",
                            organizationKept: organization._tag === "Success",
                            projectsLeft: projects.length,
                        };
                    }),
            ),
        );

        for (const outcome of outcomes) {
            // Either the project was made and the organization stays, or the organization is gone and no project is left.
            expect(outcome.removed).toBe(!outcome.organizationKept);
            expect(outcome.removed && outcome.created).toBe(false);
            expect(outcome.projectsLeft).toBe(outcome.removed ? 0 : outcome.created ? 1 : 0);
        }
    });
});
