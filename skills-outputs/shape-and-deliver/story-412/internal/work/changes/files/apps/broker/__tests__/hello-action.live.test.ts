import { CodeHosts } from "@repo-sandbox/code-host/code-hosts";
import { AuditLogRepositoryDb } from "@repo-sandbox/db/audit-log/repository";
import {
    CloudResourceRepositoryDb,
    OrganizationConfigurationsDb,
    OrganizationDirectoryDb,
} from "@repo-sandbox/db/organization/repository";
import { ChosenRepositoryRepositoryDb } from "@repo-sandbox/db/project/chosen-repository-repository";
import { ExclusionRepositoryDb } from "@repo-sandbox/db/project/exclusion-repository";
import { ProjectRepositoryDb } from "@repo-sandbox/db/project/repository";
import { DiskImagesDb, ReleaseRepositoryDb } from "@repo-sandbox/db/release/repository";
import { RunRepositoryDb } from "@repo-sandbox/db/run/repository";
import { DbTest, newOrganization } from "@repo-sandbox/db/testing";
import { CodeHostAppId, CodeHostInstallationId, Repository } from "@repo-sandbox/domain/code-host/model";
import { CloudResourceRepository, OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { ProjectName } from "@repo-sandbox/domain/project/model";
import { ChosenRepositoryRepository, ProjectRepository } from "@repo-sandbox/domain/project/ports";
import { DiskImages, ReleaseRepository } from "@repo-sandbox/domain/release/ports";
import { DocumentName, RequestKey } from "@repo-sandbox/domain/run/model";
import { BrokerApi } from "@repo-sandbox/http-api/broker/group";
import { SandboxesAt } from "@repo-sandbox/sandbox/sandboxes-at";
import { azureSandboxesFrom } from "@repo-sandbox/sandbox/azure-sandboxes";
import { azureVaultsFrom } from "@repo-sandbox/vault/azure-vaults";
import { SecretRef } from "@repo-sandbox/vault/vault";
import { VaultsAt } from "@repo-sandbox/vault/vaults-at";
import {
    ConfigProvider,
    Duration,
    Effect,
    Fiber,
    Layer,
    Logger,
    ManagedRuntime,
    Option,
    Redacted,
    References,
    Schema,
    Tracer,
} from "effect";
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { SqlClient } from "effect/sql";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { saveKey } from "../src/features/broker/operations";
import { prepareRunsEvery } from "../src/features/broker/prepare-runs";
import { runActionsEvery } from "../src/features/broker/run-actions";
import { withFoundRunSandbox } from "../src/features/broker/sandbox";
import { BrokerRoutes } from "../src/server";
import { gunzipSync } from "node:zlib";

// The Hello action proved against the real services its path talks to: the real sandbox service and secret store of an
// organization prepared in the cloud by `bun run azure:live-check`, GitHub through the testing GitHub App, the application's
// model through its own vault, and a real Postgres. It never skips: the run stops, naming it, when a setting is missing.
// The broker's routes are served over HTTP and called through the generated client, as the product calls them; the two
// loops that prepare and start runs run beside them, as they do in the broker.

const required = [
    "REPO_SANDBOX_LIVE_SANDBOX_GROUP",
    "REPO_SANDBOX_LIVE_DISK_IMAGE",
    "REPO_SANDBOX_LIVE_SECRET_STORE",
    "REPO_SANDBOX_LIVE_GITHUB_APP_ID",
    "REPO_SANDBOX_LIVE_GITHUB_INSTALLATION_ID",
    "REPO_SANDBOX_LIVE_GITHUB_APP_KEY",
    "REPO_SANDBOX_LIVE_REPOSITORY",
    "APPLICATION_VAULT_ADDRESS",
    "MODEL_PROVIDER",
    "MODEL_ID",
    "MODEL_ENDPOINT",
    "MODEL_PATH",
    "MODEL_KEY_HEADER",
    "MODEL_KEY",
] as const;
const missing = required.filter((name) => (globalThis.process.env[name] ?? "") === "");
if (missing.length > 0) {
    throw new Error(
        `The live tests need ${missing.join(", ")}: run them with \`bun run azure:live-check\`, which supplies every one`,
    );
}
const setting = (name: (typeof required)[number]) => globalThis.process.env[name] ?? "";

const projectName = Schema.decodeSync(ProjectName);
const requestKeyOf = Schema.decodeSync(RequestKey);
const repositoryOf = Schema.decodeSync(Repository);
const modelKeyRef = SecretRef.make({ kind: "application-model-key" });

/** How often the loops pass: preparing is polled often, a running program is checked every ten seconds as the broker does. */
const prepareEvery = Duration.seconds(2);
const checkEvery = Duration.seconds(10);

/** What the logs and the spans held while the tests ran, for the one test that looks for what they must never hold. */
const logged: string[] = [];
const spanned: Tracer.Span[] = [];
const Observing = Layer.mergeAll(
    Logger.layer([
        Logger.make((options) => {
            const annotations = options.fiber.getRef(References.CurrentLogAnnotations);
            logged.push(`${String(options.message)} ${JSON.stringify(annotations)} ${JSON.stringify(options.cause)}`);
        }),
    ]),
    Layer.succeed(
        Tracer.Tracer,
        Tracer.make({
            span: (options) => {
                const span = Tracer.nativeTracer.span(options);
                spanned.push(span);
                return span;
            },
        }),
    ),
);

/** The live registry, which also keeps which App and installation each clone credential was minted for. */
const mintedFor: string[] = [];
/** The clone tokens minted while the tests ran, so the sandbox can be searched for them. */
const mintedTokens: string[] = [];
const CodeHostsKeepingConnections = Layer.effect(
    CodeHosts,
    Effect.gen(function* () {
        const base = yield* CodeHosts;
        return CodeHosts.of({
            ...base,
            provider: (kind) =>
                base.provider(kind).pipe(
                    Effect.map((provider) => ({
                        ...provider,
                        mintCloneCredential: (connection, repositories) =>
                            Effect.sync(() => void mintedFor.push(JSON.stringify(connection))).pipe(
                                Effect.andThen(provider.mintCloneCredential(connection, repositories)),
                                Effect.tap((credential) =>
                                    Effect.sync(() => void mintedTokens.push(Redacted.value(credential.token))),
                                ),
                            ),
                    })),
                ),
        });
    }),
).pipe(Layer.provide(CodeHosts.layer));

const Storage = Layer.mergeAll(
    ProjectRepositoryDb,
    ChosenRepositoryRepositoryDb,
    ExclusionRepositoryDb,
    RunRepositoryDb,
    CloudResourceRepositoryDb,
    OrganizationConfigurationsDb,
    OrganizationDirectoryDb,
    DiskImagesDb,
    ReleaseRepositoryDb,
).pipe(Layer.provideMerge(AuditLogRepositoryDb), Layer.provideMerge(DbTest));

const Services = Layer.mergeAll(
    Storage,
    azureVaultsFrom(Option.none()),
    azureSandboxesFrom(Option.none()),
    CodeHostsKeepingConnections,
    Observing,
);
type Services = Layer.Success<typeof Services>;

let server: ReturnType<typeof Bun.serve>;
let dispose: () => Promise<void>;
let world: ManagedRuntime.ManagedRuntime<Services, unknown>;

beforeAll(async () => {
    world = ManagedRuntime.make(Services);
    const context = await world.context();
    const web = HttpRouter.toWebHandler(BrokerRoutes.pipe(Layer.provide(HttpServer.layerServices)), {
        memoMap: world.memoMap,
        disableLogger: true,
    });
    dispose = web.dispose;
    server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (request) => web.handler(request, context) });
}, 120_000);
afterAll(async () => {
    await server.stop(true);
    await dispose();
    await world.dispose();
});

