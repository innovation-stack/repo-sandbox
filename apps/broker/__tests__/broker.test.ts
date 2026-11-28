import { startTestCodeHost, type TestCodeHost } from "@repo-sandbox/code-host/testing/steerable";
import { CodeHosts } from "@repo-sandbox/code-host/code-hosts";
import { CloudResourceRepositoryDb } from "@repo-sandbox/db/organization/repository";
import { ChosenRepositoryRepositoryDb } from "@repo-sandbox/db/project/chosen-repository-repository";
import { ProjectRepositoryDb } from "@repo-sandbox/db/project/repository";
import { RunRepositoryDb } from "@repo-sandbox/db/run/repository";
import { DbTest, newOrganization } from "@repo-sandbox/db/testing";
import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import { CodeHostAppId, CodeHostInstallationId } from "@repo-sandbox/domain/code-host/model";
import { CloudResourceRepository, OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { ProjectName } from "@repo-sandbox/domain/project/model";
import { ProjectRepository } from "@repo-sandbox/domain/project/ports";
import {
    BrokerApi,
    CheckedConnection,
    CodeHostUnavailableBody,
    FolderList,
    FolderNotFoundBody,
    KeyNotFoundBody,
    ProjectNotFoundBody,
    RepositoryList,
    SecretStoreNotReadyBody,
    SecretStoreUnavailableBody,
} from "@repo-sandbox/http-api/broker/group";
import { makeInMemoryVault } from "@repo-sandbox/vault/in-memory-vault";
import { SecretRef, VaultUnavailable, type VaultProvider } from "@repo-sandbox/vault/vault";
import { makeInMemorySandboxes } from "@repo-sandbox/sandbox/testing/in-memory-sandboxes";
import { VaultsAt } from "@repo-sandbox/vault/vaults-at";
import { Effect, Layer, ManagedRuntime, Option, Redacted, Schema } from "effect";
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BrokerRoutes } from "../src/server";

// The broker's routes, served over HTTP on a free local port, with a database of its own, the in-memory vault and the
// steerable test code host; the calls are made with the client generated from the contract.

const projectName = Schema.decodeSync(ProjectName);
const address = "https://acme-store.vault.azure.net/";

const AuditLogIgnoring = Layer.succeed(AuditLogRepository, {
    record: () => Effect.void,
    list: () => Effect.succeed([]),
    count: () => Effect.succeed(0),
    ageOfLatest: () => Effect.succeed(Option.none()),
});

// What the broker did to the vault, so a test sees whether a secret was touched.
const touched: string[] = [];
const { vault } = makeInMemoryVault();
const watched: VaultProvider = {
    put: (ref, value) => {
        touched.push("put");
        return vault.put(ref, value);
    },
    get: (ref) => {
        touched.push("get");
        return vault.get(ref);
    },
    delete: (ref) => {
        touched.push("delete");
        return refusingDeletes
            ? Effect.fail(new VaultUnavailable({ provider: "test vault", reason: "forbidden", fix: "Grant access." }))
            : vault.delete(ref);
    },
};
// A secret store that refuses to delete, in a way only a person can fix, while a test says so.
let refusingDeletes = false;
const opened: string[] = [];
const VaultsInMemory = Layer.succeed(
    VaultsAt,
    VaultsAt.of({
        open: (at) => {
            opened.push(at);
            return Effect.succeed(watched);
        },
    }),
);

let host: TestCodeHost;
let server: ReturnType<typeof Bun.serve>;
let dispose: () => Promise<void>;
let broker: ManagedRuntime.ManagedRuntime<Services, unknown>;

const Storage = Layer.mergeAll(
    ProjectRepositoryDb,
    ChosenRepositoryRepositoryDb,
    RunRepositoryDb,
    CloudResourceRepositoryDb,
).pipe(Layer.provide(AuditLogIgnoring), Layer.provideMerge(DbTest));

// What the broker's handlers need, built once: the tests set data up through it and the routes are served with it.
// These calls never reach a sandbox, so the sandbox service is one that holds none.
const SandboxesUnused = makeInMemorySandboxes(() => ({ exitCode: 0, stdout: "", stderr: "" })).layer;

