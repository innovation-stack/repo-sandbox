import { fileStoreActions } from "@repo-sandbox/azure/organization-file-store";
import { networkActions } from "@repo-sandbox/azure/organization-network";
import { serviceRoles } from "@repo-sandbox/azure/role-ids";
import { ProvisioningFailed } from "@repo-sandbox/domain/organization/errors";
import type { FailureReason } from "@repo-sandbox/domain/organization/model";
import type { OrganizationProvisioner } from "@repo-sandbox/domain/organization/ports";
import { Effect, Schema } from "effect";
import type { AzureCallFailed, makeAzureDoor } from "./door";

/** A role the installer defines is missing from the subscription, so the installer has not run there; it holds how many, never which. */
class ServiceRolesNotInstalled extends Schema.TaggedError<ServiceRolesNotInstalled>()("ServiceRolesNotInstalled", {
    missing: Schema.Int,
}) {}

/**
 * The provisioner's installed role lacks an action it needs: the installer has run, but with an older definition of the
 * role. It holds the action's name, which is the product's own and no customer's, never anything of the organization.
 */
export class ServiceRolePermissionMissing extends Schema.TaggedError<ServiceRolePermissionMissing>()(
    "ServiceRolePermissionMissing",
    { permission: Schema.String },
) {}

type Door = Pick<ReturnType<typeof makeAzureDoor>, "roleDefinitionActions">;

/**
 * Checks, by their fixed ids, that the three roles the installer defines exist in the subscription, and that the
 * provisioner's holds every action of the organization's network and file store. It installs nothing: a missing role or action is the
 * installer's to make, and the one missing is named.
 * @param door the door to Azure's management service
 * @param subscriptionId the subscription the provisioner works in
 * @returns a check to run at start and before each preparation; it fails with `ServiceRolesNotInstalled`,
 * `ServiceRolePermissionMissing` naming the first action lacking, or `AzureCallFailed` when Azure did not answer
 */
export const makeServiceRolesCheck = (door: Door, subscriptionId: string) =>
    Effect.fn("ServiceRolesCheck.check")(function* () {
        const scope = `/subscriptions/${subscriptionId}`;
        const found = yield* Effect.forEach(Object.values(serviceRoles), (role) =>
            door
                .roleDefinitionActions({ scope, roleDefinitionId: role.id })
                .pipe(Effect.map((actions) => ({ role, actions }))),
        );
        const missing = found.filter(({ actions }) => actions === undefined).length;
        if (missing > 0) {
            return yield* new ServiceRolesNotInstalled({ missing });
        }
        const held = new Set(
            (found.find(({ role }) => role.id === serviceRoles.provisioning.id)?.actions ?? []).map((action) =>
                action.toLowerCase(),
            ),
        );
        const lacking = [...networkActions, ...fileStoreActions].find((action) => !held.has(action.toLowerCase()));
        if (lacking !== undefined) {
            return yield* new ServiceRolePermissionMissing({ permission: lacking });
        }
    });

/** The reason an Azure failure comes to: the closed set's, never Azure's message. */
export const reasonOf = (
    failure: ServiceRolesNotInstalled | ServiceRolePermissionMissing | AzureCallFailed,
): typeof FailureReason.Type => {
    if (failure instanceof ServiceRolesNotInstalled || failure instanceof ServiceRolePermissionMissing) {
        return "misconfigured";
    }
    if (failure.status === 401) {
        return "unauthorized";
    }
    return failure.status === 403 ? "forbidden" : "unreachable";
};

/**
 * The check as the provisioner reports its failure: the organization fails as misconfigured when the installer has not run.
 * @param check the service roles check
 */
export const checkedAsProvisioningFailure = (check: ReturnType<typeof makeServiceRolesCheck>) =>
    check().pipe(Effect.mapError((failure) => new ProvisioningFailed({ reason: reasonOf(failure) })));

/**
 * A provisioner that checks that the service roles exist before it prepares anything for an organization or gives it a
 * release, and does nothing when the installer has not run: the organization fails as misconfigured. A removal is asked how far it is at every
 * pass, so it is not checked here: the provider runs the check before it requests a removal.
 * @param provisioner the provider that makes and removes the organization's resources
 * @param check the service roles check
 * @returns the same provisioner, its preparation behind the check
 */
export const behindServiceRolesCheck = (
    provisioner: OrganizationProvisioner["Service"],
    check: ReturnType<typeof makeServiceRolesCheck>,
): OrganizationProvisioner["Service"] => {
    const checked = checkedAsProvisioningFailure(check);
    return {
        ...provisioner,
        prepare: (organization, kind) => checked.pipe(Effect.andThen(provisioner.prepare(organization, kind))),
        copyRelease: (organization, release) =>
            checked.pipe(Effect.andThen(provisioner.copyRelease(organization, release))),
        createDiskImage: (organization, release) =>
            checked.pipe(Effect.andThen(provisioner.createDiskImage(organization, release))),
    };
};