/** Calls the broker the way the product does: through the client generated from the contract. */
const makeClient = () => HttpApiClient.make(BrokerApi, { baseUrl: `http://127.0.0.1:${String(server.port)}` });
const call = <A, E>(use: (client: Effect.Success<ReturnType<typeof makeClient>>) => Effect.Effect<A, E>) =>
    Effect.runPromise(makeClient().pipe(Effect.flatMap(use), Effect.provide(FetchHttpClient.layer)));

type Prepared = Awaited<ReturnType<typeof setUp>>;

/**
 * An organization of its own in the database with the addresses of the one prepared in the cloud, the newest disk image,
 * and a project that has the testing GitHub App's ids and key and the testing repository chosen.
 */
const setUp = () =>
    world.runPromise(
        Effect.gen(function* () {
            const organization = yield* newOrganization;
            const asOrganization = Effect.provideService(OrganizationRepository, organization);
            const resources = yield* CloudResourceRepository;
            yield* resources
                .record({ kind: "secret store", address: setting("REPO_SANDBOX_LIVE_SECRET_STORE") })
                .pipe(asOrganization);
            yield* resources
                .record({ kind: "sandbox group", address: setting("REPO_SANDBOX_LIVE_SANDBOX_GROUP") })
                .pipe(asOrganization);
            const version = `2026.11.14-${Bun.randomUUIDv7().slice(-7)}`;
            yield* (yield* ReleaseRepository)
                .record({ version, digest: `sha256:${"a".repeat(64)}`, builtAt: new Date() })
                .pipe(Effect.ignore);
            yield* (yield* DiskImages)
                .record({ releaseVersion: version, id: setting("REPO_SANDBOX_LIVE_DISK_IMAGE") })
                .pipe(asOrganization);
            const projects = yield* ProjectRepository;
            const project = yield* projects.create(projectName("Live")).pipe(asOrganization);
            yield* projects
                .keepCodeHostIds(project.id, {
                    appId: yield* Schema.decodeEffect(CodeHostAppId)(setting("REPO_SANDBOX_LIVE_GITHUB_APP_ID")),
                    installationId: yield* Schema.decodeEffect(CodeHostInstallationId)(
                        setting("REPO_SANDBOX_LIVE_GITHUB_INSTALLATION_ID"),
                    ),
                })
                .pipe(asOrganization);
            yield* saveKey(organization.id, project.id, Redacted.make(setting("REPO_SANDBOX_LIVE_GITHUB_APP_KEY")));
            yield* projects.connectCodeHost(project.id).pipe(asOrganization);
            yield* (yield* ChosenRepositoryRepository)
                .save(project.id, [repositoryOf({ fullName: setting("REPO_SANDBOX_LIVE_REPOSITORY") })])
                .pipe(asOrganization);
            return { organization: organization.id, project: project.id };
        }),
    );

