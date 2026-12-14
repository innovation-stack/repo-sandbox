import { serviceRoles, storageBlobDataContributor } from "@repo-sandbox/azure/role-ids";
import { describe, expect, it } from "vitest";
import { fileStoreGrantCondition, provisionerGrantCondition, serviceRoleDefinitions } from "./roles";

const roleOf = (id: string) => serviceRoleDefinitions.find((role) => role.id === id);
const runner = roleOf(serviceRoles.sandboxes.id);
const provisioner = roleOf(serviceRoles.provisioning.id);
const fileStoreGrant = roleOf(serviceRoles.fileStoreGrant.id);

describe("the sandboxes role", () => {
    it("may read its sandbox group, which names where the group's sandbox service is", () => {
        expect(runner?.actions).toEqual(["Microsoft.App/sandboxGroups/read"]);
    });
});

describe("the provisioner's role", () => {
    it("holds no sandbox action, so it cannot run a sandbox: the sandboxes role stays the orchestrator's", () => {
        expect((provisioner?.dataActions ?? []).filter((action) => action.includes("/sandboxes/"))).toEqual([]);
    });

    it("may give no blob data role at the subscription: its condition admits the keys and the sandboxes roles only", () => {
        const condition = provisionerGrantCondition({ keys: ["broker"], sandboxes: ["orchestrator"] });
        expect(condition).not.toContain(storageBlobDataContributor.id);
    });
});

describe("the file store grant role", () => {
    it("writes and deletes a role assignment and nothing else", () => {
        expect(fileStoreGrant?.actions).toEqual([
            "Microsoft.Authorization/roleAssignments/write",
            "Microsoft.Authorization/roleAssignments/delete",
        ]);
        expect(fileStoreGrant?.dataActions).toEqual([]);
    });

    it("admits, to write and to delete, the blob data role to a workload identity alone", () => {
        const condition = fileStoreGrantCondition();
        expect(condition.split(storageBlobDataContributor.id)).toHaveLength(3);
        expect(condition.split("PrincipalType] StringEqualsIgnoreCase 'ServicePrincipal'")).toHaveLength(3);
    });
});
