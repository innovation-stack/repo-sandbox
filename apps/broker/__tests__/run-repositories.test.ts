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
import { RequestKey, type RunId } from "@repo-sandbox/domain/run/model";
import { RunRepository } from "@repo-sandbox/domain/run/ports";
import { BrokerApi, NoRepositoryChosenBody } from "@repo-sandbox/http-api/broker/group";
import { makeInMemorySandboxes } from "@repo-sandbox/sandbox/testing/in-memory-sandboxes";
import { VaultsAt } from "@repo-sandbox/vault/vaults-at";
import { Effect, Layer, ManagedRuntime, Option, Schema } from "effect";
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { SqlClient } from "effect/sql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BrokerRoutes } from "../src/server";

// A run asked for through the broker's routes, over HTTP, with a database of its own: what the run keeps of the
// project's chosen repositories, and the refusal when none is chosen.

const projectName = Schema.decodeSync(ProjectName);
const appId = Schema.decodeSync(CodeHostAppId)("412873");
const installationId = Schema.decodeSync(CodeHostInstallationId)("50219338");
const repositoriesOf = (...names: string[]) => names.map((fullName) => Schema.decodeSync(Repository)({ fullName }));
const keyed = (key: string) => Schema.decodeSync(RequestKey)(key);

const AuditLogIgnoring = Layer.succeed(AuditLogRepository, {
    record: () => Effect.void,
    list: () => Effect.succeed([]),
    count: () => Effect.succeed(0),
    ageOfLatest: () => Effect.succeed(Option.none()),
});
const VaultsUnused = Layer.succeed(
    VaultsAt,
    VaultsAt.of({ open: () => Effect.die("asking for a run opened a secret store") }),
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

/** An organization of its own with a connected project that has the named repositories chosen, none when none given. */
const setUp = (...chosen: string[]) =>
    broker.runPromise(
        Effect.gen(function* () {
            const organization = yield* newOrganization;
            const asOrganization = Effect.provideService(OrganizationRepository, organization);
            const projects = yield* ProjectRepository;
            const project = yield* projects.create(projectName("Shop")).pipe(asOrganization);
            yield* projects.keepCodeHostIds(project.id, { appId, installationId }).pipe(asOrganization);
            yield* projects.connectCodeHost(project.id).pipe(asOrganization);
            const choose = (...names: string[]) =>
                broker.runPromise(
                    ChosenRepositoryRepository.use((store) => store.save(project.id, repositoriesOf(...names))).pipe(
                        asOrganization,
                        Effect.orDie,
                    ),
                );
            if (chosen.length > 0) {
                yield* ChosenRepositoryRepository.use((store) =>
                    store.save(project.id, repositoriesOf(...chosen)),
                ).pipe(asOrganization);
            }
            return {
                organization: organization.id,
                project: project.id,
                choose,
                setOf: (run: typeof RunId.Type) =>
                    broker.runPromise(
                        RunRepository.use((store) => store.repositories(run)).pipe(
                            asOrganization,
                            Effect.map((found) => found.map((each) => each.fullName)),
                            Effect.orDie,
                        ),
                    ),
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

const makeClient = () => HttpApiClient.make(BrokerApi, { baseUrl: `http://127.0.0.1:${String(server.port)}` });
const call = <A, E>(use: (client: Effect.Success<ReturnType<typeof makeClient>>) => Effect.Effect<A, E>) =>
    Effect.runPromise(makeClient().pipe(Effect.flatMap(use), Effect.provide(FetchHttpClient.layer)));

describe("asking for a run on a project", () => {
    it("records exactly the repositories the project has chosen, and a later change of the choice leaves the run's set as it was", async () => {
        const { organization, project, choose, setOf } = await setUp("acme/shop", "acme/docs");

        const run = await call((client) =>
            client.broker.requestRun({
                params: { organization, project },
                payload: { action: "hello", requestKey: keyed("first") },
            }),
        );
        await choose("acme/infra");
        const later = await call((client) =>
            client.broker.requestRun({
                params: { organization, project },
                payload: { action: "hello", requestKey: keyed("second") },
            }),
        );

        expect(await setOf(run.id)).toEqual(["acme/docs", "acme/shop"]);
        expect(await setOf(later.id)).toEqual(["acme/infra"]);
    });

    it("is refused with a named error, and no run exists, when the project has no repository chosen", async () => {
        const { organization, project } = await setUp();

        const refusal = await call((client) =>
            Effect.flip(
                client.broker.requestRun({
                    params: { organization, project },
                    payload: { action: "hello", requestKey: keyed("nightly") },
                }),
            ),
        );

        expect(refusal).toEqual(new NoRepositoryChosenBody({ code: "NO_REPOSITORY_CHOSEN" }));
        expect(await runsOf(project)).toBe(0);
    });
});
