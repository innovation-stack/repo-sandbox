import { CodeHosts } from "@repo-sandbox/code-host/code-hosts";
import { CloudResourceRepositoryDb } from "@repo-sandbox/db/organization/repository";
import { ChosenRepositoryRepositoryDb } from "@repo-sandbox/db/project/chosen-repository-repository";
import { ProjectRepositoryDb } from "@repo-sandbox/db/project/repository";
import { RunRepositoryDb } from "@repo-sandbox/db/run/repository";
import { DbTest, newOrganization } from "@repo-sandbox/db/testing";
import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import { CodeHostAppId, CodeHostInstallationId, Repository } from "@repo-sandbox/domain/code-host/model";
import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { ProjectName } from "@repo-sandbox/domain/project/model";
import { ChosenRepositoryRepository, ProjectRepository } from "@repo-sandbox/domain/project/ports";
import { RequestKey } from "@repo-sandbox/domain/run/model";
import { BrokerApi, ProjectDeletingBody, ProjectNotFoundBody } from "@repo-sandbox/http-api/broker/group";
import { makeInMemorySandboxes } from "@repo-sandbox/sandbox/testing/in-memory-sandboxes";
import { VaultsAt } from "@repo-sandbox/vault/vaults-at";
import { Effect, Layer, ManagedRuntime, Option, Schema } from "effect";
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { SqlClient } from "effect/sql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BrokerRoutes } from "../src/server";

// The broker's routes, served over HTTP on a free local port with a database of its own; starting a run reaches no
// secret store and no code host, so the vault dies if it is opened and the code host is never called.

const projectName = Schema.decodeSync(ProjectName);
const requestKey = Schema.decodeSync(RequestKey)("nightly-42");
const appId = Schema.decodeSync(CodeHostAppId)("412873");
const installationId = Schema.decodeSync(CodeHostInstallationId)("50219338");
const repository = Schema.decodeSync(Repository)({ fullName: "acme/shop" });

const AuditLogIgnoring = Layer.succeed(AuditLogRepository, {
    record: () => Effect.void,
    list: () => Effect.succeed([]),
    count: () => Effect.succeed(0),
    ageOfLatest: () => Effect.succeed(Option.none()),
});
const VaultsUnused = Layer.succeed(
    VaultsAt,
    VaultsAt.of({ open: () => Effect.die("starting a run opened a secret store") }),
);

// These calls never reach a sandbox, so the sandbox service is one that holds none.
const SandboxesUnused = makeInMemorySandboxes(() => ({ exitCode: 0, stdout: "", stderr: "" })).layer;

const Services = Layer.mergeAll(
    Layer.mergeAll(ProjectRepositoryDb, ChosenRepositoryRepositoryDb, RunRepositoryDb, CloudResourceRepositoryDb).pipe(
        Layer.provide(AuditLogIgnoring),
        Layer.provideMerge(DbTest),
    ),
    VaultsUnused,
    CodeHosts.layerFor({ baseUrl: "http://127.0.0.1:9" }),
    SandboxesUnused,
);

let server: ReturnType<typeof Bun.serve>;
let dispose: () => Promise<void>;
let broker: ManagedRuntime.ManagedRuntime<Layer.Success<typeof Services>, unknown>;

beforeAll(async () => {
    broker = ManagedRuntime.make(Services);
    const context = await broker.context();
    const web = HttpRouter.toWebHandler(BrokerRoutes.pipe(Layer.provide(HttpServer.layerServices)), {
        memoMap: broker.memoMap,
        disableLogger: true,
    });
    dispose = web.dispose;
    server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (request) => web.handler(request, context) });
}, 60_000);
afterAll(async () => {
    await server.stop(true);
    await dispose();
    await broker.dispose();
});

/** An organization of its own with one project that has one repository chosen. */
const setUp = () =>
    broker.runPromise(
        Effect.gen(function* () {
            const organization = yield* newOrganization;
            const asOrganization = Effect.provideService(OrganizationRepository, organization);
            const projects = yield* ProjectRepository;
            const project = yield* projects.create(projectName("Shop")).pipe(asOrganization);
            yield* projects.keepCodeHostIds(project.id, { appId, installationId }).pipe(asOrganization);
            yield* projects.connectCodeHost(project.id).pipe(asOrganization);
            yield* (yield* ChosenRepositoryRepository).save(project.id, [repository]).pipe(asOrganization);
            return {
                organization: organization.id,
                project: project.id,
                startDeletion: () =>
                    broker.runPromise(projects.startDeletion(project.id, false).pipe(asOrganization, Effect.orDie)),
            };
        }),
    );

/** How many runs the project has, read straight from the store. */
const runsOf = (project: string) =>
    broker.runPromise(
        Effect.gen(function* () {
            const sql = yield* SqlClient.SqlClient;
            return (yield* sql`select id from runs where project_id = ${project}`).length;
        }).pipe(Effect.orDie),
    );

/** Makes calls to the broker the way the product does: through the client generated from the contract. */
const makeClient = () => HttpApiClient.make(BrokerApi, { baseUrl: `http://127.0.0.1:${String(server.port)}` });
const call = <A, E>(use: (client: Effect.Success<ReturnType<typeof makeClient>>) => Effect.Effect<A, E>) =>
    Effect.runPromise(makeClient().pipe(Effect.flatMap(use), Effect.provide(FetchHttpClient.layer)));

describe("starting a run through the broker", () => {
    it("makes one run for two requests with the same request key on a project, sent at once, and answers both with it", async () => {
        const { organization, project } = await setUp();
        const start = () =>
            call((client) =>
                client.broker.requestRun({
                    params: { organization, project },
                    payload: { action: "hello", requestKey },
                }),
            );

        const [first, second] = await Promise.all([start(), start()]);

        expect(first.id).toBe(second.id);
        expect(first.state).toBe("requested");
        expect(await runsOf(project)).toBe(1);
    });

    it("refuses to start a run for an organization the project does not belong to, or on a project being deleted, and makes no run", async () => {
        const owner = await setUp();
        const other = await setUp();
        const deleting = await setUp();
        await deleting.startDeletion();

        const ofAnother = await call((client) =>
            Effect.flip(
                client.broker.requestRun({
                    params: { organization: other.organization, project: owner.project },
                    payload: { action: "hello", requestKey },
                }),
            ),
        );
        const whileDeleting = await call((client) =>
            Effect.flip(
                client.broker.requestRun({
                    params: { organization: deleting.organization, project: deleting.project },
                    payload: { action: "hello", requestKey },
                }),
            ),
        );

        expect(ofAnother).toEqual(new ProjectNotFoundBody({ code: "PROJECT_NOT_FOUND" }));
        expect(whileDeleting).toEqual(new ProjectDeletingBody({ code: "PROJECT_DELETING" }));
        expect(await runsOf(owner.project)).toBe(0);
        expect(await runsOf(deleting.project)).toBe(0);
    });
});
