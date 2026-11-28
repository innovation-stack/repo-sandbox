import { serviceRoles } from "@repo-sandbox/azure/role-ids";
import { describe, expect, it } from "vitest";
import { serviceRoleDefinitions } from "./roles";

const runner = serviceRoleDefinitions.find((role) => role.id === serviceRoles.sandboxes.id);

describe("the sandboxes role", () => {
    it("may read its sandbox group, which names where the group's sandbox service is", () => {
        expect(runner?.actions).toEqual(["Microsoft.App/sandboxGroups/read"]);
    });
});
