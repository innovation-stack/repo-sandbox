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
import { RepositoryNotCloned, WorkspaceNotLaidOut } from "@repo-sandbox/domain/sandbox/errors";
import { KeyedHost } from "@repo-sandbox/domain/sandbox/operations";
import { makeInMemorySandboxes } from "@repo-sandbox/sandbox/testing/in-memory-sandboxes";
import { makeInMemoryVault } from "@repo-sandbox/vault/in-memory-vault";
import { SecretRef } from "@repo-sandbox/vault/vault";
import { VaultsAt } from "@repo-sandbox/vault/vaults-at";
import { Effect, Layer, ManagedRuntime, Redacted, Schema } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { saveKey } from "../src/features/broker/operations";
import { withRunClone, type RunPlacement } from "../src/features/broker/sandbox";

// A run's sandbox prepared by the broker over a sandbox provider and a secret-store provider that are no cloud's: the
// real database, the steerable test code host, the in-memory vault and an in-memory sandbox provider.

const projectName = Schema.decodeSync(ProjectName);
const secretStore = "in-memory://acme-store";
const sandboxGroup = "in-memory://sg-acme";
const run = "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a01";
const modelKey = "sk-model-secret-value";
const placement: RunPlacement = { diskImage: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a77" };
const repositories: [string, ...string[]] = ["acme/shop", "acme/docs-01"];
const model = KeyedHost.make({
    host: "models.example.com",
    path: "/v1/messages",
    methods: ["POST"],
    header: "Authorization",
    prefix: "Bearer ",
    key: "model-credentials",
});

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

/** What the in-memory provider's shell answers: nothing fails unless a test makes the layout or git end with a code. */
let answering: (command: readonly string[]) => { exitCode: number; stdout: string; stderr: string } = () => ({
    exitCode: 0,
    stdout: "",
    stderr: "",
});
const provider = makeInMemorySandboxes((command) => answering(command));
const Services = (codeHostUrl: string) =>
    Layer.mergeAll(
        Storage,
        AuditLogIgnoring,
        VaultsInMemory,
        CodeHosts.layerFor({ baseUrl: codeHostUrl }),
        provider.layer,
    );
type Services = Layer.Success<ReturnType<typeof Services>>;

let host: TestCodeHost;
let world: ManagedRuntime.ManagedRuntime<Services, unknown>;
const runIn = <A, E>(effect: Effect.Effect<A, E, Services>) => world.runPromise(effect);

beforeAll(async () => {
    host = startTestCodeHost();
    world = ManagedRuntime.make(Services(host.url));
    await world.context();
}, 60_000);
afterAll(async () => {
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
            yield* vault.put(
                SecretRef.make({ project: project.id, kind: "model-credentials" }),
                Redacted.make(modelKey),
            );
            return { organization: organization.id, project: project.id };
        }),
    );

const fresh = () => {
    answering = () => ({ exitCode: 0, stdout: "", stderr: "" });
    provider.sandboxes.clear();
    provider.secrets.clear();
    provider.files.clear();
    provider.commands.length = 0;
};
const isClone = (command: readonly string[]) => command.includes("clone");
const cloneCommands = () => provider.commands.filter(isClone);

describe("a Run's sandbox prepared over a sandbox provider and a secret-store provider that are not Azure's", () => {
    it("makes the sandbox in one creating call, lays the workspace out before it clones, and clones each repository into its own folder", async () => {
        const { organization, project } = await setUp();
        fresh();

        await runIn(withRunClone(organization, project, run, repositories, placement, [model], () => Effect.void));

        expect(provider.sandboxes.size).toBe(1);
        const workspace = `${organization}-${project}-${run}`;
        const [layout] = provider.commands;
        expect(layout?.join(" ")).toContain(workspace);
        expect(layout?.join(" ")).toContain(".agents/skills");
        const clones = cloneCommands();
        expect(clones).toHaveLength(2);
        expect(provider.commands.indexOf(clones[0] ?? [])).toBeGreaterThan(0);
        expect(clones.map((command) => command.at(-1))).toEqual([
            `/work/${workspace}/shop`,
            `/work/${workspace}/docs-01`,
        ]);
        expect(clones.map((command) => command.at(-2))).toEqual([
            "https://github.com/acme/shop.git",
            "https://github.com/acme/docs-01.git",
        ]);
    });

    it("keeps the clone token and the model key in the provider as the headers its rules name, and never hands one to the sandbox", async () => {
        const { organization, project } = await setUp();
        fresh();
        let during = new Map<string, string>();

        await runIn(
            withRunClone(organization, project, run, repositories, placement, [model], () =>
                Effect.sync(
                    () =>
                        void (during = new Map(
                            [...provider.secrets.entries()].map(([name, value]) => [name, Redacted.value(value)]),
                        )),
                ),
            ),
        );

        const [kept] = [...provider.sandboxes.values()];
        const hosts = kept?.asked.sandbox.hosts ?? [];
        const valueFor = (name: string) =>
            during.get(hosts.find((allowed) => allowed.host === name)?.header.secret ?? "");
        expect(valueFor(model.host)).toBe(`Bearer ${modelKey}`);
        expect(valueFor("github.com")).toMatch(/^Basic /);
        const sent = JSON.stringify(provider.commands) + JSON.stringify(kept?.asked);
        for (const value of during.values()) {
            expect(sent).not.toContain(value);
        }
    });

    it("lets the sandbox reach GitHub, with the credential, only for the two reads of each of the run's repositories", async () => {
        const { organization, project } = await setUp();
        fresh();

        await runIn(withRunClone(organization, project, run, repositories, placement, [], () => Effect.void));

        const [kept] = [...provider.sandboxes.values()];
        expect(
            (kept?.asked.sandbox.hosts ?? [])
                .filter((allowed) => allowed.host === "github.com")
                .map((allowed) => [allowed.path, allowed.methods])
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

    it("stops with the reason `workspace failed` and a named cause when the layout fails, cloning nothing", async () => {
        const { organization, project } = await setUp();
        fresh();
        answering = (command) => ({ exitCode: isClone(command) ? 0 : 11, stdout: "", stderr: "" });

        const error = await runIn(
            Effect.flip(withRunClone(organization, project, run, repositories, placement, [], () => Effect.void)),
        );

        expect(error).toBeInstanceOf(WorkspaceNotLaidOut);
        expect((error as WorkspaceNotLaidOut).reason).toBe("workspace failed");
        expect((error as WorkspaceNotLaidOut).fault).toBe("skill missing");
        expect(cloneCommands()).toEqual([]);
    });

    it("stops with the reason `clone failed` and a named cause when a clone fails", async () => {
        const { organization, project } = await setUp();
        fresh();
        answering = (command) => ({ exitCode: isClone(command) ? 128 : 0, stdout: "", stderr: "" });

        const error = await runIn(
            Effect.flip(withRunClone(organization, project, run, repositories, placement, [], () => Effect.void)),
        );

        expect(error).toBeInstanceOf(RepositoryNotCloned);
        expect((error as RepositoryNotCloned).reason).toBe("clone failed");
        expect((error as RepositoryNotCloned).fault).toBe("git failed");
    });

    it("leaves the sandbox and the Run's secrets with the provider when the Run fails", async () => {
        const { organization, project } = await setUp();
        fresh();

        await runIn(
            withRunClone(organization, project, run, repositories, placement, [model], () =>
                Effect.fail("the Run failed"),
            ).pipe(Effect.ignore),
        );

        expect(provider.sandboxes.size).toBe(1);
        expect([...provider.secrets.keys()].toSorted()).toEqual([`${run}-clone`, `${run}-key-0`]);
    });
});