const Services = (codeHost: TestCodeHost) =>
    Layer.mergeAll(Storage, VaultsInMemory, CodeHosts.layerFor({ baseUrl: codeHost.url }), SandboxesUnused);
type Services = Layer.Success<ReturnType<typeof Services>>;

beforeAll(async () => {
    host = startTestCodeHost();
    broker = ManagedRuntime.make(Services(host));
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
    await host.stop();
    await broker.dispose();
});

/** An organization of its own with a project, and a prepared secret store when asked, saved after the resources given. */
const setUp = (
    prepared: boolean,
    before: readonly { kind: "resource group" | "audit workspace"; address: string }[] = [],
) =>
    broker.runPromise(
        Effect.gen(function* () {
            const organization = yield* newOrganization;
            const asOrganization = Effect.provideService(OrganizationRepository, organization);
            if (prepared) {
                const resources = yield* CloudResourceRepository;
                for (const resource of before) {
                    yield* resources.record(resource).pipe(asOrganization);
                }
                yield* resources.record({ kind: "secret store", address }).pipe(asOrganization);
            }
            const projects = yield* ProjectRepository;
            const project = yield* projects.create(projectName("Shop")).pipe(asOrganization);
            // The project's own connection names the app and the installation the broker acts as.
            yield* projects
                .keepCodeHostIds(project.id, {
                    appId: yield* Schema.decodeEffect(CodeHostAppId)(host.appId),
                    installationId: yield* Schema.decodeEffect(CodeHostInstallationId)(host.installation),
                })
                .pipe(asOrganization);
            return { organization: organization.id, project: project.id };
        }),
    );

/** Makes calls to the broker the way the product does: through the client generated from the contract. */
const makeClient = () => HttpApiClient.make(BrokerApi, { baseUrl: `http://127.0.0.1:${String(server.port)}` });
const call = <A, E>(use: (client: Effect.Success<ReturnType<typeof makeClient>>) => Effect.Effect<A, E>) =>
    Effect.runPromise(makeClient().pipe(Effect.flatMap(use), Effect.provide(FetchHttpClient.layer)));
/** A call's success is its answer or not ready yet: reading the answer asserts it is the answer. */
const answered = <A>(is: (value: unknown) => value is A, answer: A | SecretStoreNotReadyBody): A => {
    expect(is(answer)).toBe(true);
    return answer as A;
};
const failure = <A, E>(attempt: Effect.Effect<A, E>) => Effect.flip(attempt);

