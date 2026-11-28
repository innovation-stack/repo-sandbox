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
import { azureSandboxesFrom } from "@repo-sandbox/sandbox/azure-sandboxes";
import { standInService, type CreateBody } from "@repo-sandbox/sandbox/testing/stand-in-service";
import { makeInMemoryVault } from "@repo-sandbox/vault/in-memory-vault";
import { SecretRef } from "@repo-sandbox/vault/vault";
import { VaultsAt } from "@repo-sandbox/vault/vaults-at";
import { ConfigProvider, Effect, Layer, ManagedRuntime, Option, Redacted, Schema } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { saveKey } from "../src/features/broker/operations";
import { withRunClone, type RunPlacement } from "../src/features/broker/sandbox";
import { modelHost } from "../src/features/broker/settings";

// A Run's sandbox with the application's model rule: the real database, the in-memory vault standing for the
// application vault, the steerable test code host and a stand-in for Azure's sandbox service that keeps every request.

const projectName = Schema.decodeSync(ProjectName);
const secretStore = "https://acme-store.vault.azure.net/";
const sandboxGroup =
    "/subscriptions/0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b/resourceGroups/rg-acme/providers/Microsoft.App/sandboxGroups/sg-acme";
const applicationModelKey = "sk-application-model-secret";
const run = "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a01";
const placement: RunPlacement = { diskImage: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a77" };

const settings = {
    APPLICATION_VAULT_ADDRESS: "https://kv-app-test.vault.azure.net/",
    MODEL_PROVIDER: "azure",
    MODEL_ID: "a-deployment",
    MODEL_ENDPOINT: "https://models.example.com/openai/v1",
    MODEL_PATH: "/responses",
    MODEL_KEY_HEADER: "api-key",
};
const settingsGiven = (given: Record<string, string>) => ConfigProvider.layer(ConfigProvider.fromEnv({ env: given }));

const service = standInService();
const { vault } = makeInMemoryVault();
const AuditLogIgnoring = Layer.succeed(AuditLogRepository, {
    record: () => Effect.void,
    list: () => Effect.succeed([]),
    count: () => Effect.succeed(0),
    ageOfLatest: () => Effect.succeed(Option.none()),
});
const Storage = Layer.mergeAll(ProjectRepositoryDb, CloudResourceRepositoryDb, OrganizationConfigurationsDb).pipe(
    Layer.provide(AuditLogIgnoring),
    Layer.provideMerge(DbTest),
);

let host: TestCodeHost;
const Services = (codeHost: TestCodeHost) =>
    Layer.mergeAll(
        Storage,
        AuditLogIgnoring,
        Layer.succeed(VaultsAt, VaultsAt.of({ open: () => Effect.succeed(vault) })),
        CodeHosts.layerFor({ baseUrl: codeHost.url }),
        azureSandboxesFrom(Option.none(), () => service.http),
    );
type Services = Layer.Success<ReturnType<typeof Services>>;
let world: ManagedRuntime.ManagedRuntime<Services, unknown>;
const runIn = <A, E>(effect: Effect.Effect<A, E, Services>) => world.runPromise(effect);

beforeAll(async () => {
    host = startTestCodeHost();
    world = ManagedRuntime.make(Services(host));
    await world.context();
    await Effect.runPromise(
        vault.put(SecretRef.make({ kind: "application-model-key" }), Redacted.make(applicationModelKey)),
    );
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
            return { organization: organization.id, project: project.id };
        }),
    );

const fresh = () => {
    service.requests.length = 0;
    service.commands.length = 0;
    service.sandboxes.clear();
    service.secrets.clear();
};
const asks = () =>
    service.requests
        .filter((request) => request.method === "POST" && request.url.includes("/sandboxes?"))
        .map((request) => request.body as CreateBody);

/** A Run's sandbox made with the model's rule from the settings given; what its secrets held while the Run's work ran. */
const sandboxMadeWith = async (given: Record<string, string>) => {
    const { organization, project } = await setUp();
    fresh();
    let during = new Map<string, string>();
    await runIn(
        Effect.gen(function* () {
            const keyed = yield* modelHost;
            yield* withRunClone(organization, project, run, ["acme/shop"], placement, [keyed], () =>
                Effect.sync(() => void (during = new Map(service.secrets))),
            );
        }).pipe(Effect.provide(settingsGiven(given))),
    );
    const rule = asks()
        .flatMap((asked) => asked.egressPolicy.rules)
        .find((each) => each.match.host !== "github.com");
    const [header] = rule?.action.headers ?? [];
    return { rule, header, valueOf: (secret: string | undefined) => during.get(secret ?? "") };
};

describe("a Run's sandbox with the model setting", () => {
    it("has a rule that adds the application vault's key on the endpoint and path the setting names, and holds no key", async () => {
        const { rule, header, valueOf } = await sandboxMadeWith(settings);

        expect(rule?.match).toMatchObject({
            host: "models.example.com",
            path: "/openai/v1/responses",
            methods: ["POST"],
        });
        expect(header?.name).toBe("api-key");
        expect(valueOf(header?.valueRef.secretRef.secretId)).toBe(applicationModelKey);
        const sent = JSON.stringify(
            service.requests.filter((request) => !(request.method === "PUT" && request.url.includes("/secrets/"))),
        );
        expect(sent + JSON.stringify(service.commands)).not.toContain(applicationModelKey);
        expect(JSON.stringify(asks())).not.toContain(applicationModelKey);
    });

    it("puts the key after the prefix the setting names, and follows the endpoint it names", async () => {
        const { rule, header, valueOf } = await sandboxMadeWith({
            ...settings,
            MODEL_ENDPOINT: "https://other.example.org/v2",
            MODEL_KEY_HEADER: "Authorization",
            MODEL_KEY_PREFIX: "Bearer ",
        });

        expect(rule?.match.host).toBe("other.example.org");
        expect(rule?.match.path).toBe("/v2/responses");
        expect(header?.name).toBe("Authorization");
        expect(valueOf(header?.valueRef.secretRef.secretId)).toBe(`Bearer ${applicationModelKey}`);
    });
});
