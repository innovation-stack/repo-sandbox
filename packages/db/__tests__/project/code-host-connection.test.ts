import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import { CodeHostAppId, CodeHostInstallationId } from "@repo-sandbox/domain/code-host/model";
import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import type { ProjectId } from "@repo-sandbox/domain/project/model";
import { ProjectName } from "@repo-sandbox/domain/project/model";
import { ProjectRepository } from "@repo-sandbox/domain/project/ports";
import { Effect, Exit, Layer, ManagedRuntime, Schema } from "effect";
import type { SqlClient } from "effect/sql";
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

/** A project in an organization of its own, with the repository and the audit log acting for that organization. */
const inNewProject = <A, E>(
    use: (
        project: { readonly id: typeof ProjectId.Type },
        projects: typeof ProjectRepository.Service,
    ) => Effect.Effect<A, E, OrganizationRepository | AuditLogRepository | SqlClient.SqlClient>,
) =>
    runtime.runPromise(
        Effect.gen(function* () {
            const projects = yield* ProjectRepository;
            const organization = yield* newOrganization;
            const project = yield* projects
                .create(name("Shop"))
                .pipe(Effect.provideService(OrganizationRepository, organization));
            return yield* use(project, projects).pipe(Effect.provideService(OrganizationRepository, organization));
        }).pipe(Effect.orDie),
    );

const kinds = Effect.map(
    Effect.flatMap(AuditLogRepository, (log) => log.list({ project: undefined, before: undefined, limit: 50 })),
    (entries) => entries.map((entry) => entry.kind),
);

describe("a project's code host connection", () => {
    it("keeps each id as it is given, reads them back, and records that the connection started only once", async () => {
        const { codeHost, recorded } = await inNewProject((project, projects) =>
            Effect.gen(function* () {
                yield* projects.keepCodeHostIds(project.id, { appId });
                yield* projects.keepCodeHostIds(project.id, { installationId });
                const read = yield* projects.get(project.id);
                return {
                    codeHost: read.codeHost,
                    recorded: (yield* kinds).filter((kind) => kind.startsWith("code host")),
                };
            }),
        );
        expect(codeHost).toMatchObject({ appId, installationId, connectedAt: null });
        expect(recorded).toEqual(["code host connection started"]);
    });

    it("records that the connection started once when two calls keep the first ids at the same time", async () => {
        const recorded = await inNewProject((project, projects) =>
            Effect.gen(function* () {
                yield* Effect.all(
                    [
                        projects.keepCodeHostIds(project.id, { appId }),
                        projects.keepCodeHostIds(project.id, { installationId }),
                    ],
                    { concurrency: 2 },
                );
                return (yield* kinds).filter((kind) => kind.startsWith("code host"));
            }),
        );
        expect(recorded).toEqual(["code host connection started"]);
    });

    it("is connected once, with its entry, and then refuses new ids", async () => {
        const { connectedAt, recorded, refused } = await inNewProject((project, projects) =>
            Effect.gen(function* () {
                yield* projects.keepCodeHostIds(project.id, { appId, installationId });
                yield* projects.connectCodeHost(project.id);
                const read = yield* projects.get(project.id);
                const again = yield* Effect.exit(projects.keepCodeHostIds(project.id, { appId }));
                return {
                    connectedAt: read.codeHost.connectedAt,
                    recorded: (yield* kinds).filter((kind) => kind.startsWith("code host")),
                    refused: Exit.isFailure(again) && String(again.cause).includes("CodeHostAlreadyConnected"),
                };
            }),
        );
        expect(connectedAt).toBeInstanceOf(Date);
        expect(recorded).toEqual(["code host connected", "code host connection started"]);
        expect(refused).toBe(true);
    });

    it("refuses a second connection of a connected project, and records no second entry", async () => {
        const { refused, recorded } = await inNewProject((project, projects) =>
            Effect.gen(function* () {
                yield* projects.keepCodeHostIds(project.id, { appId, installationId });
                yield* projects.connectCodeHost(project.id);
                const again = yield* Effect.exit(projects.connectCodeHost(project.id));
                return {
                    refused: Exit.isFailure(again) && String(again.cause).includes("CodeHostAlreadyConnected"),
                    recorded: (yield* kinds).filter((kind) => kind === "code host connected"),
                };
            }),
        );
        expect(refused).toBe(true);
        expect(recorded).toEqual(["code host connected"]);
    });

    it("refuses, by the table itself, a connection made without both ids", async () => {
        const refused = await inNewProject((project, projects) =>
            Effect.gen(function* () {
                yield* projects.keepCodeHostIds(project.id, { appId });
                return yield* Effect.exit(projects.connectCodeHost(project.id));
            }),
        );
        expect(Exit.isFailure(refused)).toBe(true);
    });
});
