import type { Identity } from "@azure/arm-msi";
import { applicationVault, applicationVaultIdOf } from "@repo-sandbox/azure/application-vault";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import type { InstallerClients } from "./clients";
import { identityNames } from "./identities";
import { install, type InstallRequest } from "./install";

// The installer against a stand-in for Azure's management service that keeps what it is asked to make, so a second run
// can be told from a first.

const subscriptionId = "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b";
const request: InstallRequest = {
    subscriptionId,
    location: "centralindia",
    environment: "development",
    standIn: undefined,
    releasePublisher: undefined,
    tenantId: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a2c",
    brokerAddresses: ["203.0.113.7"],
};

const notFound = () => Promise.reject(Object.assign(new Error("not found"), { statusCode: 404 }));

type Kept = Record<string, unknown>;
type CreateById = InstallerClients["resources"]["createOrUpdateById"];

const azure = () => {
    const resources = new Map<string, Kept>();
    const groups = new Set<string>();
    const identities = new Map<string, Identity>();
    const roleDefinitions = new Map<string, Kept>();
    const assignments = new Map<string, { readonly scope: string; readonly body: Kept }>();
    const clients: InstallerClients = {
        providers: {
            get: () => Promise.resolve({ registrationState: "Registered" }),
            register: () => Promise.resolve({}),
        },
        resourceGroups: {
            checkExistence: (name) => Promise.resolve({ body: groups.has(name) }),
            createOrUpdate: (name, group) => {
                groups.add(name);
                return Promise.resolve(group);
            },
        },
        resources: {
            getById: (id) => {
                const found = resources.get(id);
                return found === undefined ? notFound() : Promise.resolve(found);
            },
            createOrUpdateById: (id, _version, resource) => {
                resources.set(id, { ...resource });
                return { pollUntilDone: () => Promise.resolve(resource) } as ReturnType<CreateById>;
            },
        },
        identities: {
            get: (_group, name) => {
                const found = identities.get(name);
                return found === undefined ? notFound() : Promise.resolve(found);
            },
            createOrUpdate: (_group, name, identity) => {
                const made = { ...identity, principalId: `principal-of-${name}` };
                identities.set(name, made);
                return Promise.resolve(made);
            },
        },
        federatedCredentials: {
            get: () => notFound(),
            createOrUpdate: (_group, _identity, _name, credential) => Promise.resolve(credential),
        },
        roleDefinitions: {
            get: (scope, id) => {
                const found = roleDefinitions.get(`${scope}|${id}`);
                return found === undefined ? notFound() : Promise.resolve(found);
            },
            createOrUpdate: (scope, id, definition) => {
                roleDefinitions.set(`${scope}|${id}`, { ...definition });
                return Promise.resolve(definition);
            },
        },
        roleAssignments: {
            get: (scope, name) => {
                const found = assignments.get(`${scope}|${name}`);
                return found === undefined ? notFound() : Promise.resolve(found.body);
            },
            create: (scope, name, assignment) => {
                assignments.set(`${scope}|${name}`, { scope, body: { ...assignment } });
                return Promise.resolve(assignment);
            },
        },
    };
    return { clients, resources, assignments };
};

const installed = (stand: ReturnType<typeof azure>) => Effect.runPromise(install(stand.clients, request));

describe("the installer run on a subscription", () => {
    it("makes the application vault, lets the broker's identity read its secrets and nothing else, and changes nothing when run again", async () => {
        const stand = azure();
        const vaultId = applicationVaultIdOf(subscriptionId);

        const first = await installed(stand);

        expect(first).toContain("created the application vault");
        expect(stand.resources.get(vaultId)?.properties).toMatchObject({
            enableRbacAuthorization: true,
            networkAcls: { defaultAction: "Deny", ipRules: [{ value: "203.0.113.7" }] },
        });
        const onTheVault = [...stand.assignments.values()].filter((each) => each.scope === vaultId);
        expect(onTheVault).toHaveLength(1);
        expect(onTheVault[0]?.body.principalId).toBe(`principal-of-${identityNames.broker}`);
        expect(String(onTheVault[0]?.body.roleDefinitionId)).toMatch(
            new RegExp(`/roleDefinitions/${applicationVault.secretsUserRoleId}$`),
        );

        const again = await installed(stand);

        expect(again).toEqual([]);
    });
});