/** The id of the completed run that later tests read, which no clean-up removes; none until it exists. */
let completedRun = "00000000-0000-7000-8000-000000000000";

/** Runs the two loops with the environment the broker would be started with, for as long as the work lasts. */
const withLoops = async <A>(overrides: Readonly<Record<string, string>>, work: () => Promise<A>) => {
    const env: Record<string, string> = {};
    for (const name of required) {
        env[name] = setting(name);
    }
    const provide = Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: { ...env, ...overrides } })));
    const loops = [
        world.runFork(prepareRunsEvery(prepareEvery).pipe(provide)),
        world.runFork(runActionsEvery(checkEvery).pipe(provide)),
    ];
    try {
        return await work();
    } finally {
        await Promise.all(loops.map((loop) => Effect.runPromise(Fiber.interrupt(loop))));
        // A run left active must not be taken by the loops of the next test; the completed run the later tests read is kept.
        await world.runPromise(
            Effect.gen(function* () {
                const sql = yield* SqlClient.SqlClient;
                yield* sql`delete from runs where id <> ${completedRun}`;
            }).pipe(Effect.orDie),
        );
    }
};

const minutes = (count: number) => count * 60_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const requestRun = (prepared: Prepared, key: string, action = "hello") =>
    call((client) =>
        client.broker.requestRun({
            params: { organization: prepared.organization, project: prepared.project },
            payload: { action, requestKey: requestKeyOf(key) },
        }),
    );

const progressOf = (prepared: Prepared, run: string) =>
    call((client) =>
        client.broker.listDocuments({
            params: { organization: prepared.organization, project: prepared.project, run: run as never },
            query: {},
        }),
    );

/**
 * What a failing test shows: every reading its runs went through and the broker's log lines while it ran, which hold
 * ids, states, reasons and refusals only, so a live failure names its cause without code added to find it.
 */
const seen: string[] = [];
let loggedBefore = 0;
beforeEach(() => {
    seen.length = 0;
    loggedBefore = logged.length;
});
afterEach((context) => {
    if (context.task.result?.state === "fail") {
        const lines = [...new Set(seen)].map((each) => `  reading ${each}`);
        const logs = logged.slice(loggedBefore).map((each) => `  log ${each.slice(0, 400)}`);
        globalThis.process.stderr.write(`${[`What "${context.task.name}" saw:`, ...lines, ...logs].join("\n")}\n`);
    }
});

