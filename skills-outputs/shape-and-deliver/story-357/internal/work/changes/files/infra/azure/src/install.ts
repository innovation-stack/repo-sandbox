import { applicationRegistry, applicationRegistryIdOf } from "@repo-sandbox/azure/application-registry";
import { applicationVault, applicationVaultIdOf } from "@repo-sandbox/azure/application-vault";
import type { Principal } from "@repo-sandbox/azure/principal";
import { organizationFileStore, fileStoresScopeOf } from "@repo-sandbox/azure/organization-file-store";
import { assignmentNameOf, serviceRoles } from "@repo-sandbox/azure/role-ids";
import {
    hardenedSecretStore,
    secretStoreBreaches,
    type SecretStoreProperties,
} from "@repo-sandbox/azure/secret-store-rules";
import { Effect, Schedule, Schema } from "effect";
import type { InstallerClients } from "./clients";
import {
    identityNames,
    serviceIdentitiesResourceGroup,
    platformTagsOf,
    type ApplicationEnvironment,
} from "./identities";
import { requiredProviders } from "./providers";
import {
    conditionVersion,
    fileStoreGrantCondition,
    provisionerGrantCondition,
    serviceRoleDefinitions,
    type RoleDefinition,
} from "./roles";

/** Azure answered a call with a failure. It holds the step, Azure's status and code, and never its message. */
export class InstallFailed extends Schema.TaggedError<InstallFailed>()("InstallFailed", {
    step: Schema.String,
    status: Schema.UndefinedOr(Schema.Finite),
    code: Schema.UndefinedOr(Schema.String),
}) {}

/** What one installation is for. */
export type InstallRequest = {
    readonly subscriptionId: string;
    readonly location: string;
    /** The application environment the identities and roles are installed for, which its resources are tagged with. */
    readonly environment: ApplicationEnvironment;
    /** A developer's own account, which stands in for the broker, the orchestrator and the provisioner on their machine; none in a deployment. */
    readonly standIn: { readonly objectId: string } | undefined;
    /**
     * The subject of the GitHub token the release workflow signs in with as the release identity, such as
     * `repo:<owner>/<repository>:environment:release`; none where releases are published only from a developer's machine.
     */
    readonly releasePublisher: string | undefined;
    /** The directory the application vault's roles are checked in. */
    readonly tenantId: string;
    /** The addresses the broker calls from; the application vault answers no other, and none is refused. */
    readonly brokerAddresses: readonly string[];
};

const statusOf = (error: unknown) =>
    typeof error === "object" && error !== null && "statusCode" in error && typeof error.statusCode === "number"
        ? error.statusCode
        : undefined;

const codeOf = (error: unknown) =>
    typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
        ? error.code
        : undefined;

const call = <A>(step: string, run: () => Promise<A>) =>
    Effect.tryPromise({
        try: run,
        catch: (error) => new InstallFailed({ step, status: statusOf(error), code: codeOf(error) }),
    });

/** Reads something Azure may not have: a 404 is the answer "not there", not a failure. */
const find = <A>(step: string, run: () => Promise<A>) =>
    call(step, run).pipe(
        Effect.map((found): A | undefined => found),
        Effect.catchIf(
            (failure) => failure.status === 404,
            () => Effect.succeed(undefined),
        ),
    );

const sameWithoutSpaces = (left: string | undefined, right: string | undefined) =>
    (left ?? "").replaceAll(/\s+/g, "") === (right ?? "").replaceAll(/\s+/g, "");

const registered = (state: string | undefined) => state === "Registered";

const registerProviders = (clients: InstallerClients) =>
    Effect.forEach(requiredProviders, (namespace) =>
        Effect.gen(function* () {
            const present = yield* call(`provider ${namespace}`, () => clients.providers.get(namespace));
            if (registered(present.registrationState)) {
                return [];
            }
            yield* call(`provider ${namespace}`, () => clients.providers.register(namespace));
            // Registering takes a while; later steps need it done.
            yield* call(`provider ${namespace}`, () => clients.providers.get(namespace)).pipe(
                Effect.filterOrFail(
                    (now) => registered(now.registrationState),
                    () =>
                        new InstallFailed({ step: `provider ${namespace}`, status: undefined, code: "NotRegistered" }),
                ),
                Effect.retry({ schedule: Schedule.spaced("5 seconds"), times: 60 }),
            );
            return [`registered ${namespace}`];
        }),
    ).pipe(Effect.map((changes) => changes.flat()));

