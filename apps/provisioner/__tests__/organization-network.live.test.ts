import { networkActions } from "@repo-sandbox/azure/organization-network";
import { serviceRoles } from "@repo-sandbox/azure/role-ids";
import { AuditLogRepositoryDb } from "@repo-sandbox/db/audit-log/repository";
import {
    CloudResourceRepositoryDb,
    OrganizationConfigurationsDb,
    OrganizationDirectoryDb,
} from "@repo-sandbox/db/organization/repository";
import { ProvisionerLockDb } from "@repo-sandbox/db/provisioner-lock";
import { DiskImagesDb, LatestReleaseDb } from "@repo-sandbox/db/release/repository";
import { DbTest } from "@repo-sandbox/db/testing";
import { ProvisioningFailed } from "@repo-sandbox/domain/organization/errors";
import {
    OrganizationName,
    OrganizationSlug,
    Placement,
    type Organization,
} from "@repo-sandbox/domain/organization/model";
import {
    CloudResourceRepository,
    OrganizationConfigurations,
    OrganizationDirectory,
    OrganizationProvisioner,
    OrganizationRepository,
} from "@repo-sandbox/domain/organization/ports";
import {
    Config,
    Duration,
    Effect,
    Fiber,
    Layer,
    Logger,
    ManagedRuntime,
    Option,
    References,
    Schema,
    Tracer,
} from "effect";
import { SqlClient } from "effect/sql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeAzureProvider } from "../src/providers/azure/azure-provider";
import { makeAzureClients } from "../src/providers/azure/clients";
import { makeAzureDoor } from "../src/providers/azure/door";
import {
    behindServiceRolesCheck,
    checkedAsProvisioningFailure,
    makeServiceRolesCheck,
    ServiceRolePermissionMissing,
} from "../src/providers/azure/service-roles-check";
import { provision, type Limits } from "../src/provisioning";
import { azureProviderSettings } from "../src/settings";

// The live check of an organization's own network, against the real Azure of the subscription the installer ran in,
// signed in with `az login` as someone who may make resources and role definitions there. `bun run azure:live-check` runs
// it with every setting it needs. Each test reads what the cloud holds back from Azure's management service itself, so it
// agrees with the provisioner only when Azure does. It never skips: a missing setting stops it, named. It prepares two
// organizations of its own and a third that fails, and removes all three, so nothing it made outlives it but the
// secret stores Azure keeps soft-deleted.

const text = (name: string) => Config.option(Config.String(name));
const live = Effect.runSync(
    Config.all({
        region: text("REPO_SANDBOX_LIVE_REGION"),
        subscription: text("AZURE_SUBSCRIPTION_ID"),
        tenant: text("AZURE_TENANT_ID"),
        brokerAddresses: text("AZURE_BROKER_ADDRESSES"),
        broker: text("AZURE_BROKER_PRINCIPAL"),
        orchestrator: text("AZURE_ORCHESTRATOR_PRINCIPAL"),
        quota: text("AZURE_SANDBOX_REGION_CORE_QUOTA"),
    }),
);
const settingNames: Record<keyof typeof live, string> = {
    region: "REPO_SANDBOX_LIVE_REGION",
    subscription: "AZURE_SUBSCRIPTION_ID",
    tenant: "AZURE_TENANT_ID",
    brokerAddresses: "AZURE_BROKER_ADDRESSES",
    broker: "AZURE_BROKER_PRINCIPAL",
    orchestrator: "AZURE_ORCHESTRATOR_PRINCIPAL",
    quota: "AZURE_SANDBOX_REGION_CORE_QUOTA",
};
// A live suite never skips: one missing a setting stops naming it, since a skipped test proves nothing.
const missing = (Object.keys(live) as (keyof typeof live)[]).filter((name) => Option.isNone(live[name]));
if (missing.length > 0) {
    throw new Error(
        `The live suite needs ${missing.map((name) => settingNames[name]).join(", ")}: run it with \`bun run azure:live-check\`, which supplies every one`,
    );
}
const value = (option: Option.Option<string>) => Option.getOrElse(option, () => "");
const subscription = value(live.subscription);
const region = value(live.region);

const management = "https://management.azure.com";