/** Reads where the run stands every second until `until` holds or the time is spent, keeping every reading. */
const watch = async (
    prepared: Prepared,
    run: string,
    until: (seen: Awaited<ReturnType<typeof progressOf>>) => boolean,
    within: number,
) => {
    const readings: Awaited<ReturnType<typeof progressOf>>[] = [];
    const deadline = Date.now() + within;
    while (Date.now() < deadline) {
        const reading = await progressOf(prepared, run).catch(() => undefined);
        if (reading !== undefined) {
            readings.push(reading);
            seen.push(JSON.stringify(reading));
            if (until(reading)) {
                return readings;
            }
        }
        await sleep(1_000);
    }
    return readings;
};

/**
 * A run caught in the middle of its stage. The sandbox's network resets a connection to an address that does not
 * answer, so the model is a listener inside the run's own sandbox that takes the connection and never replies, reached by
 * a name only that sandbox resolves; it is started as soon as the sandbox is there, before the broker's next pass starts
 * the program. `work` runs once the run reads running; a run that ends first fails the test at once.
 */
const heldOpenPort = 8089;
const heldOpenModel = `http://held-open.test:${String(heldOpenPort)}/openai/v1`;
const silentListener = `Bun.listen({ hostname: "127.0.0.1", port: ${String(heldOpenPort)}, socket: { data() {} } });`;
const withHeldOpenRun = async <A>(key: string, work: (held: Prepared, run: { readonly id: string }) => Promise<A>) => {
    const held = await setUp();
    return withLoops({ MODEL_ENDPOINT: heldOpenModel }, async () => {
        const run = await requestRun(held, key);
        const prepared = await watch(
            held,
            run.id,
            (seen) => seen.state !== "requested" && seen.state !== "provisioning",
            minutes(25),
        );
        expect(
            ["ready", "running"].includes(last(prepared)?.state ?? ""),
            `the run was never prepared: ${JSON.stringify(last(prepared))}`,
        ).toBe(true);
        await world.runPromise(
            withFoundRunSandbox(held.organization, run.id, (sandbox, provider) =>
                provider.run(sandbox, [
                    "sh",
                    "-c",
                    'echo "127.0.0.1 held-open.test" >> /etc/hosts && (nohup bun -e "$1" > /dev/null 2>&1 &)',
                    "sh",
                    silentListener,
                ]),
            ),
        );
        const started = await watch(held, run.id, (seen) => seen.state === "running" || ended(seen), minutes(5));
        expect(last(started)?.state, `the run never read running: ${JSON.stringify(last(started))}`).toBe("running");
        return work(held, run);
    });
};

const ended = (seen: { readonly state: string }) => ["completed", "failed"].includes(seen.state);
const last = <A>(items: readonly A[]) => items[items.length - 1];

const runsInTheDatabase = () =>
    world.runPromise(
        Effect.gen(function* () {
            const sql = yield* SqlClient.SqlClient;
            return (yield* sql`select id from runs`).length;
        }).pipe(Effect.orDie),
    );

/** Every row of every table of the test database, as text, so a search covers whatever it holds. */
const databaseText = () =>
    world.runPromise(
        Effect.gen(function* () {
            const sql = yield* SqlClient.SqlClient;
            const tables = yield* sql<{
                table_name: string;
            }>`select table_name from information_schema.tables where table_schema = 'public'`;
            const rows: string[] = [];
            for (const { table_name } of tables) {
                const held = yield* sql.unsafe<{ row: string }>(`select t::text as row from "${table_name}" t`);
                rows.push(...held.map((each) => each.row));
            }
            return rows.join("\n");
        }).pipe(Effect.orDie),
    );