const ensureResourceGroup = (clients: InstallerClients, request: InstallRequest, name: string) =>
    Effect.gen(function* () {
        const exists = yield* call(`resource group ${name}`, () => clients.resourceGroups.checkExistence(name));
        if (exists.body) {
            return [];
        }
        yield* call(`resource group ${name}`, () =>
            clients.resourceGroups.createOrUpdate(name, {
                location: request.location,
                tags: platformTagsOf(request.environment),
            }),
        );
        return [`created ${name}`];
    });

/** An identity's principal id, and whether this run made it. */
const ensureIdentity = (clients: InstallerClients, request: InstallRequest, name: string) =>
    Effect.gen(function* () {
        const present = yield* find(name, () => clients.identities.get(serviceIdentitiesResourceGroup, name));
        if (present !== undefined) {
            return { principalId: present.principalId ?? "", changes: [] as readonly string[] };
        }
        const made = yield* call(name, () =>
            clients.identities.createOrUpdate(serviceIdentitiesResourceGroup, name, {
                location: request.location,
                tags: platformTagsOf(request.environment),
            }),
        );
        return { principalId: made.principalId ?? "", changes: [`created ${name}`] };
    });

const permissionsOf = (role: RoleDefinition) => [
    { actions: [...role.actions], notActions: [], dataActions: [...role.dataActions], notDataActions: [] },
];

const normalized = (
    permissions:
        | readonly { actions?: string[]; notActions?: string[]; dataActions?: string[]; notDataActions?: string[] }[]
        | undefined,
) =>
    JSON.stringify(
        (permissions ?? []).map((each) => ({
            actions: [...(each.actions ?? [])].sort(),
            notActions: [...(each.notActions ?? [])].sort(),
            dataActions: [...(each.dataActions ?? [])].sort(),
            notDataActions: [...(each.notDataActions ?? [])].sort(),
        })),
    );

const ensureRole = (clients: InstallerClients, scope: string, role: RoleDefinition) =>
    Effect.gen(function* () {
        const present = yield* find(role.name, () => clients.roleDefinitions.get(scope, role.id));
        const wanted = permissionsOf(role);
        if (
            present?.roleName === role.name &&
            present.description === role.description &&
            normalized(present.permissions) === normalized(wanted) &&
            JSON.stringify(present.assignableScopes) === JSON.stringify([scope])
        ) {
            return [];
        }
        yield* call(role.name, () =>
            clients.roleDefinitions.createOrUpdate(scope, role.id, {
                roleName: role.name,
                description: role.description,
                roleType: "CustomRole",
                permissions: wanted,
                assignableScopes: [scope],
            }),
        );
        return [`${present === undefined ? "created" : "updated"} ${role.name}`];
    });

const ensureProvisionerAssignment = (
    clients: InstallerClients,
    scope: string,
    principal: Principal,
    condition: string,
    roleId: string = serviceRoles.provisioning.id,
) =>
    Effect.gen(function* () {
        const name = assignmentNameOf(scope, principal.id, roleId);
        const present = yield* find("the provisioner's role", () => clients.roleAssignments.get(scope, name));
        if (
            present !== undefined &&
            sameWithoutSpaces(present.condition, condition) &&
            present.principalId?.toLowerCase() === principal.id.toLowerCase()
        ) {
            return [];
        }
        yield* call("the provisioner's role", () =>
            clients.roleAssignments.create(scope, name, {
                roleDefinitionId: `/subscriptions/${scope.split("/")[2]}/providers/Microsoft.Authorization/roleDefinitions/${roleId}`,
                principalId: principal.id,
                principalType: principal.type,
                condition,
                conditionVersion,
            }),
        );
        return [`assigned the provisioner's role to ${principal.id}`];
    });

