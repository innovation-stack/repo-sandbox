import { networkActions } from "@repo-sandbox/azure/organization-network";
import { serviceRoles } from "@repo-sandbox/azure/role-ids";

// The permissions of the three custom roles, the one place they are written. A role's id is `azure`'s, so no assignment
// or condition looks one up. An action is allowed only when it is listed: nothing is granted by a wildcard that a later
// Azure release could widen.

/** A custom role as Azure stores it. */
export type RoleDefinition = {
    readonly id: string;
    readonly name: string;
    readonly description: string;
    readonly actions: readonly string[];
    readonly dataActions: readonly string[];
};

const keyVaultSecrets = "Microsoft.KeyVault/vaults/secrets";
const sandboxGroups = "Microsoft.App/sandboxGroups";
const registries = "Microsoft.ContainerRegistry/registries";

/**
 * Creates, changes and deletes the resources of an organization, and assigns the keys and the sandboxes roles; it
 * copies a release into an organization's registry, makes and removes the pull token that reads it, makes a disk
 * image in the organization's sandbox group, and makes, joins and removes the organization's network and its sandbox
 * group's connection to it (`networkActions`, which the provisioner checks the installed role holds at its start). Its
 * only data actions are the disk image's, so it reads no secret and runs
 * no sandbox. Which role it may assign, and to whom, is the condition on its own assignment, never on this definition; its
 * reading of the application registry is the pull role the installer gives it there, never an action listed here.
 */
const provisionerRole: RoleDefinition = {
    ...serviceRoles.provisioning,
    description:
        "Creates, changes and deletes an organization's resource group, vault, diagnostics, log workspace and sandbox group; makes its registry, copies a release into it, makes and removes its pull token, and makes its disk image; makes and removes its virtual network, its subnet and its sandbox group's connection to it.",
    actions: [
        "Microsoft.Resources/subscriptions/resourceGroups/read",
        "Microsoft.Resources/subscriptions/resourceGroups/write",
        "Microsoft.Resources/subscriptions/resourceGroups/delete",
        "Microsoft.KeyVault/vaults/read",
        "Microsoft.KeyVault/vaults/write",
        "Microsoft.KeyVault/vaults/delete",
        "Microsoft.Insights/diagnosticSettings/read",
        "Microsoft.Insights/diagnosticSettings/write",
        "Microsoft.Insights/diagnosticSettings/delete",
        "Microsoft.OperationalInsights/workspaces/read",
        "Microsoft.OperationalInsights/workspaces/write",
        "Microsoft.OperationalInsights/workspaces/delete",
        `${sandboxGroups}/read`,
        `${sandboxGroups}/write`,
        `${sandboxGroups}/delete`,
        `${registries}/read`,
        `${registries}/write`,
        `${registries}/importImage/action`,
        `${registries}/generateCredentials/action`,
        `${registries}/scopeMaps/read`,
        `${registries}/scopeMaps/write`,
        `${registries}/scopeMaps/delete`,
        `${registries}/tokens/read`,
        `${registries}/tokens/write`,
        `${registries}/tokens/delete`,
        ...networkActions,
        "Microsoft.Authorization/roleDefinitions/read",
        "Microsoft.Authorization/roleAssignments/read",
        "Microsoft.Authorization/roleAssignments/write",
        "Microsoft.Authorization/roleAssignments/delete",
    ],
    // Names to confirm with `az provider operation show --namespace Microsoft.App`, which refuses an unknown one when the role is defined.
    dataActions: [
        `${sandboxGroups}/diskImages/read`,
        `${sandboxGroups}/diskImages/write`,
        `${sandboxGroups}/diskImages/delete`,
    ],
};

/** Gets, sets and deletes a secret in a vault it is assigned on, and lists, purges and recovers nothing. */
const keysRole: RoleDefinition = {
    ...serviceRoles.keys,
    description: "Gets, sets and deletes a secret in one vault.",
    actions: [],
    dataActions: [
        `${keyVaultSecrets}/getSecret/action`,
        `${keyVaultSecrets}/setSecret/action`,
        `${keyVaultSecrets}/delete`,
    ],
};