describe("the broker", () => {
    it("answers not ready yet, and not a failure, for an organization whose secret store was not prepared", async () => {
        const { organization, project } = await setUp(false);
        touched.length = 0;
        opened.length = 0;

        const answer = await call((client) =>
            client.broker.saveKey({ params: { organization, project }, payload: { key: Redacted.make("k") } }),
        );

        expect(answer).toEqual(new SecretStoreNotReadyBody({ code: "SECRET_STORE_NOT_READY" }));
        expect(opened).toEqual([]);
        expect(touched).toEqual([]);
    });

    it("finds the organization's vault at the saved secret store when its resource group and audit workspace are saved too", async () => {
        const { organization, project } = await setUp(true, [
            { kind: "resource group", address: "/subscriptions/s/resourceGroups/acme" },
            { kind: "audit workspace", address: "/subscriptions/s/workspaces/acme" },
        ]);
        opened.length = 0;

        await call((client) =>
            client.broker.saveKey({ params: { organization, project }, payload: { key: Redacted.make("k") } }),
        );

        expect(opened).toEqual([address]);
    });

    it("refuses a call that names a project of another organization, and touches no secret", async () => {
        const owner = await setUp(true);
        const other = await setUp(true);
        touched.length = 0;
        opened.length = 0;

        const saved = await call((client) =>
            failure(
                client.broker.saveKey({
                    params: { organization: other.organization, project: owner.project },
                    payload: { key: Redacted.make("k") },
                }),
            ),
        );
        const removed = await call((client) =>
            failure(client.broker.removeKey({ params: { organization: other.organization, project: owner.project } })),
        );
        const checked = await call((client) =>
            failure(
                client.broker.checkConnection({
                    params: { organization: other.organization },
                    query: { project: owner.project },
                }),
            ),
        );

        for (const answer of [saved, removed, checked]) {
            expect(answer).toEqual(new ProjectNotFoundBody({ code: "PROJECT_NOT_FOUND" }));
        }
        expect(opened).toEqual([]);
        expect(touched).toEqual([]);
    });

    it("saves a project's key, checks it against the code host and removes it, and a removed key is gone", async () => {
        const { organization, project } = await setUp(true);
        const params = { organization, project };

        await call((client) => client.broker.saveKey({ params, payload: { key: Redacted.make(host.privateKey) } }));
        const checked = answered(
            Schema.is(CheckedConnection),
            await call((client) => client.broker.checkConnection({ params: { organization }, query: { project } })),
        );
        const stored = await Effect.runPromise(vault.get(SecretRef.make({ project, kind: "code-host-key" })));
        await call((client) => client.broker.removeKey({ params }));
        const afterRemoval = await call((client) =>
            failure(client.broker.checkConnection({ params: { organization }, query: { project } })),
        );
        const gone = await Effect.runPromise(
            Effect.flip(vault.get(SecretRef.make({ project, kind: "code-host-key" }))),
        );

        expect(checked.account).toBe("acme");
        expect(Redacted.value(stored)).toBe(host.privateKey);
        expect(afterRemoval).toEqual(new KeyNotFoundBody({ code: "KEY_NOT_FOUND" }));
        expect(gone._tag).toBe("SecretNotFound");
    });

    it("answers that the secret store is unavailable with the closed reason forbidden when it refuses to remove a key, never its message", async () => {
        const { organization, project } = await setUp(true);
        await call((client) =>
            client.broker.saveKey({
                params: { organization, project },
                payload: { key: Redacted.make(host.privateKey) },
            }),
        );

        refusingDeletes = true;
        try {
            const refused = await call((client) =>
                failure(client.broker.removeKey({ params: { organization, project } })),
            );
            expect(refused).toEqual(
                new SecretStoreUnavailableBody({ code: "SECRET_STORE_UNAVAILABLE", reason: "forbidden" }),
            );
        } finally {
            refusingDeletes = false;
        }
    });

    it("answers a call made through the generated client with the contract's answer", async () => {
        const { organization, project } = await setUp(true);
        await call((client) =>
            client.broker.saveKey({
                params: { organization, project },
                payload: { key: Redacted.make(host.privateKey) },
            }),
        );

        const list = answered(
            Schema.is(RepositoryList),
            await call((client) => client.broker.listRepositories({ params: { organization }, query: { project } })),
        );

        expect(list.repositories).toHaveLength(host.repositories.length);
        expect(list.repositories[0]).toMatchObject({ name: "acme/shop", defaultBranch: "main" });
        expect(list.repositories.every((repository) => repository.defaultBranch === "main")).toBe(true);
    });

    /** A project of a prepared organization whose saved key the test code host accepts. */
    const withKey = async () => {
        const { organization, project } = await setUp(true);
        await call((client) =>
            client.broker.saveKey({
                params: { organization, project },
                payload: { key: Redacted.make(host.privateKey) },
            }),
        );
        return { organization, project };
    };
    const listed = async (who: Awaited<ReturnType<typeof setUp>>, query: { folder?: string; branch?: string }) =>
        answered(
            Schema.is(FolderList),
            await call((client) =>
                client.broker.listFolder({
                    params: { organization: who.organization },
                    query: { project: who.project, repository: "acme/shop", ...query },
                }),
            ),
        );

    it("lists the first level of a repository of 100,000 files at its default branch within 2 seconds, that level only", async () => {
        const who = await withKey();

        const started = performance.now();
        const level = await listed(who, {});
        const seconds = (performance.now() - started) / 1000;

        expect(seconds).toBeLessThan(2);
        expect(level.entries.map(({ path, type }) => ({ path, type }))).toEqual([
            { path: "src", type: "folder" },
            { path: "deep", type: "folder" },
            { path: "README.md", type: "file" },
        ]);
    });

    it("lists only the files and folders directly inside a folder at a branch, from the repository's root, however deep", async () => {
        const who = await withKey();
        const deepest = ["deep", ...Array.from({ length: 10 }, (_unused, index) => `level${String(index + 2)}`)];

        const folders = await listed(who, { folder: "src", branch: "main" });
        const files = await listed(who, { folder: "src/dir7", branch: "main" });
        const leaf = await listed(who, { folder: deepest.join("/"), branch: "main" });

        expect(folders.entries).toHaveLength(100);
        expect(folders.entries[0]).toMatchObject({ path: "src/dir0", type: "folder" });
        expect(files.entries).toHaveLength(1000);
        expect(files.entries[0]).toMatchObject({ path: "src/dir7/file-0.ts", type: "file" });
        expect(files.entries.every(({ path }) => path.startsWith("src/dir7/") && !path.slice(9).includes("/"))).toBe(
            true,
        );
        expect(leaf.entries.map(({ path, type }) => ({ path, type }))).toEqual([
            { path: `${deepest.join("/")}/leaf.txt`, type: "file" },
        ]);
    });

    it("answers a missing-folder error for a folder that is not on the branch, and not an empty level", async () => {
        const who = await withKey();

        const missingFolder = await call((client) =>
            failure(
                client.broker.listFolder({
                    params: { organization: who.organization },
                    query: { project: who.project, repository: "acme/shop", folder: "src/no-such-folder" },
                }),
            ),
        );
        const missingBranch = await call((client) =>
            failure(
                client.broker.listFolder({
                    params: { organization: who.organization },
                    query: { project: who.project, repository: "acme/shop", branch: "no-such-branch" },
                }),
            ),
        );

        expect(missingFolder).toEqual(new FolderNotFoundBody({ code: "FOLDER_NOT_FOUND" }));
        expect(missingBranch).toEqual(new FolderNotFoundBody({ code: "FOLDER_NOT_FOUND" }));
    });

    it("tells a repository the connection no longer reaches as gone, apart from a folder that is not there", async () => {
        const who = await withKey();

        const missingRepository = await call((client) =>
            failure(
                client.broker.listFolder({
                    params: { organization: who.organization },
                    query: { project: who.project, repository: "acme/no-such-repository" },
                }),
            ),
        );

        expect(missingRepository).toEqual(
            new CodeHostUnavailableBody({ code: "CODE_HOST_UNAVAILABLE", reason: "gone" }),
        );
    });

    it("answers an unavailable error when the code host refuses the request, and not an empty level", async () => {
        const who = await withKey();

        host.behave("refusing");
        try {
            const refused = await call((client) =>
                failure(
                    client.broker.listFolder({
                        params: { organization: who.organization },
                        query: { project: who.project, repository: "acme/shop" },
                    }),
                ),
            );
            expect(refused).toEqual(new CodeHostUnavailableBody({ code: "CODE_HOST_UNAVAILABLE", reason: "refused" }));
        } finally {
            host.behave("normal");
        }
    });

    it("answers an unavailable error, and never an empty folder, for a level the code host cut short", async () => {
        const who = await withKey();

        host.behave("cut-short");
        try {
            const cut = await call((client) =>
                failure(
                    client.broker.listFolder({
                        params: { organization: who.organization },
                        query: { project: who.project, repository: "acme/shop", folder: "src", branch: "main" },
                    }),
                ),
            );
            expect(cut).toEqual(new CodeHostUnavailableBody({ code: "CODE_HOST_UNAVAILABLE", reason: "truncated" }));
        } finally {
            host.behave("normal");
        }
    });

    it("tells a suspended or uninstalled installation as gone when listing its repositories, and as refused when listing a folder", async () => {
        const who = await withKey();
        const repositories = () =>
            call((client) =>
                failure(
                    client.broker.listRepositories({
                        params: { organization: who.organization },
                        query: { project: who.project },
                    }),
                ),
            );
        const folder = () =>
            call((client) =>
                failure(
                    client.broker.listFolder({
                        params: { organization: who.organization },
                        query: { project: who.project, repository: "acme/shop" },
                    }),
                ),
            );

        for (const behaviour of ["suspended", "uninstalled"] as const) {
            host.behave(behaviour);
            try {
                expect(await repositories()).toEqual(
                    new CodeHostUnavailableBody({ code: "CODE_HOST_UNAVAILABLE", reason: "gone" }),
                );
                expect(await folder()).toEqual(
                    new CodeHostUnavailableBody({ code: "CODE_HOST_UNAVAILABLE", reason: "refused" }),
                );
            } finally {
                host.behave("normal");
            }
        }
    });
});