/** A token for the management service of the developer's own `az login`, which the check already needs; kept for ten minutes. */
let signedIn: { readonly token: string; readonly at: number } | undefined;
const managementToken = async () => {
    if (signedIn === undefined || Date.now() - signedIn.at > 600_000) {
        const asked = Bun.spawn(
            ["az", "account", "get-access-token", "--resource", management, "--query", "accessToken", "-o", "tsv"],
            {
                stdout: "pipe",
                stderr: "ignore",
            },
        );
        signedIn = { token: (await new Response(asked.stdout).text()).trim(), at: Date.now() };
    }
    return signedIn.token;
};

/** What Azure's management service answers to a read: its status and its body, whatever it is. */
const read = async (id: string, apiVersion: string, init?: { method?: string; body?: unknown }) => {
    const token = await managementToken();
    const response = await fetch(`${management}${id}?api-version=${apiVersion}`, {
        method: init?.method ?? "GET",
        headers: {
            authorization: `Bearer ${token}`,
            ...(init?.body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(init?.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });
    const raw = await response.text();
    return { status: response.status, body: raw === "" ? undefined : (JSON.parse(raw) as unknown) };
};

/** A field of an answer, by its path, or undefined where the answer has none. */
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

const networkVersion = "2024-05-01";
const vaultVersion = "2024-11-01";
const registryVersion = "2023-07-01";
const sandboxVersion = "2026-07-01";
const groupVersion = "2021-04-01";
const roleVersion = "2022-04-01";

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
const slugOf = (word: string) => Schema.decodeSync(OrganizationSlug)(`${word}-${unique}`);
const createPreparing = (word: string) =>
    OrganizationDirectory.use((directory) =>
        directory.create({
            name: Schema.decodeSync(OrganizationName)(`${word} ${unique}`),
            slug: slugOf(word),
            placement: new Placement({ cloud: "azure", region }),
        }),
    );
const inScope = (id: Id) => Effect.provideService(OrganizationRepository, { id });
const keptOf = (id: Id) =>
    CloudResourceRepository.use((resources) => resources.list).pipe(
        inScope(id),
        Effect.map((resources) => resources.map(({ kind, address }) => ({ kind, address }))),
    );
const statusOf = (word: string) =>
    OrganizationDirectory.use((directory) => directory.getBySlug(slugOf(word))).pipe(
        Effect.map((organization) => ({ status: organization.status, reason: organization.failureReason })),
    );
const recordRows = (id: Id) =>
    SqlClient.SqlClient.use(
        (sql) => sql`select
            (select coalesce(json_agg(o), '[]'::json) from organizations o where o.id = ${id})::text as organizations,
            (select coalesce(json_agg(c), '[]'::json) from cloud_resources c where c.organization_id = ${id})::text as resources,
            (select coalesce(json_agg(a), '[]'::json) from audit_log_entries a where a.organization_id = ${id})::text as entries`,
    ).pipe(Effect.map((rows) => JSON.stringify(rows)));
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
const providerWith = (prefixLength: number | undefined) =>
    runtime.runPromise(
        Effect.gen(function* () {
            const settings = yield* azureProviderSettings(subscription, "development");
            const configurations = yield* OrganizationConfigurations;
            const door = makeAzureDoor(makeAzureClients(subscription));
            const check = makeServiceRolesCheck(door, subscription);
            const made = makeAzureProvider(
                door,
                configurations,
                { ...settings, subnetPrefixLength: prefixLength ?? settings.subnetPrefixLength },
                checkedAsProvisioningFailure(check),
            );
            return {
                door,
                check,
                provisioner: behindServiceRolesCheck(made.provisioner, check),
                bare: made.provisioner,
            };
        }).pipe(Effect.orDie),
    );

/** What the organization's resource group holds, by Azure's own ids, from the subnet the database kept for it. */
const placesOf = (subnetId: string) => {
    const network = subnetId.slice(0, subnetId.toLowerCase().indexOf("/subnets/"));
    const group = network.slice(0, network.toLowerCase().indexOf("/providers/"));
    return { subnetId, network, group, name: network.slice(network.lastIndexOf("/") + 1) };
};

type Prepared = {
    readonly id: Id;
    readonly subnetId: string;
    readonly kept: readonly { kind: string; address: string }[];
};

const removeAndWait = (provisioner: Provider, word: string, id: Id) =>
    runtime.runPromise(
        Effect.gen(function* () {
            yield* OrganizationDirectory.use((directory) => directory.startRemoval(slugOf(word)));
            for (let attempt = 0; attempt < 120; attempt += 1) {
                yield* pass(provisioner);
                if ((yield* organizationCount(id)) === 0) {
                    return;
                }
                yield* Effect.sleep(Duration.seconds(20));
            }
        }).pipe(Effect.orDie),
    );

describe("an organization's own network, live", () => {
    let provider: Awaited<ReturnType<typeof providerWith>>;
    let alpha!: Prepared;
    let beta!: Prepared;
    const watched: { kind: string; status: string; kept: string[] }[] = [];
    const lines: { message: unknown; annotations: Record<string, unknown> }[] = [];
    const spans: Tracer.NativeSpan[] = [];

    beforeAll(async () => {
        provider = await providerWith(undefined);
        const collector = Logger.make((options) => {
            lines.push({
                message: options.message,
                annotations: { ...options.fiber.getRef(References.CurrentLogAnnotations) },
            });
        });
        const recording = Tracer.make({
            span: (options) => {
                const span = new Tracer.NativeSpan(options);
                spans.push(span);
                return span;
            },
        });
        // The first organization is prepared with its progress watched, in its logs and spans: at the start of each step,
        // what the organization shows and what it has kept.
        const watching: Provider = {
            ...provider.provisioner,
            prepare: (organization, kind) =>
                Effect.promise(async () => {
                    const shown = await runtime.runPromise(statusOf("alpha").pipe(Effect.orDie));
                    const kept = await runtime.runPromise(keptOf(organization.id).pipe(Effect.orDie));
                    watched.push({ kind, status: shown.status, kept: kept.map((each) => each.kind) });
                }).pipe(Effect.andThen(provider.provisioner.prepare(organization, kind))),
        };
        const prepared = async (word: string, through: Provider, observed: boolean): Promise<Prepared> =>
            runtime.runPromise(
                Effect.gen(function* () {
                    const created = yield* createPreparing(word);
                    const run = pass(through);
                    yield* observed
                        ? run.pipe(
                              Effect.provide(Logger.layer([collector])),
                              Effect.provideService(Tracer.Tracer, recording),
                          )
                        : run;
                    const kept = yield* keptOf(created.id);
                    const subnet = kept.find((each) => each.kind === "organization network")?.address ?? "";
                    return { id: created.id, subnetId: subnet, kept };
                }).pipe(Effect.orDie),
            );
        alpha = await prepared("alpha", watching, true);
        beta = await prepared("beta", provider.provisioner, false);
    }, 3_000_000);

    afterAll(async () => {
        // What a failed run leaves: removal of whichever organizations still exist, each asked until it is gone.
        for (const [word, found] of [
            ["alpha", alpha as Prepared | undefined],
            ["beta", beta as Prepared | undefined],
        ] as const) {
            if (found !== undefined) {
                const left = await runtime.runPromise(organizationCount(found.id).pipe(Effect.orDie));
                if (left > 0) {
                    await removeAndWait(provider.provisioner, word, found.id).catch(() => undefined);
                }
            }
        }
    }, 3_000_000);

    it("gives a new organization its own virtual network and one delegated subnet in its own resource group and region, recorded among its resources", async () => {
        for (const found of [alpha, beta]) {
            const places = placesOf(found.subnetId);
            const network = await read(places.network, networkVersion);
            expect(network.status).toBe(200);
            expect(at(network.body, "location")).toBe(region);
            expect(places.group.toLowerCase()).toBe(
                (found.kept.find((each) => each.kind === "resource group")?.address ?? "").toLowerCase(),
            );
            expect(listAt(network.body, "properties", "subnets")).toHaveLength(1);
            const subnet = await read(places.subnetId, networkVersion);
            expect(subnet.status).toBe(200);
            expect(at(subnet.body, "properties", "provisioningState")).toBe("Succeeded");
            expect(found.kept.filter((each) => each.kind === "organization network")).toHaveLength(1);
        }
    }, 120_000);

    it("changes nothing when a prepared organization is prepared again", async () => {
        const places = placesOf(alpha.subnetId);
        const before = { network: withoutEtags((await read(places.network, networkVersion)).body), kept: alpha.kept };
        const organization = await runtime.runPromise(
            OrganizationDirectory.use((directory) => directory.getBySlug(slugOf("alpha"))).pipe(Effect.orDie),
        );
        const again = await Effect.runPromise(provider.provisioner.prepare(organization, "organization network"));
        await runtime.runPromise(pass(provider.provisioner).pipe(Effect.orDie));
        const after = {
            network: withoutEtags((await read(places.network, networkVersion)).body),
            kept: await runtime.runPromise(keptOf(alpha.id).pipe(Effect.orDie)),
        };

        expect(again).toEqual({ kind: "organization network", address: alpha.subnetId });
        expect(after.network).toBe(before.network);
        expect(after.kept).toEqual(before.kept);
        expect(await runtime.runPromise(statusOf("alpha").pipe(Effect.orDie))).toEqual({
            status: "ready",
            reason: null,
        });
    }, 600_000);

    it("shows an organization whose network is still being made as preparing, and makes no connection for its sandbox group until the network is there", async () => {
        const order = watched.map((step) => step.kind);
        const networkStep = watched.find((step) => step.kind === "organization network");
        const groupStep = watched.find((step) => step.kind === "sandbox group");

        expect(order.indexOf("organization network")).toBeGreaterThanOrEqual(0);
        expect(order.indexOf("organization network")).toBeLessThan(order.indexOf("sandbox group"));
        expect(networkStep?.status).toBe("preparing");
        expect(networkStep?.kept).not.toContain("organization network");
        expect(groupStep?.status).toBe("preparing");
        expect(groupStep?.kept).toContain("organization network");
        // The connection is there once the group is, and names the subnet that was made before it.
        const group = placesOf(alpha.subnetId).group;
        const groupId = alpha.kept.find((each) => each.kind === "sandbox group")?.address ?? "";
        const connections = await read(`${groupId}/vnetConnections`, sandboxVersion);
        expect(group.length).toBeGreaterThan(0);
        expect(connections.status).toBe(200);
        expect(listAt(connections.body, "value").map((each) => at(each, "properties", "subnetId"))).toEqual([
            expect.stringMatching(new RegExp(`^${alpha.subnetId}$`, "i")),
        ]);
    }, 120_000);

    it("fails with a named network reason when the network cannot be made, leaves nothing half-made, and carries on from what exists when prepared again", async () => {
        const word = "delta";
        const refusing = await providerWith(8);
        const lines: { message: unknown; annotations: Record<string, unknown> }[] = [];
        const collector = Logger.make((options) => {
            lines.push({
                message: options.message,
                annotations: { ...options.fiber.getRef(References.CurrentLogAnnotations) },
            });
        });
        const kinds = ["resource group", "audit workspace", "secret store", "organization network"] as const;
        const outcome = await runtime.runPromise(
            Effect.gen(function* () {
                const created = yield* createPreparing(word);
                let failure: ProvisioningFailed | undefined;
                for (const kind of kinds) {
                    const made = yield* refusing.bare.prepare(created, kind).pipe(
                        Effect.provide(Logger.layer([collector])),
                        Effect.catchTag("ProvisioningFailed", (failed) =>
                            Effect.sync(() => (failure = failed)).pipe(Effect.as(undefined)),
                        ),
                    );
                    if (made === undefined) {
                        break;
                    }
                    yield* CloudResourceRepository.use((resources) => resources.record(made)).pipe(inScope(created.id));
                }
                const keptBefore = yield* keptOf(created.id);
                const group = keptBefore.find((each) => each.kind === "resource group")?.address ?? "";
                const networks = yield* Effect.promise(() =>
                    read(`${group}/providers/Microsoft.Network/virtualNetworks`, networkVersion),
                );
                // Prepared again by a provisioner that asks for a subnet that fits: it carries on from the network.
                const resumed = yield* provider.bare.prepare(created, "organization network");
                const reread = yield* Effect.promise(() => read(resumed.address, networkVersion));
                const keptAfter = yield* keptOf(created.id);
                return { id: created.id, failure, keptBefore, networks, resumed, reread, keptAfter };
            }).pipe(Effect.orDie),
        );

        expect(outcome.failure).toBeInstanceOf(ProvisioningFailed);
        expect(outcome.failure?.reason).toBe("misconfigured");
        expect(lines.some((line) => JSON.stringify(line.annotations).includes("OrganizationNetworkFailed"))).toBe(true);
        expect(outcome.keptBefore.map((each) => each.kind).toSorted()).toEqual([
            "audit workspace",
            "resource group",
            "secret store",
        ]);
        expect(outcome.networks.status).toBe(200);
        expect(listAt(outcome.networks.body, "value")).toHaveLength(0);
        expect(outcome.reread.status).toBe(200);
        expect(outcome.resumed.kind).toBe("organization network");
        // What the failed attempt had made is as it was: the same three, none made again.
        expect(outcome.keptAfter).toEqual(outcome.keptBefore);

        await Effect.runPromise(
            Effect.gen(function* () {
                // The organization only ever held a resource group, a workspace, a store and a network, never a sandbox group:
                // asking for its removal, in the provider's own way, until the group is gone.
                for (let attempt = 0; attempt < 120; attempt += 1) {
                    const state = yield* provider.bare.remove({ id: outcome.id });
                    if (state === "gone") {
                        return;
                    }
                    yield* Effect.sleep(Duration.seconds(20));
                }
            }),
        );
    }, 3_000_000);

    it("has its subnet delegated to the sandbox service with the storage service endpoint enabled, when read back from the cloud", async () => {
        for (const found of [alpha, beta]) {
            const subnet = await read(found.subnetId, networkVersion);
            const delegations = listAt(subnet.body, "properties", "delegations").map((each) =>
                at(each, "properties", "serviceName"),
            );
            const endpoints = listAt(subnet.body, "properties", "serviceEndpoints").map((each) => at(each, "service"));

            expect(subnet.status).toBe(200);
            expect(delegations).toHaveLength(1);
            expect(String(delegations[0])).toMatch(/^Microsoft\.App\//);
            expect(endpoints).toContain("Microsoft.Storage");
        }
    }, 120_000);

    it("refuses to start, naming the missing permission, when the installer's role lacks a network permission", async () => {
        const missing = networkActions.find((action) => action.endsWith("subnets/join/action")) ?? "";
        const scope = `/subscriptions/${subscription}`;
        const roleId = Bun.randomUUIDv7();
        const roleAt = `${scope}/providers/Microsoft.Authorization/roleDefinitions/${roleId}`;
        const made = await read(roleAt, roleVersion, {
            method: "PUT",
            body: {
                properties: {
                    roleName: `RepoSandbox live check provisioner without one permission ${roleId}`,
                    description:
                        "A copy of the provisioner's role that lacks one network permission, removed by its check.",
                    type: "CustomRole",
                    permissions: [{ actions: networkActions.filter((action) => action !== missing), notActions: [] }],
                    assignableScopes: [scope],
                },
            },
        });
        expect(made.status).toBeLessThan(300);
        try {
            // The check reads each role from the cloud by its id; the provisioner's role is the copy that lacks the permission.
            const lacking = makeServiceRolesCheck(
                {
                    roleDefinitionActions: (request) =>
                        provider.door.roleDefinitionActions({
                            ...request,
                            roleDefinitionId:
                                request.roleDefinitionId === serviceRoles.provisioning.id
                                    ? roleId
                                    : request.roleDefinitionId,
                        }),
                },
                subscription,
            );
            const installed = await Effect.runPromise(provider.check().pipe(Effect.result));
            let refused: unknown;
            for (let attempt = 0; attempt < 12 && !(refused instanceof ServiceRolePermissionMissing); attempt += 1) {
                refused = await Effect.runPromise(Effect.flip(lacking()).pipe(Effect.orElseSucceed(() => undefined)));
                if (!(refused instanceof ServiceRolePermissionMissing)) {
                    await Bun.sleep(10_000);
                }
            }

            expect(installed._tag).toBe("Success");
            expect(refused).toBeInstanceOf(ServiceRolePermissionMissing);
            expect((refused as ServiceRolePermissionMissing).permission).toBe(missing);
        } finally {
            await read(roleAt, roleVersion, { method: "DELETE" });
        }
    }, 300_000);

    it("gives two organizations each a virtual network of its own with no peering, and binds every service of each that is bound to a network to its own subnet and to no other organization's", async () => {
        const first = placesOf(alpha.subnetId);
        const second = placesOf(beta.subnetId);
        const networks = await Promise.all([read(first.network, networkVersion), read(second.network, networkVersion)]);

        expect(first.network.toLowerCase()).not.toBe(second.network.toLowerCase());
        expect(first.group.toLowerCase()).not.toBe(second.group.toLowerCase());
        for (const network of networks) {
            expect(network.status).toBe(200);
            expect(listAt(network.body, "properties", "virtualNetworkPeerings")).toHaveLength(0);
        }
        for (const [own, other, found] of [
            [first, second, alpha],
            [second, first, beta],
        ] as const) {
            const group = found.kept.find((each) => each.kind === "sandbox group")?.address ?? "";
            const vault = `${own.group}/providers/Microsoft.KeyVault/vaults`;
            const vaults = await read(vault, vaultVersion);
            const registries = await read(
                `${own.group}/providers/Microsoft.ContainerRegistry/registries`,
                registryVersion,
            );
            const connections = await read(`${group}/vnetConnections`, sandboxVersion);
            const bound = listAt(connections.body, "value").map((each) => at(each, "properties", "subnetId"));

            expect(bound).toHaveLength(1);
            expect(sameId(bound[0], own.subnetId)).toBe(true);
            // Nothing of the organization names the other organization's network or subnet.
            const everything = JSON.stringify([vaults.body, registries.body, connections.body]).toLowerCase();
            expect(everything).not.toContain(other.name.toLowerCase());
            expect(everything).not.toContain(other.subnetId.toLowerCase());
        }
    }, 120_000);

    it("lists no subnet in the secret store and admits only the broker's addresses, when read back from the cloud", async () => {
        const wanted = value(live.brokerAddresses)
            .split(",")
            .map((address) => address.trim())
            .filter((address) => address !== "")
            .toSorted();
        for (const found of [alpha, beta]) {
            const group = placesOf(found.subnetId).group;
            const vaults = await read(`${group}/providers/Microsoft.KeyVault/vaults`, vaultVersion);
            const [vault] = listAt(vaults.body, "value");
            const acls = at(vault, "properties", "networkAcls");
            const admitted = listAt(acls, "ipRules")
                .map((rule) => String(at(rule, "value")).replace(/\/32$/, ""))
                .toSorted();

            expect(listAt(vaults.body, "value")).toHaveLength(1);
            expect(listAt(acls, "virtualNetworkRules")).toHaveLength(0);
            expect(at(acls, "defaultAction")).toBe("Deny");
            expect(admitted).toEqual(wanted);
        }
    }, 120_000);

    it("holds only ids and counts in the database, the logs and the spans after a preparation, and no address of a customer's own", async () => {
        const places = placesOf(alpha.subnetId);
        const network = await read(places.network, networkVersion);
        const ranges = [
            ...listAt(network.body, "properties", "addressSpace", "addressPrefixes"),
            ...listAt(network.body, "properties", "subnets").map((each) => at(each, "properties", "addressPrefix")),
        ].map(String);
        const rows = await runtime.runPromise(recordRows(alpha.id).pipe(Effect.orDie));
        const written = [
            rows,
            JSON.stringify(lines),
            JSON.stringify(spans.map((span) => [span.name, [...span.attributes.entries()]])),
        ];
        const anAddress = /\b\d{1,3}(?:\.\d{1,3}){3}(?:\/\d{1,2})?\b/;

        expect(ranges.length).toBeGreaterThan(1);
        expect(lines.length).toBeGreaterThan(0);
        expect(spans.length).toBeGreaterThan(0);
        for (const output of written) {
            expect(output).not.toMatch(anAddress);
            for (const range of ranges) {
                expect(output).not.toContain(range);
            }
        }
        const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
        for (const line of lines) {
            for (const each of Object.values(line.annotations)) {
                expect(typeof each === "number" || (typeof each === "string" && uuid.test(each))).toBe(true);
            }
        }
    }, 120_000);

    it("removes the network and subnet with the resource group, and nothing of the organization remains, when a prepared organization with a sandbox group and a connection is removed", async () => {
        const places = placesOf(beta.subnetId);
        const group = beta.kept.find((each) => each.kind === "sandbox group")?.address ?? "";
        const connectionBefore = await read(`${group}/vnetConnections`, sandboxVersion);
        expect(listAt(connectionBefore.body, "value")).toHaveLength(1);

        await removeAndWait(provider.provisioner, "beta", beta.id);

        const gone = await Promise.all([
            read(places.group, groupVersion),
            read(places.network, networkVersion),
            read(places.subnetId, networkVersion),
            read(`${group}/vnetConnections`, sandboxVersion),
        ]);
        expect(gone.map((answer) => answer.status)).toEqual([404, 404, 404, 404]);
        const left = await runtime.runPromise(
            Effect.gen(function* () {
                return { organizations: yield* organizationCount(beta.id), resources: (yield* keptOf(beta.id)).length };
            }).pipe(Effect.orDie),
        );
        expect(left).toEqual({ organizations: 0, resources: 0 });
    }, 3_000_000);
});
