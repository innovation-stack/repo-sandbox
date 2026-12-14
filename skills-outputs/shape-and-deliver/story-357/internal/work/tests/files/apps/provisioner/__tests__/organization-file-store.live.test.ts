import { fileStoreContainerIdOf, organizationFileStore } from "@repo-sandbox/azure/organization-file-store";
import { namesOf } from "@repo-sandbox/azure/resource-names";
import { storageBlobDataContributor } from "@repo-sandbox/azure/role-ids";
import { AuditLogRepositoryDb } from "@repo-sandbox/db/audit-log/repository";
import {
    CloudResourceRepositoryDb,
    OrganizationConfigurationsDb,
    OrganizationDirectoryDb,
} from "@repo-sandbox/db/organization/repository";
import { ProvisionerLockDb } from "@repo-sandbox/db/provisioner-lock";
import { DiskImagesDb, LatestReleaseDb } from "@repo-sandbox/db/release/repository";
import { DbTest } from "@repo-sandbox/db/testing";
import { OrganizationName, OrganizationSlug, Placement, type Organization } from "@repo-sandbox/domain/organization/model";
import {
    CloudResourceRepository,
    OrganizationConfigurations,
    OrganizationDirectory,
    OrganizationProvisioner,
    OrganizationRepository,
} from "@repo-sandbox/domain/organization/ports";
import { Config, Duration, Effect, Fiber, Layer, ManagedRuntime, Option, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeAzureProvider } from "../src/providers/azure/azure-provider";
import { makeAzureClients } from "../src/providers/azure/clients";
import { makeAzureDoor } from "../src/providers/azure/door";
import { behindServiceRolesCheck, checkedAsProvisioningFailure, makeServiceRolesCheck } from "../src/providers/azure/service-roles-check";
import { provision, type Limits } from "../src/provisioning";
import { azureProviderSettings } from "../src/settings";

// The live check of an organization's file store, against the real Azure of the subscription the installer ran in, signed
// in with `az login`. `bun run azure:live-check` runs it with every setting it needs, against the organization it
// prepared (its file store, rule, volume, role and connection are read back below) and a second organization this suite
// prepares and removes itself, so two organizations are compared. Each test reads what the cloud holds back from Azure
// itself, so it agrees with the provisioner only when Azure does. It never skips: a missing setting stops it, named.

const names = [
    "REPO_SANDBOX_LIVE_REGION",
    "AZURE_SUBSCRIPTION_ID",
    "AZURE_TENANT_ID",
    "AZURE_BROKER_ADDRESSES",
    "AZURE_BROKER_PRINCIPAL",
    "AZURE_ORCHESTRATOR_PRINCIPAL",
    "AZURE_SANDBOX_REGION_CORE_QUOTA",
    "REPO_SANDBOX_LIVE_ORGANIZATION",
    "REPO_SANDBOX_LIVE_SANDBOX_GROUP",
    "REPO_SANDBOX_LIVE_FILE_STORE",
    "REPO_SANDBOX_LIVE_DISK_IMAGE",
] as const;
const live = Effect.runSync(
    Config.all(Object.fromEntries(names.map((name) => [name, Config.option(Config.String(name))]))),
) as Record<(typeof names)[number], Option.Option<string>>;
// A live suite never skips: one missing a setting stops naming it, since a skipped test proves nothing.
const missing = names.filter((name) => Option.isNone(live[name]));
if (missing.length > 0) {
    throw new Error(
        `The live suite needs ${missing.join(", ")}: run it with \`bun run azure:live-check\`, which supplies every one`,
    );
}
const setting = (name: (typeof names)[number]) => Option.getOrElse(live[name], () => "");
const subscription = setting("AZURE_SUBSCRIPTION_ID");
const region = setting("REPO_SANDBOX_LIVE_REGION");
const alphaGroup = setting("REPO_SANDBOX_LIVE_SANDBOX_GROUP");
const alphaStore = setting("REPO_SANDBOX_LIVE_FILE_STORE");
const alphaOrganization = setting("REPO_SANDBOX_LIVE_ORGANIZATION");
const alphaImage = setting("REPO_SANDBOX_LIVE_DISK_IMAGE");

const management = "https://management.azure.com";
const dataPlaneAudience = "https://dynamicsessions.io";
const storageVersion = "2023-05-01";
const sandboxVersion = "2026-07-01";
const dataVersion = "2026-09-01-preview";
const roleVersion = "2022-04-01";

