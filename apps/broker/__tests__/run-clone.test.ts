import { startTestCodeHost, type TestCodeHost } from "@repo-sandbox/code-host/testing/steerable";
import { CodeHosts } from "@repo-sandbox/code-host/code-hosts";
import { CloudResourceRepositoryDb, OrganizationConfigurationsDb } from "@repo-sandbox/db/organization/repository";
import { ProjectRepositoryDb } from "@repo-sandbox/db/project/repository";
import { DbTest, newOrganization } from "@repo-sandbox/db/testing";
import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import { CodeHostAppId, CodeHostInstallationId } from "@repo-sandbox/domain/code-host/model";
import { CloudResourceRepository, OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { ProjectName } from "@repo-sandbox/domain/project/model";
import { ProjectRepository } from "@repo-sandbox/domain/project/ports";
import { KeyedHost } from "@repo-sandbox/domain/sandbox/operations";
import { azureSandboxesFrom } from "@repo-sandbox/sandbox/azure-sandboxes";
import type { SandboxesAt } from "@repo-sandbox/sandbox/sandboxes-at";
import { standInService, type CreateBody } from "@repo-sandbox/sandbox/testing/stand-in-service";
import { makeInMemoryVault } from "@repo-sandbox/vault/in-memory-vault";
import { SecretRef } from "@repo-sandbox/vault/vault";
import { VaultsAt } from "@repo-sandbox/vault/vaults-at";
import { Deferred, Effect, Fiber, Layer, ManagedRuntime, Option, Redacted, Schema } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { saveIntegrationKey, saveKey } from "../src/features/broker/operations";
import { withRunClone, type RunPlacement } from "../src/features/broker/sandbox";

// A Run's repository and keys as the broker delivers them: the real database, the in-memory vault and the steerable
// test code host, with a stand-in for Azure's sandbox service that keeps every request it receives, the sandbox it is
// asked to make and the secrets of the group, so a test can search all of it for what must never be there.

const projectName = Schema.decodeSync(ProjectName);
const secretStore = "https://acme-store.vault.azure.net/";
const sandboxGroup =
    "/subscriptions/0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b/resourceGroups/rg-acme/providers/Microsoft.App/sandboxGroups/sg-acme";
const installationToken = "ghs_test_installation_token";
const installationBasic = `Basic ${btoa(`x-access-token:${installationToken}`)}`;
const modelKey = "sk-model-secret-value";
const ticketKey = "tickets-secret-value";
const firstRun = "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a01";
const secondRun = "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a02";
const repository = "acme/shop";
const placement: RunPlacement = { diskImage: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a77" };

const model = KeyedHost.make({
    host: "models.example.com",
    path: "/v1/messages",
    methods: ["POST"],
    header: "Authorization",
    prefix: "Bearer ",
    key: "model-credentials",
});
const tickets = KeyedHost.make({
    host: "tickets.example.com",
    path: "/v2/tickets",
    methods: ["GET"],
    header: "X-Api-Key",
    key: "integration-key",
    name: "tickets",
});

/** Azure's sandbox service as a stand-in: it keeps the sandboxes and the secrets of the group, and every request. */
const azure = () => {
    const service = standInService();
    return { ...service, door: azureSandboxesFrom(Option.none(), () => service.http) };
};

const AuditLogIgnoring = Layer.succeed(AuditLogRepository, {
    record: () => Effect.void,
    list: () => Effect.succeed([]),
    count: () => Effect.succeed(0),
    ageOfLatest: () => Effect.succeed(Option.none()),
});

const { vault } = makeInMemoryVault();
const VaultsInMemory = Layer.succeed(VaultsAt, VaultsAt.of({ open: () => Effect.succeed(vault) }));

const Storage = Layer.mergeAll(ProjectRepositoryDb, CloudResourceRepositoryDb, OrganizationConfigurationsDb).pipe(
    Layer.provide(AuditLogIgnoring),
    Layer.provideMerge(DbTest),
);

const Services = (codeHost: TestCodeHost, door: Layer.Layer<SandboxesAt>) =>
    Layer.mergeAll(Storage, AuditLogIgnoring, VaultsInMemory, CodeHosts.layerFor({ baseUrl: codeHost.url }), door);
type Services = Layer.Success<ReturnType<typeof Services>>;

let host: TestCodeHost;
let service: ReturnType<typeof azure>;
let world: ManagedRuntime.ManagedRuntime<Services, unknown>;
const runIn = <A, E>(effect: Effect.Effect<A, E, Services>) => world.runPromise(effect);

beforeAll(async () => {
    host = startTestCodeHost();
    service = azure();
    world = ManagedRuntime.make(Services(host, service.door));
    await world.context();
}, 60_000);
afterAll(async () => {
    await host.stop();
    await world.dispose();
});

/** An organization of its own with a prepared secret store and sandbox group, and a project holding the App's key. */
const setUp = () =>
    runIn(
        Effect.gen(function* () {
            const organization = yield* newOrganization;
            const asOrganization = Effect.provideService(OrganizationRepository, organization);
            const resources = yield* CloudResourceRepository;
            yield* resources.record({ kind: "secret store", address: secretStore }).pipe(asOrganization);
            yield* resources.record({ kind: "sandbox group", address: sandboxGroup }).pipe(asOrganization);
            const projects = yield* ProjectRepository;
            const project = yield* projects.create(projectName("Shop")).pipe(asOrganization);
            yield* projects
                .keepCodeHostIds(project.id, {
                    appId: yield* Schema.decodeEffect(CodeHostAppId)(host.appId),
                    installationId: yield* Schema.decodeEffect(CodeHostInstallationId)(host.installation),
                })
                .pipe(asOrganization);
            yield* saveKey(organization.id, project.id, Redacted.make(host.privateKey));
            yield* vault.put(
                SecretRef.make({ project: project.id, kind: "model-credentials" }),
                Redacted.make(modelKey),
            );
            yield* saveIntegrationKey(organization.id, project.id, "tickets", Redacted.make(ticketKey));
            return { organization: organization.id, project: project.id };
        }),
    );

const fresh = () => {
    service.requests.length = 0;
    service.commands.length = 0;
    service.sandboxes.clear();
    service.secrets.clear();
};

/** Everything the sandbox service was sent, apart from the bodies that put a secret into the group. */
const sentApartFromSecrets = () =>
    JSON.stringify(
        service.requests.filter((request) => !(request.method === "PUT" && request.url.includes("/secrets/"))),
    );
/** The git clones the sandbox was told to run, in order. */
const cloneCommands = () =>
    service.commands.filter((command) => command.startsWith("'env' 'GIT_TERMINAL_PROMPT=0' 'git' 'clone'"));
/** What each sandbox was asked with, in the order they were asked for. */
const asks = () =>
    service.requests
        .filter((request) => request.method === "POST" && request.url.includes("/sandboxes?"))
        .map((request) => request.body as CreateBody);
/** The rules of every sandbox asked for. */
const rulesOf = () => asks().flatMap((asked) => asked.egressPolicy.rules);
/** The header a rule sets and the secret it sets it from. */
const headerOf = (rule: CreateBody["egressPolicy"]["rules"][number] | undefined) => {
    const [header] = rule?.action.headers ?? [];
    return { name: header?.name, secret: header?.valueRef.secretRef.secretId };
};

describe("a Run's repository and keys in its sandbox", () => {
    it("makes a Run's sandbox in one creating call with open outbound traffic and a header rule for GitHub and for the model host, and clones its repository", async () => {
        const { organization, project } = await setUp();
        fresh();

        const exit = await runIn(
            Effect.exit(
                withRunClone(organization, project, firstRun, [repository], placement, [model], () => Effect.void),
            ),
        );

        expect(exit._tag).toBe("Success");
        expect(asks()).toHaveLength(1);
        const [policy] = asks().map((asked) => asked.egressPolicy);
        expect(policy?.defaultAction).toBe("Allow");
        for (const host of ["github.com", model.host]) {
            expect(policy?.rules.find((rule) => rule.match.host === host)?.action.headers).toHaveLength(1);
        }
        expect(cloneCommands()).toHaveLength(1);
    });

    it("clones the repository with an address that holds no token, and no request or command to the sandbox holds one", async () => {
        const { organization, project } = await setUp();
        fresh();

        await runIn(
            withRunClone(organization, project, firstRun, [repository], placement, [model, tickets], () => Effect.void),
        );

        const [clone] = cloneCommands();
        expect(clone).toContain("'https://github.com/acme/shop.git'");
        for (const sent of [sentApartFromSecrets(), JSON.stringify(service.commands)]) {
            expect(sent).not.toContain(installationToken);
            expect(sent).not.toContain(btoa(`x-access-token:${installationToken}`));
        }
    });

    it("holds the clone token as the Basic header value GitHub accepts over HTTPS, in a secret the GitHub rule names", async () => {
        const { organization, project } = await setUp();
        fresh();
        let during: [string, string][] = [];

        await runIn(
            withRunClone(organization, project, firstRun, [repository], placement, [], () =>
                Effect.sync(() => void (during = [...service.secrets.entries()])),
            ),
        );

        const secret = headerOf(rulesOf().find((rule) => rule.match.host === "github.com"));
        expect(secret.name).toBe("Authorization");
        expect(during.find(([name]) => name === secret.secret)?.[1]).toBe(installationBasic);
    });

    it("lets each of two Runs of one customer at once use its own secret and its own rule, never the other's", async () => {
        const { organization, project } = await setUp();
        fresh();
        const first = Effect.runSync(Deferred.make<undefined>());
        const second = Effect.runSync(Deferred.make<undefined>());
        const both: string[][] = [];
        const meet = (mine: Deferred.Deferred<undefined>, theirs: Deferred.Deferred<undefined>) =>
            Deferred.succeed(mine, undefined).pipe(
                Effect.andThen(Deferred.await(theirs)),
                Effect.andThen(Effect.sync(() => void both.push([...service.secrets.keys()]))),
            );

        await runIn(
            Effect.gen(function* () {
                const one = yield* Effect.forkChild(
                    withRunClone(organization, project, firstRun, [repository], placement, [tickets], () =>
                        meet(first, second),
                    ),
                );
                const other = yield* Effect.forkChild(
                    withRunClone(organization, project, secondRun, [repository], placement, [tickets], () =>
                        meet(second, first),
                    ),
                );
                yield* Fiber.join(one);
                yield* Fiber.join(other);
            }),
        );

        expect(both).toHaveLength(2);
        expect(both[0]?.filter((name) => name.startsWith(firstRun))).toHaveLength(2);
        expect(both[0]?.filter((name) => name.startsWith(secondRun))).toHaveLength(2);
        const names = asks().map((asked) =>
            asked.egressPolicy.rules.flatMap((rule) =>
                (rule.action.headers ?? []).map((header) => header.valueRef.secretRef.secretId),
            ),
        );
        expect(names).toHaveLength(2);
        expect(names.every((own) => new Set(own).size === 2)).toBe(true);
        expect(names[0]?.some((name) => names[1]?.includes(name) === true)).toBe(false);
        expect(names.map((own) => own.every((name) => name.startsWith(firstRun)))).toContain(true);
        expect(names.map((own) => own.every((name) => name.startsWith(secondRun)))).toContain(true);
    });

    it("never carries the GitHub App's private key to the sandbox service", async () => {
        const { organization, project } = await setUp();
        fresh();

        await runIn(
            withRunClone(organization, project, firstRun, [repository], placement, [model, tickets], () => Effect.void),
        );

        const body = host.privateKey.split("\n").filter((line) => line.length > 20 && !line.startsWith("-----"));
        expect(body.length).toBeGreaterThan(0);
        const everything = JSON.stringify(service.requests) + JSON.stringify(service.commands);
        for (const line of body) {
            expect(everything).not.toContain(line);
        }
    });

    it("adds a header on GitHub's two clone paths and each path the customer's keys name, and on no other host", async () => {
        const { organization, project } = await setUp();
        fresh();

        await runIn(
            withRunClone(organization, project, firstRun, [repository], placement, [model, tickets], () => Effect.void),
        );
        const hosts = rulesOf().map((rule) => rule.match.host);

        expect(hosts.toSorted()).toEqual(["github.com", "github.com", model.host, tickets.host].toSorted());
    });

    it("lets the sandbox reach GitHub only for git's two reads of the Run's repository, and no write credential is minted", async () => {
        const { organization, project } = await setUp();
        fresh();

        await runIn(withRunClone(organization, project, firstRun, [repository], placement, [], () => Effect.void));
        const gitHub = rulesOf().filter((rule) => rule.match.host === "github.com");

        expect(gitHub.map((rule) => [rule.match.path, rule.match.methods])).toEqual([
            ["/acme/shop.git/info/refs", ["GET"]],
            ["/acme/shop.git/git-upload-pack", ["POST"]],
        ]);
        expect(host.requests().filter((seen) => seen.path.includes("/access_tokens"))).not.toHaveLength(0);
        expect(
            host.requests().filter((seen) => seen.method !== "GET" && !seen.path.includes("/access_tokens")),
        ).toEqual([]);
    });

    it("hands the model key and an integration key over as the value of the header of their own host, never to the sandbox", async () => {
        const { organization, project } = await setUp();
        fresh();
        let during = new Map<string, string>();

        await runIn(
            withRunClone(organization, project, firstRun, [repository], placement, [model, tickets], () =>
                Effect.sync(() => void (during = new Map(service.secrets))),
            ),
        );

        const rules = rulesOf();
        const valueFor = (host: string) =>
            during.get(headerOf(rules.find((rule) => rule.match.host === host)).secret ?? "");
        expect(valueFor(model.host)).toBe(`Bearer ${modelKey}`);
        expect(valueFor(tickets.host)).toBe(ticketKey);
        const sent = sentApartFromSecrets() + JSON.stringify(service.commands);
        expect(sent).not.toContain(modelKey);
        expect(sent).not.toContain(ticketKey);
    });

    it("leaves the sandbox and the Run's secrets in the group when the Run ends, fails or is interrupted", async () => {
        const { organization, project } = await setUp();
        fresh();
        const started = Effect.runSync(Deferred.make<undefined>());

        await runIn(
            withRunClone(organization, project, firstRun, [repository], placement, [tickets], () =>
                Effect.fail("the Run failed"),
            ).pipe(Effect.ignore),
        );
        await runIn(
            Effect.gen(function* () {
                const fiber = yield* Effect.forkChild(
                    withRunClone(organization, project, secondRun, [repository], placement, [tickets], () =>
                        Deferred.succeed(started, undefined).pipe(Effect.andThen(Effect.never)),
                    ),
                );
                yield* Deferred.await(started);
                yield* Fiber.interrupt(fiber);
            }),
        );

        expect(service.sandboxes.size).toBe(2);
        expect([...service.secrets.keys()].toSorted()).toEqual(
            [`${firstRun}-clone`, `${firstRun}-key-0`, `${secondRun}-clone`, `${secondRun}-key-0`].toSorted(),
        );
    });

    it("leaves none of the Run's secrets in the group when its sandbox cannot be made", async () => {
        const { organization, project } = await setUp();
        fresh();

        const exit = await runIn(
            Effect.exit(
                withRunClone(
                    organization,
                    project,
                    firstRun,
                    [repository],
                    { diskImage: "not an image id" },
                    [model, tickets],
                    () => Effect.void,
                ),
            ),
        );

        expect(exit._tag).toBe("Failure");
        expect(service.sandboxes.size).toBe(0);
        expect(service.secrets.size).toBe(0);
    });

    it("refuses a key for a host that already has a rule, before any token is minted or any secret kept", async () => {
        const { organization, project } = await setUp();
        fresh();
        const onGitHub = KeyedHost.make({
            host: "github.com",
            path: "/api/v3/issues",
            methods: ["GET"],
            header: "X-Api-Key",
            key: "integration-key",
            name: "tickets",
        });

        const exit = await runIn(
            Effect.exit(
                withRunClone(organization, project, firstRun, [repository], placement, [onGitHub], () => Effect.void),
            ),
        );

        expect(exit._tag).toBe("Failure");
        expect(service.requests).toEqual([]);
    });
});

describe("an integration key saved for a project", () => {
    it("is kept as a secret of its own kind and name, apart from the project's code host key", async () => {
        const { organization, project } = await setUp();

        const kept = await runIn(
            Effect.gen(function* () {
                yield* saveIntegrationKey(organization, project, "billing-api", Redacted.make("billing-value"));
                const own = yield* vault.get(SecretRef.make({ project, kind: "integration-key", name: "billing-api" }));
                const other = yield* vault.get(SecretRef.make({ project, kind: "integration-key", name: "tickets" }));
                const appKey = yield* vault.get(SecretRef.make({ project, kind: "code-host-key" }));
                return [Redacted.value(own), Redacted.value(other), Redacted.value(appKey)];
            }),
        );

        expect(kept).toEqual(["billing-value", ticketKey, host.privateKey]);
    });
});