/**
 * What the Run orchestrator may do in the sandbox group it is assigned on. The sandbox service is in preview and its
 * action names are those `az provider operation show --namespace Microsoft.App` lists, and a name Azure does not know
 * is refused when the role is defined; ports, snapshots, image commits, volumes, credentials, disk images and a secret's
 * value are left out. It reads the group itself, which names the regional address of the group's sandbox service.
 */
const runnerRole: RoleDefinition = {
    ...serviceRoles.sandboxes,
    description:
        "Reads one sandbox group, creates, runs and deletes its sandboxes, moves files, reads egress decisions, and sets and deletes its secrets.",
    actions: [`${sandboxGroups}/read`],
    dataActions: [
        `${sandboxGroups}/sandboxes/read`,
        `${sandboxGroups}/sandboxes/write`,
        `${sandboxGroups}/sandboxes/delete`,
        `${sandboxGroups}/sandboxes/executeCommand/action`,
        `${sandboxGroups}/sandboxes/executeShellCommand/action`,
        `${sandboxGroups}/sandboxes/files/read`,
        `${sandboxGroups}/sandboxes/files/write`,
        `${sandboxGroups}/sandboxes/egressDecisions/read`,
        `${sandboxGroups}/secrets/write`,
        `${sandboxGroups}/secrets/delete`,
    ],
};

/** Every role the installer defines. */
export const serviceRoleDefinitions: readonly RoleDefinition[] = [provisionerRole, keysRole, runnerRole];

/** The identities that may receive each role the provisioner grants, as ids: the condition matches the id and not the type. */
export type GrantRecipients = {
    /** Who may receive the keys role: the broker, and on a developer's machine the developer's own account. */
    readonly keys: readonly string[];
    /** Who may receive the sandboxes role: the orchestrator, and on a developer's machine the developer's own account. */
    readonly sandboxes: readonly string[];
};

const guids = (ids: readonly string[]) => `{${ids.join(", ")}}`;

/**
 * Each role with the identities that may hold it, as one clause of the condition; a role with no recipient has no clause.
 * @param side `Request` reads the assignment being written, `Resource` the one being deleted
 * @param recipients who may receive each role
 * @returns the clauses joined by OR
 */
const rolesWithRecipients = (side: "Request" | "Resource", recipients: GrantRecipients) =>
    [
        { role: serviceRoles.keys.id, principals: recipients.keys },
        { role: serviceRoles.sandboxes.id, principals: recipients.sandboxes },
    ]
        .filter(({ principals }) => principals.length > 0)
        .map(
            ({ role, principals }) =>
                `(@${side}[Microsoft.Authorization/roleAssignments:RoleDefinitionId] ForAnyOfAnyValues:GuidEquals ${guids([role])} AND @${side}[Microsoft.Authorization/roleAssignments:PrincipalId] ForAnyOfAnyValues:GuidEquals ${guids(principals)})`,
        )
        .join(" OR ");

/**
 * The condition on the provisioner's own role assignment. A role assignment it writes must give the keys role to a keys
 * recipient or the sandboxes role to a sandboxes recipient, and one it deletes must be such an assignment; any other
 * grant, including one to itself, is refused by Azure. The same recipients are given to the provisioner as settings, so
 * a recipient missing from one of the two is refused at run time.
 * @param recipients who may receive each role
 * @returns the condition, in the version-2.0 syntax Azure's role assignments take
 */
export const provisionerGrantCondition = (recipients: GrantRecipients) =>
    [
        `(!(ActionMatches{'Microsoft.Authorization/roleAssignments/write'}) OR (${rolesWithRecipients("Request", recipients)}))`,
        `(!(ActionMatches{'Microsoft.Authorization/roleAssignments/delete'}) OR (${rolesWithRecipients("Resource", recipients)}))`,
    ].join(" AND ");

/** The version of the condition syntax `provisionerGrantCondition` writes. */
export const conditionVersion = "2.0";