const tokens = new Map<string, { readonly token: string; readonly at: number }>();
/** A token for a resource from the developer's own `az login`, kept for ten minutes. */
const tokenFor = async (resource: string) => {
    const held = tokens.get(resource);
    if (held !== undefined && Date.now() - held.at < 600_000) {
        return held.token;
    }
    const asked = Bun.spawn(
        ["az", "account", "get-access-token", "--resource", resource, "--query", "accessToken", "-o", "tsv"],
        { stdout: "pipe", stderr: "ignore" },
    );
    const token = (await new Response(asked.stdout).text()).trim();
    tokens.set(resource, { token, at: Date.now() });
    return token;
};

/** What a service answers to a call: its status and its body, whatever it is. */
const call = async (resource: string, url: string, init?: { method?: string; body?: unknown }) => {
    const response = await fetch(url, {
        method: init?.method ?? "GET",
        headers: {
            authorization: `Bearer ${await tokenFor(resource)}`,
            ...(init?.body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(init?.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });
    const raw = await response.text();
    let body: unknown;
    try {
        body = raw === "" ? undefined : JSON.parse(raw);
    } catch {
        body = raw;
    }
    return { status: response.status, body };
};
const read = (id: string, apiVersion: string, init?: { method?: string; body?: unknown }) =>
    call(management, `${management}${id}?api-version=${apiVersion}`, init);

const at = (answer: unknown, ...path: readonly string[]): unknown =>
    path.reduce<unknown>(
        (found, key) =>
            typeof found === "object" && found !== null ? (found as Record<string, unknown>)[key] : undefined,
        answer,
    );
const listAt = (answer: unknown, ...path: readonly string[]): readonly unknown[] => {
    const found = at(answer, ...path);
    return Array.isArray(found) ? (found as unknown[]) : [];
};
const withoutEtags = (answer: unknown) => JSON.stringify(answer).replaceAll(/"etag":"[^"]*",?/g, "");
const sameId = (left: unknown, right: string) => typeof left === "string" && left.toLowerCase() === right.toLowerCase();

/** A sandbox group's data plane, as the group reports it, for the volume and sandbox routes. */
const dataPlaneOf = async (groupId: string) => {
    const group = await read(groupId, sandboxVersion);
    const path = groupId.replace("/providers/Microsoft.App/", "/");
    return { group: group.body, base: `${String(at(group.body, "properties", "managementEndpoint"))}${path}` };
};
const volumeOf = async (groupId: string, volume: string) => {
    const { base } = await dataPlaneOf(groupId);
    return call(dataPlaneAudience, `${base}/volumes/${volume}?api-version=${dataVersion}`);
};

/** The storage account's name, from the id the provisioner kept. */
const accountNameOf = (storeId: string) => storeId.slice(storeId.lastIndexOf("/") + 1);

/** The label every sandbox this suite makes carries, so the ones it leaves can be found. */
const testLabel = organizationFileStore.testLabel;

const runtime = ManagedRuntime.make(
    Layer.mergeAll(
        OrganizationDirectoryDb,
        CloudResourceRepositoryDb,
        OrganizationConfigurationsDb,
        ProvisionerLockDb,
        LatestReleaseDb,
        DiskImagesDb,
    ).pipe(Layer.provideMerge(AuditLogRepositoryDb), Layer.provideMerge(DbTest)),
);
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

type Provider = OrganizationProvisioner["Service"];
type Id = Organization["id"];

const unique = Date.now().toString(36);
const slug = Schema.decodeSync(OrganizationSlug)(`filestore-${unique}`);
const inScope = (id: Id) => Effect.provideService(OrganizationRepository, { id });
const keptOf = (id: Id) =>
    CloudResourceRepository.use((resources) => resources.list).pipe(
        inScope(id),
        Effect.map((resources) => resources.map(({ kind, address }) => ({ kind, address }))),
    );
const organizationCount = (id: Id) =>
    SqlClient.SqlClient.use(
        (sql) => sql<{ count: string }>`select count(*) as count from organizations where id = ${id}`,
    ).pipe(Effect.map((rows) => Number(rows[0]?.count)));

const limits: Limits = { preparation: Duration.minutes(40), removal: Duration.minutes(5) };
const pass = (provisioner: Provider) =>
    Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(provision(limits));
        return yield* Fiber.await(fiber);
    }).pipe(Effect.provideService(OrganizationProvisioner, provisioner));

/** The provisioner as the process builds it, over the real Azure clients and the real database. */
const providerOver = () =>
    runtime.runPromise(
        Effect.gen(function* () {
            const settings = yield* azureProviderSettings(subscription, "development");
            const configurations = yield* OrganizationConfigurations;
            const door = makeAzureDoor(makeAzureClients(subscription));
            const check = makeServiceRolesCheck(door, subscription);
            const made = makeAzureProvider(door, configurations, settings, checkedAsProvisioningFailure(check));
            return { door, provisioner: behindServiceRolesCheck(made.provisioner, check), bare: made.provisioner };
        }).pipe(Effect.orDie),
    );

describe("an organization's file store, live", () => {
    let provider: Awaited<ReturnType<typeof providerOver>>;
    let betaId!: Id;
    let betaStore = "";
    let betaGroup = "";
    let betaSubnet = "";
    let alphaSubnet = "";
    const alpha = { store: alphaStore, group: alphaGroup };

    beforeAll(async () => {
        provider = await providerOver();
        betaId = await runtime.runPromise(
            Effect.gen(function* () {
                const created = yield* OrganizationDirectory.use((directory) =>
                    directory.create({
                        name: Schema.decodeSync(OrganizationName)(`Filestore ${unique}`),
                        slug,
                        placement: new Placement({ cloud: "azure", region }),
                    }),
                );
                yield* pass(provider.provisioner);
                const kept = yield* keptOf(created.id);
                betaStore = kept.find((each) => each.kind === "file store")?.address ?? "";
                betaGroup = kept.find((each) => each.kind === "sandbox group")?.address ?? "";
                betaSubnet = kept.find((each) => each.kind === "organization network")?.address ?? "";
                const alphaKept = yield* keptOf(alphaOrganization as Id);
                // The first organization's subnet is the network kept for it, in the organization's own resource group.
                alphaSubnet = alphaKept.find((each) => each.kind === "organization network")?.address ?? "";
                return created.id;
            }).pipe(Effect.orDie),
        );
    }, 3_000_000);

    afterAll(async () => {
        if ((await runtime.runPromise(organizationCount(betaId).pipe(Effect.orDie))) === 0) {
            return;
        }
        await runtime
            .runPromise(
                Effect.gen(function* () {
                    yield* OrganizationDirectory.use((directory) => directory.startRemoval(slug));
                    for (let attempt = 0; attempt < 120; attempt += 1) {
                        yield* pass(provider.provisioner);
                        if ((yield* organizationCount(betaId)) === 0) {
                            return;
                        }
                        yield* Effect.sleep(Duration.seconds(20));
                    }
                }).pipe(Effect.orDie),
            )
            .catch(() => undefined);
    }, 3_000_000);

    it("gives a new organization a default-deny storage account with shared-key access off, its container with soft-delete and versioning, its subnet rule, its volume and its data role", async () => {
        expect(betaStore).not.toBe("");
        const account = await read(betaStore, storageVersion);
        expect(account.status).toBe(200);
        expect(at(account.body, "properties", "allowSharedKeyAccess")).toBe(false);
        expect(at(account.body, "properties", "networkAcls", "defaultAction")).toBe("Deny");
        const blobService = await read(`${betaStore}/blobServices/default`, storageVersion);
        expect(at(blobService.body, "properties", "isVersioningEnabled")).toBe(true);
        expect(at(blobService.body, "properties", "deleteRetentionPolicy", "enabled")).toBe(true);
        const container = fileStoreContainerIdOf(betaStore);
        expect((await read(container, storageVersion)).status).toBe(200);
        const organizationNames = await Effect.runPromise(namesOf(betaId));
        expect((await volumeOf(betaGroup, organizationNames.fileStoreVolume)).status).toBe(200);
        const group = await read(betaGroup, sandboxVersion);
        const principal = String(at(group.body, "identity", "principalId"));
        const assignments = await read(`${container}/providers/Microsoft.Authorization/roleAssignments`, roleVersion);
        const held = listAt(assignments.body, "value").map((each) => ({
            principal: at(each, "properties", "principalId"),
            role: at(each, "properties", "roleDefinitionId"),
        }));
        expect(held).toHaveLength(1);
        expect(held[0]?.principal).toBe(principal);
        expect(String(held[0]?.role).endsWith(storageBlobDataContributor.id)).toBe(true);
    }, 120_000);

    it("keeps each account's network rule to its own subnet and its volume to its own sandbox group, read back from the cloud", async () => {
        const alphaNames = await Effect.runPromise(namesOf(alphaOrganization));
        const betaNames = await Effect.runPromise(namesOf(betaId));
        expect(alphaSubnet).not.toBe("");
        const cases = [
            { store: alpha.store, subnet: alphaSubnet, group: alpha.group, own: alphaNames.fileStoreVolume, other: betaNames.fileStoreVolume },
            { store: betaStore, subnet: betaSubnet, group: betaGroup, own: betaNames.fileStoreVolume, other: alphaNames.fileStoreVolume },
        ];
        for (const found of cases) {
            const account = await read(found.store, storageVersion);
            const rules = listAt(account.body, "properties", "networkAcls", "virtualNetworkRules");
            expect(rules).toHaveLength(1);
            expect(sameId(at(rules[0], "id"), found.subnet)).toBe(true);
            expect((await volumeOf(found.group, found.own)).status).toBe(200);
            expect((await volumeOf(found.group, found.other)).status).toBe(404);
            const connections = await read(`${found.group}/vnetConnections`, sandboxVersion);
            expect(listAt(connections.body, "value").map((each) => String(at(each, "properties", "subnetId")).toLowerCase())).toEqual([
                found.subnet.toLowerCase(),
            ]);
        }
    }, 120_000);

    it("refuses a sandbox of one organization the other's storage at the network, and by the other's role where the network admits it", async () => {
        const { base } = await dataPlaneOf(alpha.group);
        const alphaNames = await Effect.runPromise(namesOf(alphaOrganization));
        expect(alphaSubnet).not.toBe("");
        const betaAccount = accountNameOf(betaStore);
        const alphaAccount = accountNameOf(alpha.store);
        const made = await call(dataPlaneAudience, `${base}/sandboxes?api-version=${dataVersion}`, {
            method: "POST",
            body: {
                sourcesRef: { diskImage: { id: alphaImage } },
                resources: { cpu: "500m", memory: "1024Mi" },
                labels: { [testLabel.name]: testLabel.value },
                vnetConnectionName: alphaNames.networkConnection,
            },
        });
        const sandbox = String(at(made.body, "id"));
        // What a storage account answers the first organization's sandbox when it lists the container with the token of the
        // identity its own sandbox group holds: the status and the error code Azure names for a refusal.
        const askedFromSandbox = async (account: string) => {
            const tokenUrl = "http://169.254.169.254/metadata/identity/oauth2/token?api-version=2018-02-01&resource=https%3A%2F%2Fstorage.azure.com%2F";
            const tried = await call(
                dataPlaneAudience,
                `${base}/sandboxes/${encodeURIComponent(sandbox)}/executeShellCommand?api-version=${dataVersion}`,
                {
                    method: "POST",
                    body: {
                        command: `T=$(curl -s -H 'Metadata: true' "${tokenUrl}" | sed 's/.*"access_token":"\\([^"]*\\)".*/\\1/'); curl -s -D /tmp/h -o /dev/null -H "Authorization: Bearer $T" -H "x-ms-version: 2023-11-03" "https://${account}.blob.core.windows.net/${organizationFileStore.container}?restype=container&comp=list"; head -1 /tmp/h; grep -i '^x-ms-error-code' /tmp/h`,
                    },
                },
            );
            const out = String(at(tried.body, "stdout"));
            return {
                status: Number(/HTTP\/\S+\s+(\d{3})/.exec(out)?.[1]),
                code: /x-ms-error-code:\s*(\w+)/i.exec(out)?.[1],
            };
        };
        const original = await read(betaStore, storageVersion);
        const acls = at(original.body, "properties", "networkAcls") as Record<string, unknown>;
        const rules = listAt(original.body, "properties", "networkAcls", "virtualNetworkRules");
        try {
            // The identity is the group's own and is valid: it reads the first organization's own container.
            expect((await askedFromSandbox(alphaAccount)).status).toBe(200);
            // Refused at the network: the second's account admits only the second's subnet, and Azure names the network
            // as the refusal (AuthorizationFailure), not the role.
            expect(await askedFromSandbox(betaAccount)).toEqual({ status: 403, code: "AuthorizationFailure" });
            // Refused by role: the first's subnet is let through the second's network for this call, so the network is not
            // what refuses, and the same identity, from the same sandbox, is refused for holding no role there
            // (AuthorizationPermissionMismatch). The second's rules are put back below, whatever happens.
            const opened = await read(betaStore, storageVersion, {
                method: "PATCH",
                body: {
                    properties: {
                        networkAcls: { ...acls, virtualNetworkRules: [...rules, { id: alphaSubnet, action: "Allow" }] },
                    },
                },
            });
            expect(opened.status).toBe(200);
            let byRole = await askedFromSandbox(betaAccount);
            // A network rule takes a little while to apply everywhere, so the network's refusal is asked again until it ends.
            for (let attempt = 0; attempt < 60 && byRole.code === "AuthorizationFailure"; attempt += 1) {
                await new Promise((resolve) => setTimeout(resolve, 10_000));
                byRole = await askedFromSandbox(betaAccount);
            }
            expect(byRole).toEqual({ status: 403, code: "AuthorizationPermissionMismatch" });
        } finally {
            await read(betaStore, storageVersion, { method: "PATCH", body: { properties: { networkAcls: acls } } });
            await call(dataPlaneAudience, `${base}/sandboxes/${encodeURIComponent(sandbox)}?api-version=${dataVersion}`, {
                method: "DELETE",
            });
        }
        // The second's rules are as they were, and its container grants the first group's identity no role.
        const restored = await read(betaStore, storageVersion);
        expect(listAt(restored.body, "properties", "networkAcls", "virtualNetworkRules")).toHaveLength(rules.length);
        const alphaPrincipal = String(at((await read(alpha.group, sandboxVersion)).body, "identity", "principalId"));
        const assignments = await read(
            `${fileStoreContainerIdOf(betaStore)}/providers/Microsoft.Authorization/roleAssignments`,
            roleVersion,
        );
        expect(listAt(assignments.body, "value").map((each) => at(each, "properties", "principalId"))).not.toContain(alphaPrincipal);
    }, 1_200_000);

    it("changes nothing when a prepared organization is prepared again", async () => {
        const container = fileStoreContainerIdOf(betaStore);
        const snapshot = async () => ({
            account: withoutEtags((await read(betaStore, storageVersion)).body),
            blobService: withoutEtags((await read(`${betaStore}/blobServices/default`, storageVersion)).body),
            roles: listAt(
                (await read(`${container}/providers/Microsoft.Authorization/roleAssignments`, roleVersion)).body,
                "value",
            ).map((each) => String(at(each, "name"))),
            kept: await runtime.runPromise(keptOf(betaId).pipe(Effect.orDie)),
        });
        const before = await snapshot();
        const organization = await runtime.runPromise(
            OrganizationDirectory.use((directory) => directory.getBySlug(slug)).pipe(Effect.orDie),
        );
        const again = await Effect.runPromise(provider.provisioner.prepare(organization, "file store"));
        expect(again).toEqual({ kind: "file store", address: betaStore });
        expect(await snapshot()).toEqual(before);
    }, 600_000);

    it("ends the preparation of an organization whose file store never mounts as failed with the reason timeout, not ready", async () => {
        const betaNames = await Effect.runPromise(namesOf(betaId));
        const connection = `${betaGroup}/vnetConnections/${betaNames.networkConnection}`;
        const sql = <A>(work: (client: SqlClient.SqlClient) => Effect.Effect<A, unknown>) =>
            runtime.runPromise(SqlClient.SqlClient.use(work).pipe(Effect.orDie));
        const beta = () =>
            runtime.runPromise(OrganizationDirectory.use((directory) => directory.getBySlug(slug)).pipe(Effect.orDie));
        try {
            // A wrong setting in the chain that the file store's own preparation does not mend: the group's connection to the
            // organization's subnet is taken away, so the account's one subnet rule is never met and the volume never mounts.
            expect([200, 202, 204]).toContain((await read(connection, sandboxVersion, { method: "DELETE" })).status);
            for (let attempt = 0; attempt < 24 && (await read(connection, sandboxVersion)).status !== 404; attempt += 1) {
                await new Promise((resolve) => setTimeout(resolve, 5_000));
            }
            expect((await read(connection, sandboxVersion)).status).toBe(404);
            // The organization is put back to preparing with no file store kept, as one prepared before this story is.
            await sql((client) =>
                Effect.gen(function* () {
                    yield* client`delete from cloud_resources where organization_id = ${betaId} and kind = 'file store'`;
                    yield* client`update organizations set status = 'preparing', failure_reason = null where id = ${betaId}`;
                }),
            );
            const began = Date.now();
            // The provisioner's own pass prepares it, as the process does.
            await runtime.runPromise(pass(provider.provisioner).pipe(Effect.orDie));
            const elapsed = Date.now() - began;
            const after = await beta();
            expect(after.status).not.toBe("ready");
            expect(after.status).toBe("failed");
            expect(after.failureReason).toBe("timeout");
            expect((await runtime.runPromise(keptOf(betaId).pipe(Effect.orDie))).map((each) => each.kind)).not.toContain(
                "file store",
            );
            // An organization already holding its role reads the volume once, for 90 seconds, so the pass ends near 150.
            expect(elapsed).toBeGreaterThanOrEqual(90_000);
            expect(elapsed).toBeLessThan(150_000);
        } finally {
            // The connection is made again so the organization's removal finds it as the preparation left it.
            await Effect.runPromise(provider.provisioner.prepare(await beta(), "organization network")).catch(() => undefined);
        }
    }, 1_200_000);
});
