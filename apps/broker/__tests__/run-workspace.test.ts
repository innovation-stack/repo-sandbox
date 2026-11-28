import { startTestCodeHost, type TestCodeHost } from "@repo-sandbox/code-host/testing/steerable";
import { CodeHosts } from "@repo-sandbox/code-host/code-hosts";
import { CloudResourceRepositoryDb, OrganizationConfigurationsDb } from "@repo-sandbox/db/organization/repository";
import { ProjectRepositoryDb } from "@repo-sandbox/db/project/repository";
import { DbTest, newOrganization } from "@repo-sandbox/db/testing";
import { AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import type { OrganizationId } from "@repo-sandbox/domain/organization/model";
import { CodeHostAppId, CodeHostInstallationId } from "@repo-sandbox/domain/code-host/model";
import { CloudResourceRepository, OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import type { ProjectId } from "@repo-sandbox/domain/project/model";
import { ProjectName } from "@repo-sandbox/domain/project/model";
import { ProjectRepository } from "@repo-sandbox/domain/project/ports";
import { RepositoryNotCloned, WorkspaceNotLaidOut } from "@repo-sandbox/domain/sandbox/errors";
import { azureSandboxesFrom } from "@repo-sandbox/sandbox/azure-sandboxes";
import { standInService, type CommandAnswer, type CreateBody } from "@repo-sandbox/sandbox/testing/stand-in-service";
import { makeInMemoryVault } from "@repo-sandbox/vault/in-memory-vault";
import { VaultsAt } from "@repo-sandbox/vault/vaults-at";
import { Effect, Layer, ManagedRuntime, Option, Redacted, Schema } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { saveKey } from "../src/features/broker/operations";
import { withRunClone, type RunPlacement } from "../src/features/broker/sandbox";

// A run's sandbox prepared by the broker: the real database, the in-memory vault, the steerable test code host reached
// through a recording proxy, and a stand-in for Azure's sandbox service that keeps every command and secret it receives.

const projectName = Schema.decodeSync(ProjectName);
const secretStore = "https://acme-store.vault.azure.net/";
const sandboxGroup =
    "/subscriptions/0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b/resourceGroups/rg-acme/providers/Microsoft.App/sandboxGroups/sg-acme";
const run = "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a01";
const placement: RunPlacement = { diskImage: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a77" };
const repositories: [string, ...string[]] = ["acme/shop", "acme/docs-01"];

/** What the stand-in's shell answers: nothing fails unless a test makes the layout or git end with a code. */
let answering: (command: string) => CommandAnswer = () => ({ exitCode: 0, stdout: "", stderr: "" });
const service = standInService((command) => answering(command));
const door = azureSandboxesFrom(Option.none(), () => service.http);

const AuditLogIgnoring = Layer.succeed(AuditLogRepository, {
    record: () => Effect.void,
    list: () => Effect.succeed([]),
    count: () => Effect.succeed(0),
    ageOfLatest: () => Effect.succeedNone,
});
const { vault } = makeInMemoryVault();
const VaultsInMemory = Layer.succeed(VaultsAt, VaultsAt.of({ open: () => Effect.succeed(vault) }));
const Storage = Layer.mergeAll(ProjectRepositoryDb, CloudResourceRepositoryDb, OrganizationConfigurationsDb).pipe(
    Layer.provide(AuditLogIgnoring),
    Layer.provideMerge(DbTest),
);
const Services = (codeHostUrl: string) =>
    Layer.mergeAll(Storage, AuditLogIgnoring, VaultsInMemory, CodeHosts.layerFor({ baseUrl: codeHostUrl }), door);
type Services = Layer.Success<ReturnType<typeof Services>>;

type Forwarded = { readonly method: string; readonly path: string; readonly body: string };
let host: TestCodeHost;
let proxy: ReturnType<typeof Bun.serve>;
const forwarded: Forwarded[] = [];
let world: ManagedRuntime.ManagedRuntime<Services, unknown>;
const runIn = <A, E>(effect: Effect.Effect<A, E, Services>) => world.runPromise(effect);

beforeAll(async () => {
    host = startTestCodeHost();
    proxy = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        async fetch(request) {
            const url = new URL(request.url);
            const body = await request.text();
            forwarded.push({ method: request.method, path: url.pathname, body });
            return fetch(`${host.url}${url.pathname}${url.search}`, {
                method: request.method,
                headers: request.headers,
                body: body === "" ? undefined : body,
            });
        },
    });
    world = ManagedRuntime.make(Services(`http://127.0.0.1:${String(proxy.port)}`));
    await world.context();
}, 60_000);
afterAll(async () => {
    await proxy.stop(true);
    await host.stop();
    await world.dispose();
});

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
            return { organization: organization.id, project: project.id };
        }),
    );

const fresh = () => {
    answering = () => ({ exitCode: 0, stdout: "", stderr: "" });
    forwarded.length = 0;
    service.requests.length = 0;
    service.commands.length = 0;
    service.sandboxes.clear();
    service.secrets.clear();
};

