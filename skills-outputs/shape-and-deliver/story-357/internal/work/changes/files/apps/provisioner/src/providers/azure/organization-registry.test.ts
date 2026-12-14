import { OrganizationConfiguration, OrganizationId, Placement } from "@repo-sandbox/domain/organization/model";
import { Effect, Logger, References, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { makeAzureProvider } from "./azure-provider";
import { makeAzureDoor, type AzureClients } from "./door";

// The Azure provider over stand-ins for Azure's clients, as far as an organization's registry, the copy of a release
// into it and the disk image made from the copy ask of Azure: what is made where, in what order, and what is left.

const organizationId = Schema.decodeSync(OrganizationId)("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b");
const principal = { type: "ServicePrincipal", id: "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b" } as const;
const region = "centralindia";
const digest = `sha256:${"ab".repeat(32)}`;
const password = "pull-password-that-must-stay-secret";
const groupHost = "https://management.centralindia.azuredevcompute.io";

type CreateById = AzureClients["resources"]["createOrUpdateById"];
type DeleteById = AzureClients["resources"]["deleteById"];
type DeleteGroup = AzureClients["resourceGroups"]["delete"];

type Options = {
    /** The disk images the sandbox group already holds. */
    readonly held?: readonly { id: string; labels: { name: string }; status: { state: string } }[];
    /** Makes the creation of the disk image fail. */
    readonly imageFails?: boolean;
    /** Makes the creation of the token's password fail. */
    readonly credentialsFail?: boolean;
    /** Makes the removal of the token fail. */
    readonly removalFails?: boolean;
};

const azure = (options: Options = {}) => {
    const calls: string[] = [];
    const made: {
        id: string;
        location?: string | undefined;
        tags?: Record<string, string> | undefined;
        properties?: unknown;
    }[] = [];
    const posts: { id: string; body: unknown }[] = [];
    const dataPlane: { method: string; url: string; body?: unknown }[] = [];
    const everyKind = ["Sweden Central", "Central India"];
    const offered: Record<string, Record<string, string[]>> = {
        "Microsoft.Resources": { resourceGroups: everyKind },
        "Microsoft.OperationalInsights": { workspaces: everyKind },
        "Microsoft.KeyVault": { vaults: everyKind },
        "Microsoft.App": { sandboxGroups: everyKind },
        "Microsoft.ContainerRegistry": { registries: everyKind },
        "Microsoft.Network": { virtualNetworks: everyKind },
        "Microsoft.Storage": { storageAccounts: everyKind },
    };
    const clients: AzureClients = {
        providers: {
            getAtTenantScope: (namespace) =>
                Promise.resolve({
                    namespace,
                    resourceTypes: Object.entries(offered[namespace] ?? {}).map(([resourceType, locations]) => ({
                        resourceType,
                        locations,
                    })),
                }),
        },
        resourceGroups: {
            createOrUpdate: (name, group) => {
                made.push({ id: name, location: group.location, tags: group.tags });
                return Promise.resolve(group);
            },
            get: () => Promise.reject(new Error("no resource group is read")),
            delete: () =>
                ({
                    submitted: () => Promise.reject(new Error("no resource group is deleted")),
                }) as ReturnType<DeleteGroup>,
        },
        resources: {
            createOrUpdateById: (id, _version, resource) => {
                calls.push(`make ${id}`);
                made.push({ id, location: resource.location, tags: resource.tags, properties: resource.properties });
                return { pollUntilDone: () => Promise.resolve(resource) } as ReturnType<CreateById>;
            },
            deleteById: (id) => {
                calls.push(`remove ${id}`);
                return {
                    pollUntilDone: () =>
                        options.removalFails === true ? Promise.reject(new Error("refused")) : Promise.resolve(),
                } as ReturnType<DeleteById>;
            },
            getById: () => Promise.resolve({ properties: { managementEndpoint: groupHost } }),
        },
        roleAssignments: {
            create: () => Promise.resolve({}),
            get: () => Promise.reject(Object.assign(new Error("Not found"), { statusCode: 404 })),
        },
        roleDefinitions: { get: () => Promise.resolve({}) },
        management: {
            post: (id, _version, body) => {
                calls.push(`post ${id}`);
                posts.push({ id, body });
                if (options.credentialsFail === true && id.endsWith("/generateCredentials")) {
                    return Promise.reject(Object.assign(new Error("refused"), { statusCode: 500 }));
                }
                return Promise.resolve(
                    id.endsWith("/generateCredentials")
                        ? { username: "repo-sandbox-pull", passwords: [{ value: password }] }
                        : {},
                );
            },
        },
        dataPlane: (request) => {
            dataPlane.push(request);
            if (request.method === "PUT") {
                calls.push("create image");
                return options.imageFails === true
                    ? Promise.reject(Object.assign(new Error("refused"), { statusCode: 500 }))
                    : Promise.resolve({ id: "disk-image-1", status: { state: "Pending" } });
            }
            if (request.method === "DELETE") {
                calls.push("delete image");
                return Promise.resolve({});
            }
            if (request.url.includes("/diskimages/")) {
                return Promise.resolve({ id: "disk-image-1", status: { state: "Ready" } });
            }
            return Promise.resolve(options.held ?? []);
        },
        workspaces: { forceDeleteById: () => Promise.resolve() },
    };
    const provisioner = makeAzureProvider(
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
    return { provisioner, calls, made, posts, dataPlane };
};

const organization = { id: organizationId, placement: new Placement({ cloud: "azure", region }) };
const release = { digest };

describe("an organization's registry and the disk image of a release", () => {
    it("makes the registry in the organization's resource group and region, labelled as the organization's other resources are", async () => {
        const { provisioner, made } = azure();

        await Effect.runPromise(
            Effect.forEach(["resource group", "organization registry"] as const, (kind) =>
                provisioner.prepare(organization, kind),
            ),
        );

        const group = made.find(({ id }) => id.startsWith("rg-repo-sandbox-"));
        const registry = made.find(({ id }) => id.includes("/Microsoft.ContainerRegistry/registries/"));
        expect(registry?.location).toBe(region);
        expect(registry?.id).toContain(`/resourceGroups/${group?.id}/`);
        expect(registry?.tags).toEqual(group?.tags);
        expect(Object.values(registry?.tags ?? {})).toContain(organizationId);
    });

    it("copies the release into the organization's registry by the application's digest, from the application's registry", async () => {
        const { provisioner, posts } = azure();

        await Effect.runPromise(provisioner.copyRelease(organization, release));

        const [copy] = posts;
        expect(posts).toHaveLength(1);
        expect(copy?.id).toMatch(
            /\/resourceGroups\/rg-repo-sandbox-[^/]+\/providers\/Microsoft\.ContainerRegistry\/registries\/[^/]+\/importImage$/,
        );
        expect(copy?.body).toMatchObject({
            source: { sourceImage: expect.stringMatching(new RegExp(`@${digest}$`)) as string },
            untaggedTargetRepositories: [expect.any(String)],
        });
        const source = (copy?.body as { source: { resourceId: string } }).source.resourceId;
        expect(source).toContain("/Microsoft.ContainerRegistry/registries/");
        expect(source).not.toBe(copy?.id.replace(/\/importImage$/, ""));
    });

    it("creates the disk image in the organization's sandbox group from the copied digest and gives back its id once it is ready", async () => {
        const { provisioner, dataPlane } = azure();

        const id = await Effect.runPromise(provisioner.createDiskImage(organization, release));

        expect(id).toBe("disk-image-1");
        const creation = dataPlane.find(({ method }) => method === "PUT");
        expect(creation?.url).toMatch(
            /^https:\/\/management\.centralindia\.azuredevcompute\.io\/subscriptions\/[^/]+\/resourceGroups\/rg-repo-sandbox-[^/]+\/sandboxGroups\/[^/]+\/diskimages\?/,
        );
        expect(JSON.stringify(creation?.body)).toContain(`@${digest}`);
    });

    it("makes no second disk image and no token when the sandbox group already holds the release's disk image", async () => {
        // The image is found by the name its release gives it, which is the same for the same digest.
        const first = azure();
        await Effect.runPromise(first.provisioner.createDiskImage(organization, release));
        const name = (first.dataPlane.find(({ method }) => method === "PUT")?.body as { labels: { name: string } })
            .labels.name;

        const { provisioner, calls, made } = azure({
            held: [{ id: "disk-image-0", labels: { name }, status: { state: "Ready" } }],
        });
        const id = await Effect.runPromise(provisioner.createDiskImage(organization, release));

        expect(id).toBe("disk-image-0");
        expect(calls.filter((call) => !call.startsWith("remove "))).toEqual([]);
        expect(made).toEqual([]);
    });

    it("leaves no pull token behind when the disk image is already ready, as after a crash that left one", async () => {
        const first = azure();
        await Effect.runPromise(first.provisioner.createDiskImage(organization, release));
        const name = (first.dataPlane.find(({ method }) => method === "PUT")?.body as { labels: { name: string } })
            .labels.name;

        const { provisioner, calls } = azure({
            held: [{ id: "disk-image-0", labels: { name }, status: { state: "Ready" } }],
        });
        await Effect.runPromise(provisioner.createDiskImage(organization, release));

        expect(calls.some((call) => call.startsWith("remove ") && call.includes("/tokens/"))).toBe(true);
        expect(calls.some((call) => call.startsWith("remove ") && call.includes("/scopeMaps/"))).toBe(true);
    });

    it("limits the pull token to reading the one repository of the registry, makes it before the disk image and removes it once the image is ready", async () => {
        const { provisioner, calls, made } = azure();

        await Effect.runPromise(provisioner.createDiskImage(organization, release));

        const scopeMap = made.find(({ id }) => id.includes("/scopeMaps/"));
        expect(scopeMap?.properties).toEqual({
            actions: [expect.stringMatching(/^repositories\/[^/*]+\/content\/read$/)],
        });
        const steps = calls.map((call) =>
            call.replace(/ \/.*\/(scopeMaps|tokens|generateCredentials)/, " $1").replace(/\/.*$/, ""),
        );
        expect(steps).toEqual([
            "make scopeMaps",
            "make tokens",
            "post generateCredentials",
            "create image",
            "remove tokens",
            "remove scopeMaps",
        ]);
    });

    it("removes the pull token even when the disk image cannot be made, and keeps its password out of every log", async () => {
        const logs: string[] = [];
        const capture = Logger.make((entry) => {
            logs.push(JSON.stringify([entry.message, entry.fiber.getRef(References.CurrentLogAnnotations)]));
        });
        // The removal fails too, so the warning that says so is written.
        const { provisioner, calls } = azure({ imageFails: true, removalFails: true });

        const failure = await Effect.runPromise(
            provisioner
                .createDiskImage(organization, release)
                .pipe(Effect.flip, Effect.provide(Logger.layer([capture]))),
        );

        expect(failure).toMatchObject({ _tag: "ProvisioningFailed" });
        expect(calls.some((call) => call.startsWith("remove ") && call.includes("/tokens/"))).toBe(true);
        expect(JSON.stringify(failure)).not.toContain(password);
        expect(logs.join("\n")).not.toContain(password);
    });

    it("removes the pull token and its scope map when its password cannot be made", async () => {
        const { provisioner, calls } = azure({ credentialsFail: true });

        const failure = await Effect.runPromise(provisioner.createDiskImage(organization, release).pipe(Effect.flip));

        expect(failure).toMatchObject({ _tag: "ProvisioningFailed" });
        expect(calls).not.toContain("create image");
        expect(calls.some((call) => call.startsWith("remove ") && call.includes("/tokens/"))).toBe(true);
        expect(calls.some((call) => call.startsWith("remove ") && call.includes("/scopeMaps/"))).toBe(true);
    });

    it("removes a disk image found failed and makes a new one under the same name, with no pull token left", async () => {
        const first = azure();
        await Effect.runPromise(first.provisioner.createDiskImage(organization, release));
        const name = (first.dataPlane.find(({ method }) => method === "PUT")?.body as { labels: { name: string } })
            .labels.name;

        const { provisioner, calls, dataPlane } = azure({
            held: [{ id: "disk-image-0", labels: { name }, status: { state: "Failed" } }],
        });
        const id = await Effect.runPromise(provisioner.createDiskImage(organization, release));

        expect(id).toBe("disk-image-1");
        const removal = dataPlane.find(({ method }) => method === "DELETE");
        const creation = dataPlane.find(({ method }) => method === "PUT");
        expect(removal?.url).toContain("/diskimages/disk-image-0");
        expect((creation?.body as { labels: { name: string } }).labels.name).toBe(name);
        expect(calls.indexOf("delete image")).toBeGreaterThanOrEqual(0);
        expect(calls.indexOf("delete image")).toBeLessThan(calls.indexOf("create image"));
        expect(calls.filter((call) => call === "create image")).toHaveLength(1);
        const tokensMade = calls.filter((call) => call.startsWith("make ") && call.includes("/tokens/"));
        const tokensRemoved = calls.filter((call) => call.startsWith("remove ") && call.includes("/tokens/"));
        expect(tokensRemoved.length).toBe(tokensMade.length);
    });
});
