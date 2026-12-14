import { ProvisioningFailed } from "@repo-sandbox/domain/organization/errors";
import {
    CloudResource,
    OrganizationConfiguration,
    OrganizationId,
    Placement,
} from "@repo-sandbox/domain/organization/model";
import { Effect, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { makeAzureProvider } from "./azure-provider";
import { makeAzureDoor, type AzureClients } from "./door";

// The Azure provider over stand-ins for Azure's management clients: Azure's own list of where each kind of resource is
// offered, and every request that would make something, with the region it asks for.

const organizationId = Schema.decodeSync(OrganizationId)("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b");
const principal = { type: "ServicePrincipal", id: "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b" } as const;

/** Where Azure lists each kind as offered, by namespace then type, in Azure's own display names. */
type Offered = Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;

const offeredIn = (everyKind: readonly string[], sandboxGroups: readonly string[]): Offered => ({
    "Microsoft.Resources": { resourceGroups: everyKind },
    "Microsoft.OperationalInsights": { workspaces: everyKind },
    "Microsoft.KeyVault": { vaults: everyKind },
    "Microsoft.App": { sandboxGroups },
    "Microsoft.ContainerRegistry": { registries: everyKind },
    "Microsoft.Network": { virtualNetworks: everyKind },
    "Microsoft.Storage": { storageAccounts: everyKind },
});

type CreateById = AzureClients["resources"]["createOrUpdateById"];
type DeleteById = AzureClients["resources"]["deleteById"];
type DeleteGroup = AzureClients["resourceGroups"]["delete"];

/** Azure, as far as preparing an organization asks it: it lists what it offers, and notes the region of each request to make something. */
const azureOffering = (offered: Offered) => {
    const made: { readonly id: string; readonly location: string | undefined }[] = [];
    const clients: AzureClients = {
        providers: {
            getAtTenantScope: (namespace) =>
                Promise.resolve({
                    namespace,
                    resourceTypes: Object.entries(offered[namespace] ?? {}).map(([resourceType, locations]) => ({
                        resourceType,
                        locations: [...locations],
                    })),
                }),
        },
        resourceGroups: {
            createOrUpdate: (name, group) => {
                made.push({ id: name, location: group.location });
                return Promise.resolve(group);
            },
            get: () => Promise.reject(new Error("a preparation reads no resource group")),
            delete: () => ({ submitted: () => Promise.resolve() }) as ReturnType<DeleteGroup>,
        },
        resources: {
            createOrUpdateById: (id, _apiVersion, resource) => {
                made.push({ id, location: resource.location });
                return { pollUntilDone: () => Promise.resolve(resource) } as ReturnType<CreateById>;
            },
            deleteById: () =>
                ({
                    pollUntilDone: () => Promise.reject(new Error("a preparation deletes nothing")),
                }) as ReturnType<DeleteById>,
            // Only a resource this preparation has made is there; any other is answered as Azure answers a missing one.
            getById: (id) =>
                made.some((each) => each.id === id)
                    ? Promise.resolve({})
                    : Promise.reject(Object.assign(new Error("not found"), { statusCode: 404 })),
        },
        roleAssignments: {
            create: () => Promise.resolve({}),
            get: () => Promise.reject(Object.assign(new Error("Not found"), { statusCode: 404 })),
        },
        roleDefinitions: { get: () => Promise.resolve({}) },
        management: { post: () => Promise.reject(new Error("a preparation posts nothing")) },
        dataPlane: () => Promise.reject(new Error("a preparation calls no data plane")),
        workspaces: { forceDeleteById: () => Promise.resolve() },
    };
    return { clients, made };
};

const providerOver = (clients: AzureClients) =>
    makeAzureProvider(
        makeAzureDoor(clients),
        {
            current: Effect.succeed(
                new OrganizationConfiguration({
                    organizationId,
                    sandboxCpuCores: 2,
                    sandboxMemoryGib: 4,
                    sandboxDiskGib: 20,
                }),
            ),
        },
        {
            subscriptionId: "0f1e2d3c-4b5a-4968-8776-655443322110",
            tenantId: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
            environment: "development",
            brokerAddresses: ["203.0.113.10"],
            broker: principal,
            orchestrator: principal,
            regionCoreQuota: 100,
        },
    ).provisioner;

const placedIn = (region: string) => ({
    id: organizationId,
    placement: new Placement({ cloud: "azure", region }),
});

describe("the Azure provider", () => {
    it("makes the organization's resource group, audit workspace, secret store, network, sandbox group and registry in the organization's region, whatever region the applications run in", async () => {
        // The applications run in Sweden Central; the organization is placed in Central India, and Azure offers every kind in both.
        const { clients, made } = azureOffering(
            offeredIn(["Sweden Central", "Central India"], ["Sweden Central", "Central India"]),
        );
        const provisioner = providerOver(clients);

        await Effect.runPromise(
            // The file store's volume is read back from the sandbox service until it is ready, which only the real cloud
            // answers: the file store's live suite proves it, so this check makes every other kind.
            Effect.forEach(
                CloudResource.fields.kind.literals.filter((kind) => kind !== "file store"),
                (kind) => provisioner.prepare(placedIn("centralindia"), kind),
            ),
        );

        const madeOfType = (type: string) => made.filter(({ id }) => id.includes(type));
        expect(made.filter(({ id }) => id.startsWith("rg-repo-sandbox-"))).toHaveLength(1);
        expect(madeOfType("/Microsoft.OperationalInsights/workspaces/").length).toBeGreaterThan(0);
        expect(madeOfType("/Microsoft.KeyVault/vaults/").length).toBeGreaterThan(0);
        expect(madeOfType("/Microsoft.Network/virtualNetworks/").length).toBeGreaterThan(0);
        expect(madeOfType("/Microsoft.App/sandboxGroups/").length).toBeGreaterThan(0);
        expect(madeOfType("/Microsoft.ContainerRegistry/registries/").length).toBeGreaterThan(0);
        // Everything that has a place is made in the organization's region; a sandbox group's connection has none.
        const placed = made.filter(({ id }) => !id.includes("/vnetConnections/"));
        expect(placed.map(({ location }) => location)).toEqual(placed.map(() => "centralindia"));
    });

    it("refuses an organization placed in a region Azure does not offer every kind in as misconfigured, and makes nothing", async () => {
        // Sweden Central offers everything but sandbox groups, which Azure offers in Central India only.
        const { clients, made } = azureOffering(offeredIn(["Sweden Central", "Central India"], ["Central India"]));
        const provisioner = providerOver(clients);

        const failures = await Effect.runPromise(
            Effect.forEach(CloudResource.fields.kind.literals, (kind) =>
                Effect.flip(provisioner.prepare(placedIn("swedencentral"), kind)),
            ),
        );

        for (const failure of failures) {
            expect(failure).toBeInstanceOf(ProvisioningFailed);
            expect(failure).toMatchObject({ reason: "misconfigured" });
        }
        expect(made).toEqual([]);
    });
});