const cloneCommands = () => service.commands.filter((command) => command.includes("'git' 'clone'"));
const isGit = (command: string) => command.includes("'git' 'clone'");
const rules = () =>
    service.requests
        .filter((request) => request.method === "POST" && request.url.includes("/sandboxes?"))
        .flatMap((request) => (request.body as CreateBody).egressPolicy.rules);
const gitHubRules = () => rules().filter((rule) => rule.match.host === "github.com");
const prepare = (ids: { organization: typeof OrganizationId.Type; project: typeof ProjectId.Type }) =>
    withRunClone(ids.organization, ids.project, run, repositories, placement, [], () => Effect.void);

describe("a Run's sandbox prepared with its repositories", () => {
    it("lays the workspace out, named from the ids, before it clones, and clones each repository into its own folder inside it", async () => {
        const ids = await setUp();
        fresh();

        await runIn(prepare(ids));

        const workspace = `${ids.organization}-${ids.project}-${run}`;
        const [layout] = service.commands;
        expect(layout).toContain(workspace);
        expect(layout).toContain(".agents/skills");
        const clones = cloneCommands();
        expect(clones).toHaveLength(2);
        expect(service.commands.indexOf(clones[0] ?? "")).toBeGreaterThan(0);
        const folders = clones.map((command) => /'([^']*)'$/.exec(command)?.[1] ?? "");
        expect(folders).toEqual([`/work/${workspace}/shop`, `/work/${workspace}/docs-01`]);
        expect(clones[0]).toContain("acme/shop.git");
        expect(clones[1]).toContain("acme/docs-01.git");
    });

    it("clones with one credential that is read-only and names exactly the run's repositories, which the sandbox never holds", async () => {
        const ids = await setUp();
        fresh();

        await runIn(prepare(ids));

        const minted = forwarded.filter((seen) => seen.path.endsWith("/access_tokens"));
        expect(minted).toHaveLength(1);
        const asked = JSON.parse(minted[0]?.body ?? "{}") as {
            repositories?: string[];
            permissions?: Record<string, string>;
        };
        expect(asked.repositories?.toSorted()).toEqual(["docs-01", "shop"]);
        expect(Object.keys(asked.permissions ?? {}).length).toBeGreaterThan(0);
        expect(Object.values(asked.permissions ?? {}).every((level) => level === "read")).toBe(true);
        expect(forwarded.filter((seen) => seen.method !== "GET" && !seen.path.endsWith("/access_tokens"))).toEqual([]);
        const sent =
            JSON.stringify(service.commands) +
            JSON.stringify(service.requests.filter((request) => !request.url.includes("/secrets/")));
        expect(service.secrets.size).toBeGreaterThan(0);
        for (const value of service.secrets.values()) {
            expect(sent).not.toContain(value);
        }
        const clone = [...service.secrets.keys()].filter((name) => name.endsWith("-clone"));
        expect(clone).toHaveLength(1);
    });

    it("lets the sandbox reach GitHub, with the credential, only for the two reads of each of the run's repositories", async () => {
        const ids = await setUp();
        fresh();

        await runIn(prepare(ids));

        expect(
            gitHubRules()
                .map((rule) => [rule.match.path, rule.match.methods])
                .toSorted(),
        ).toEqual(
            [
                ["/acme/shop.git/info/refs", ["GET"]],
                ["/acme/shop.git/git-upload-pack", ["POST"]],
                ["/acme/docs-01.git/info/refs", ["GET"]],
                ["/acme/docs-01.git/git-upload-pack", ["POST"]],
            ].toSorted(),
        );
    });

    it("stops with an error carrying the reason `workspace failed` and a named cause when the layout fails, cloning nothing", async () => {
        const ids = await setUp();
        fresh();
        answering = (command) =>
            isGit(command) ? { exitCode: 0, stdout: "", stderr: "" } : { exitCode: 11, stdout: "", stderr: "" };

        const error = await runIn(Effect.flip(prepare(ids)));

        expect(error).toBeInstanceOf(WorkspaceNotLaidOut);
        expect((error as WorkspaceNotLaidOut).reason).toBe("workspace failed");
        expect((error as WorkspaceNotLaidOut).fault).toBe("skill missing");
        expect(cloneCommands()).toEqual([]);
    });

    it("stops with an error carrying the reason `clone failed` and a named cause when a clone fails", async () => {
        const ids = await setUp();
        fresh();
        answering = (command) => ({ exitCode: isGit(command) ? 128 : 0, stdout: "", stderr: "" });

        const error = await runIn(Effect.flip(prepare(ids)));

        expect(error).toBeInstanceOf(RepositoryNotCloned);
        expect((error as RepositoryNotCloned).reason).toBe("clone failed");
        expect((error as RepositoryNotCloned).fault).toBe("git failed");
    });
});