describe("the Hello action through the broker, live", () => {
    // The completed run is read by the tests that follow it, so one run serves them all.
    let prepared: Prepared;
    let completed: { id: string; readings: Awaited<ReturnType<typeof progressOf>>[]; answer: string };

    it(
        "refuses an unknown action with ACTION_UNKNOWN and makes no run and no sandbox",
        async () => {
            prepared = await setUp();

            const refused = await call((client) =>
                Effect.flip(
                    client.broker.requestRun({
                        params: { organization: prepared.organization, project: prepared.project },
                        payload: { action: "no-such-action", requestKey: requestKeyOf("unknown-action") },
                    }),
                ),
            );

            expect(refused).toMatchObject({ code: "ACTION_UNKNOWN" });
            expect(await runsInTheDatabase()).toBe(0);
            const sandboxes = await world.runPromise(
                Effect.gen(function* () {
                    const provider = yield* (yield* SandboxesAt).open(
                        setting("REPO_SANDBOX_LIVE_SANDBOX_GROUP"),
                        new Date(0),
                    );
                    return yield* provider.listLabelled("project", prepared.project);
                }),
            );
            expect(sandboxes.sandboxes).toEqual([]);
        },
        minutes(2),
    );

    it(
        "completes the Hello action on a project with a chosen repository, records the greet stage before it, and lists and reads a non-empty answer from the configured model",
        async () => {
            const first = await withLoops({}, async () => {
                const run = await requestRun(prepared, "hello-1");
                // Kept before the loops end, which remove every other run.
                completedRun = run.id;
                const readings = await watch(prepared, run.id, ended, minutes(25));
                return { run, readings };
            });

            const final = last(first.readings);
            expect(final?.state, `the run ended as ${JSON.stringify(final)}`).toBe("completed");
            expect(final?.stagesDone).toEqual(["greet"]);
            expect(final?.documents.length).toBeGreaterThan(0);
            const [document] = final?.documents ?? [];
            expect(document?.stage).toBe("greet");
            const read = await call((client) =>
                client.broker.readDocument({
                    params: {
                        organization: prepared.organization,
                        project: prepared.project,
                        run: first.run.id,
                        stage: "greet",
                        name: document?.name ?? Schema.decodeSync(DocumentName)("answer.md"),
                    },
                }),
            );
            expect(read.content.trim().length).toBeGreaterThan(0);
            completed = { id: first.run.id, readings: first.readings, answer: read.content };
        },
        minutes(30),
    );

    it(
        "returns no documents and the run's state and current stage while its stage has not finished",
        async () => {
            await withHeldOpenRun("unfinished-1", async (held, run) => {
                const reading = await progressOf(held, run.id);

                expect(reading.state).toBe("running");
                expect(reading.stage).toBe("greet");
                expect(reading.documents).toEqual([]);
                expect(reading.stagesDone).toEqual([]);
                // A document the stage never made is not found.
                const early = await call((client) =>
                    Effect.flip(
                        client.broker.readDocument({
                            params: {
                                organization: held.organization,
                                project: held.project,
                                run: run.id as never,
                                stage: "greet",
                                name: Schema.decodeSync(DocumentName)("never-made.md"),
                            },
                        }),
                    ),
                );
                expect(early).toMatchObject({ code: "DOCUMENT_NOT_FOUND" });
            });
        },
        minutes(35),
    );

    it(
        "keeps the model's key, the testing GitHub App's key and the clone token out of everything the completed run's sandbox holds",
        async () => {
            // Every process's command line and environment and every small file where a secret could land, compressed in the
            // sandbox so the whole of it comes out within what one answer may hold.
            const inspection = [
                "env",
                "for p in /proc/[0-9]*; do tr '\\0' '\\n' < $p/cmdline 2>/dev/null; tr '\\0' '\\n' < $p/environ 2>/dev/null; done",
                // Where a secret could land: Git's own files but its object store, the run's documents, and the homes, the
                // temporary files and the configuration; the cloned files and the program's source would only crowd out the
                // answer, which the sandbox service caps at 1 MB.
                "for f in $(find /work \\( -path '*/.git/*' -o -path '*/.repo-sandbox/*' \\) -not -path '*/.git/objects/*' -type f -size -128k 2>/dev/null; find /root /home /tmp /etc -xdev -type f -size -128k 2>/dev/null); do echo \"--- $f\"; cat \"$f\" 2>/dev/null; done",
            ].join("; ");
            const packed = await world.runPromise(
                withFoundRunSandbox(prepared.organization, completed.id, (sandbox, provider) =>
                    provider.run(sandbox, ["sh", "-c", `( ${inspection} ) 2>&1 | gzip -c | base64 -w0`]),
                ),
            );
            const printed = packed.state === "finished" ? packed.stdout.trim() : "";
            const held = gunzipSync(Buffer.from(printed, "base64")).toString("utf8");
            const appKey = setting("REPO_SANDBOX_LIVE_GITHUB_APP_KEY");

            expect(held.length, "the sandbox could not be inspected").toBeGreaterThan(0);
            expect(mintedTokens.length).toBeGreaterThan(0);
            expect(held.includes(setting("MODEL_KEY")), "the model's key is in the sandbox").toBe(false);
            expect(held.includes(appKey.split("\n")[1] ?? appKey), "the testing app's key is in the sandbox").toBe(
                false,
            );
            for (const token of mintedTokens) {
                expect(held.includes(token), "a clone token is in the sandbox").toBe(false);
                expect(
                    held.includes(btoa(`x-access-token:${token}`)),
                    "a clone token's Basic form is in the sandbox",
                ).toBe(false);
            }
        },
        minutes(5),
    );

    it(
        "keeps the answer, the model's key and the sandbox's command out of the database, the logs and the spans of a completed run",
        async () => {
            const modelKey = await world.runPromise(
                Effect.gen(function* () {
                    const vault = yield* (yield* VaultsAt).open(setting("APPLICATION_VAULT_ADDRESS"));
                    return Redacted.value(yield* vault.get(modelKeyRef));
                }),
            );
            const spans = spanned.map((span) => `${span.name} ${JSON.stringify([...span.attributes])}`).join("\n");
            const everywhere = {
                "the database": await databaseText(),
                "the logs": logged.join("\n"),
                "the spans": spans,
            };

            for (const [where, text] of Object.entries(everywhere)) {
                expect(text.length, `${where} held nothing to look in`).toBeGreaterThan(0);
                expect(text.includes(completed.answer.trim()), `the answer is in ${where}`).toBe(false);
                expect(text.includes(modelKey), `the model's key is in ${where}`).toBe(false);
                expect(text.includes("apps/agents/src/main.ts"), `a command is in ${where}`).toBe(false);
                expect(text.includes("nohup"), `a command is in ${where}`).toBe(false);
            }
        },
        minutes(2),
    );

    it(
        "fails a run whose model key the endpoint refuses as stage failed and returns no answer",
        async () => {
            // The run's secret store, which is also the broker's application vault here, holds a key the model refuses for
            // this run only; the real key is put back whatever happens, so the runs after it are asked with it.
            const refused = await setUp();
            const vault = () => VaultsAt.use((at) => at.open(setting("APPLICATION_VAULT_ADDRESS")));
            const realKey = await world.runPromise(
                Effect.gen(function* () {
                    const opened = yield* vault();
                    const kept = yield* opened.get(modelKeyRef);
                    yield* opened.put(modelKeyRef, Redacted.make("a-key-the-model-refuses"));
                    return kept;
                }),
            );

            const readings = await withLoops({}, async () => {
                const run = await requestRun(refused, "refused-key-1");
                return watch(refused, run.id, ended, minutes(25));
            }).finally(() =>
                world.runPromise(
                    Effect.gen(function* () {
                        yield* (yield* vault()).put(modelKeyRef, realKey);
                    }),
                ),
            );

            const final = last(readings);
            expect(final?.state, `the run ended as ${JSON.stringify(final)}`).toBe("failed");
            expect(final?.failureReason).toBe("stage failed");
            expect(final?.documents).toEqual([]);
        },
        minutes(30),
    );

    it(
        "returns the same run for the same request key and reads its documents again",
        async () => {
            const again = await requestRun(prepared, "hello-1");
            const listed = await progressOf(prepared, completed.id);

            expect(again.id).toBe(completed.id);
            expect(again.state).toBe("completed");
            expect(listed.documents.length).toBeGreaterThan(0);
            const [document] = listed.documents;
            const read = await call((client) =>
                client.broker.readDocument({
                    params: {
                        organization: prepared.organization,
                        project: prepared.project,
                        run: completed.id as never,
                        stage: "greet",
                        name: document?.name ?? Schema.decodeSync(DocumentName)("answer.md"),
                    },
                }),
            );
            expect(read.content).toBe(completed.answer);
        },
        minutes(5),
    );

    it(
        "refuses the documents of a run asked for through a project that is not the organization's as PROJECT_NOT_FOUND",
        async () => {
            const other = await setUp();

            const refused = await call((client) =>
                Effect.flip(
                    client.broker.listDocuments({
                        params: {
                            organization: other.organization,
                            project: prepared.project,
                            run: completed.id as never,
                        },
                        query: {},
                    }),
                ),
            );

            expect(refused).toMatchObject({ code: "PROJECT_NOT_FOUND" });
        },
        minutes(2),
    );

    it("connects to GitHub through the testing GitHub App and no other", () => {
        expect(mintedFor.length).toBeGreaterThan(0);
        for (const connection of mintedFor) {
            expect(connection).toContain(setting("REPO_SANDBOX_LIVE_GITHUB_APP_ID"));
            expect(connection).toContain(setting("REPO_SANDBOX_LIVE_GITHUB_INSTALLATION_ID"));
        }
    });
});