/**
 * The application registry, Basic tier, with neither its admin account nor anonymous pull, so only a signed-in identity
 * holding a role on it can push or pull. One that drifted from that is set back.
 * @returns the registry's resource id, and what this run changed
 */
const ensureRegistry = (clients: InstallerClients, request: InstallRequest) =>
    Effect.gen(function* () {
        const id = applicationRegistryIdOf(request.subscriptionId);
        const present = yield* find("application registry", () =>
            clients.resources.getById(id, applicationRegistry.apiVersion),
        );
        if (
            present?.sku?.name === "Basic" &&
            present.properties?.adminUserEnabled !== true &&
            present.properties?.anonymousPullEnabled !== true
        ) {
            return { id, changes: [] as readonly string[] };
        }
        yield* call("application registry", () =>
            clients.resources
                .createOrUpdateById(id, applicationRegistry.apiVersion, {
                    location: request.location,
                    sku: { name: "Basic" },
                    properties: { adminUserEnabled: false, anonymousPullEnabled: false },
                    tags: platformTagsOf(request.environment),
                })
                .pollUntilDone(),
        );
        return { id, changes: [`${present === undefined ? "created" : "updated"} the application registry`] };
    });

/**
 * Gives one of Azure's built-in roles on a resource, and so nothing beyond it, to one identity.
 * @param scope the resource the role applies to, as its resource id
 * @param principal who receives it
 * @param roleId the built-in role's id
 * @param step what the assignment is for, which a failure names
 * @returns what this run changed
 */
const ensureBuiltInAssignment = (
    clients: InstallerClients,
    request: InstallRequest,
    scope: string,
    principal: Principal,
    roleId: string,
    step: string,
) =>
    Effect.gen(function* () {
        const name = assignmentNameOf(scope, principal.id, roleId);
        const present = yield* find(step, () => clients.roleAssignments.get(scope, name));
        if (present?.principalId?.toLowerCase() === principal.id.toLowerCase()) {
            return [];
        }
        yield* call(step, () =>
            clients.roleAssignments.create(scope, name, {
                roleDefinitionId: `/subscriptions/${request.subscriptionId}/providers/Microsoft.Authorization/roleDefinitions/${roleId}`,
                principalId: principal.id,
                principalType: principal.type,
            }),
        );
        return [`assigned ${step} to ${principal.id}`];
    });

/**
 * Gives one of Azure's built-in roles on the application registry, and so nothing beyond it, to one identity: the push
 * role to whoever publishes a release, and the pull role to the provisioner, which copies a release out of it.
 */
const ensureRegistryAssignment = (
    clients: InstallerClients,
    request: InstallRequest,
    registryId: string,
    principal: Principal,
    role: "push" | "pull",
) =>
    ensureBuiltInAssignment(
        clients,
        request,
        registryId,
        principal,
        role === "push" ? applicationRegistry.pushRoleId : applicationRegistry.pullRoleId,
        `the registry's ${role} role`,
    );

/** A single address Azure may answer with its `/32` range, which means the same: both are compared without it. */
const withoutSingleRange = (address: unknown) => (typeof address === "string" ? address.replace(/\/32$/, "") : "");

/** The addresses a vault's firewall lets through, as the properties Azure answers hold them. */
const addressesOf = (properties: SecretStoreProperties | undefined): readonly string[] => {
    const acls = properties?.networkAcls;
    const rules = typeof acls === "object" && acls !== null && "ipRules" in acls ? acls.ipRules : undefined;
    return Array.isArray(rules)
        ? rules.map((rule: unknown) =>
              withoutSingleRange(typeof rule === "object" && rule !== null && "value" in rule ? rule.value : undefined),
          )
        : [];
};

/**
 * The application vault, made the way every secret store is: access by role only, deletion recoverable and never
 * purgeable, and every address refused but the broker's. One that drifted from that, or from the directory and the
 * addresses named, is set back. It holds no secret: an operator puts the model's key there.
 * @returns the vault's resource id, and what this run changed; or `InstallFailed` when the addresses break the lock-down
 */
const ensureApplicationVault = (clients: InstallerClients, request: InstallRequest) =>
    Effect.gen(function* () {
        const id = applicationVaultIdOf(request.subscriptionId);
        const properties = hardenedSecretStore({
            tenantId: request.tenantId,
            brokerAddresses: request.brokerAddresses,
            recovering: false,
        });
        if (secretStoreBreaches(properties).length > 0) {
            return yield* new InstallFailed({
                step: "application vault",
                status: undefined,
                code: "AZURE_BROKER_ADDRESSES is empty or holds an address that is no IPv4 address or range of at most 65,536",
            });
        }
        const present = yield* find("application vault", () =>
            clients.resources.getById(id, applicationVault.apiVersion),
        );
        const held: SecretStoreProperties | undefined = present?.properties;
        if (
            present !== undefined &&
            secretStoreBreaches(held).length === 0 &&
            typeof held?.tenantId === "string" &&
            held.tenantId.toLowerCase() === request.tenantId.toLowerCase() &&
            JSON.stringify([...addressesOf(held)].sort()) ===
                JSON.stringify(request.brokerAddresses.map(withoutSingleRange).sort())
        ) {
            return { id, changes: [] as readonly string[] };
        }
        yield* call("application vault", () =>
            clients.resources
                .createOrUpdateById(id, applicationVault.apiVersion, {
                    location: request.location,
                    properties,
                    tags: platformTagsOf(request.environment),
                })
                .pollUntilDone(),
        );
        return { id, changes: [`${present === undefined ? "created" : "updated"} the application vault`] };
    });

/** GitHub's token issuer, and the audience Azure takes a federated token for. */
const github = { issuer: "https://token.actions.githubusercontent.com", audiences: ["api://AzureADTokenExchange"] };
const releaseCredentialName = "github-release";

/** Lets the release workflow sign in as the release identity with GitHub's token, so no password is stored anywhere. */
const ensureReleasePublisher = (clients: InstallerClients, subject: string) =>
    Effect.gen(function* () {
        const present = yield* find("the release identity's GitHub sign-in", () =>
            clients.federatedCredentials.get(
                serviceIdentitiesResourceGroup,
                identityNames.release,
                releaseCredentialName,
            ),
        );
        if (
            present?.issuer === github.issuer &&
            present.subject === subject &&
            JSON.stringify(present.audiences) === JSON.stringify(github.audiences)
        ) {
            return [];
        }
        yield* call("the release identity's GitHub sign-in", () =>
            clients.federatedCredentials.createOrUpdate(
                serviceIdentitiesResourceGroup,
                identityNames.release,
                releaseCredentialName,
                { issuer: github.issuer, subject, audiences: [...github.audiences] },
            ),
        );
        return ["let the release workflow sign in as the release identity"];
    });

/**
 * Sets up a subscription once: registers every resource provider the product needs, makes the four identities, defines
 * the four custom roles at their fixed ids, and assigns the provisioner's role, limited by a condition to giving the
 * broker's role to the broker and the runner's role to the orchestrator, and its grant role at the file stores' resource
 * group alone, limited by a condition to giving the blob data role to a workload identity. It creates the application registry, lets the
 * release identity push to it and the provisioner pull from it, and lets the release workflow sign in as that identity
 * when a subject is named. It creates the application vault and lets the broker's identity read its secrets, with Azure's
 * built-in role that reads a secret's value and nothing else. Every
 * step reads before it writes, so a second run writes nothing. It calls Azure's management service only.
 * @param clients Azure's management clients, signed in as the installer
 * @param request the subscription, the region, on a developer's machine the account that stands in, the release
 * workflow's subject when it publishes, and the directory and the broker's addresses the application vault is made with
 * @returns what this run changed, empty when the subscription was already set up; or `InstallFailed`
 */
export const install = Effect.fn("Installer.install")(function* (clients: InstallerClients, request: InstallRequest) {
    const scope = `/subscriptions/${request.subscriptionId}`;
    const changes: string[] = [];
    changes.push(...(yield* registerProviders(clients)));
    changes.push(...(yield* ensureResourceGroup(clients, request, serviceIdentitiesResourceGroup)));
    const provisioner = yield* ensureIdentity(clients, request, identityNames.provisioner);
    const broker = yield* ensureIdentity(clients, request, identityNames.broker);
    const orchestrator = yield* ensureIdentity(clients, request, identityNames.orchestrator);
    const release = yield* ensureIdentity(clients, request, identityNames.release);
    changes.push(...provisioner.changes, ...broker.changes, ...orchestrator.changes, ...release.changes);
    for (const role of serviceRoleDefinitions) {
        changes.push(...(yield* ensureRole(clients, scope, role)));
    }
    const standIn = request.standIn === undefined ? [] : [request.standIn.objectId];
    const condition = provisionerGrantCondition({
        keys: [broker.principalId, ...standIn],
        sandboxes: [orchestrator.principalId, ...standIn],
    });
    changes.push(
        ...(yield* ensureProvisionerAssignment(
            clients,
            scope,
            { id: provisioner.principalId, type: "ServicePrincipal" },
            condition,
        )),
    );
    if (request.standIn !== undefined) {
        changes.push(
            ...(yield* ensureProvisionerAssignment(
                clients,
                scope,
                { id: request.standIn.objectId, type: "User" },
                condition,
            )),
        );
    }
    // The file stores' resource group is made here and not by an organization's preparation, so the grant role can be
    // assigned at it: Azure then lets the provisioner give the blob data role to a workload identity inside this group
    // and refuses it everywhere else.
    changes.push(...(yield* ensureResourceGroup(clients, request, organizationFileStore.resourceGroup)));
    const fileStoreScope = fileStoresScopeOf(request.subscriptionId);
    for (const holder of [
        { id: provisioner.principalId, type: "ServicePrincipal" } satisfies Principal,
        ...(request.standIn === undefined ? [] : [{ id: request.standIn.objectId, type: "User" } satisfies Principal]),
    ]) {
        changes.push(
            ...(yield* ensureProvisionerAssignment(
                clients,
                fileStoreScope,
                holder,
                fileStoreGrantCondition(),
                serviceRoles.fileStoreGrant.id,
            )),
        );
    }
    changes.push(...(yield* ensureResourceGroup(clients, request, applicationRegistry.resourceGroup)));
    const registry = yield* ensureRegistry(clients, request);
    changes.push(...registry.changes);
    changes.push(
        ...(yield* ensureRegistryAssignment(
            clients,
            request,
            registry.id,
            { id: release.principalId, type: "ServicePrincipal" },
            "push",
        )),
        ...(yield* ensureRegistryAssignment(
            clients,
            request,
            registry.id,
            { id: provisioner.principalId, type: "ServicePrincipal" },
            "pull",
        )),
    );
    if (request.standIn !== undefined) {
        changes.push(
            // The push role holds the pull role's rights, so the developer's account, standing in for the provisioner too, needs no more.
            ...(yield* ensureRegistryAssignment(
                clients,
                request,
                registry.id,
                { id: request.standIn.objectId, type: "User" },
                "push",
            )),
        );
    }
    changes.push(...(yield* ensureResourceGroup(clients, request, applicationVault.resourceGroup)));
    const vault = yield* ensureApplicationVault(clients, request);
    changes.push(...vault.changes);
    for (const reader of [
        { id: broker.principalId, type: "ServicePrincipal" } satisfies Principal,
        ...(request.standIn === undefined ? [] : [{ id: request.standIn.objectId, type: "User" } satisfies Principal]),
    ]) {
        changes.push(
            ...(yield* ensureBuiltInAssignment(
                clients,
                request,
                vault.id,
                reader,
                applicationVault.secretsUserRoleId,
                "the application vault's secrets role",
            )),
        );
    }
    if (request.releasePublisher !== undefined) {
        changes.push(...(yield* ensureReleasePublisher(clients, request.releasePublisher)));
    }
    return changes;
});
