import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { guardRails } from "./guard-rails";
import { organizationSubnetIdOf } from "./organization-network";
import { namesOf } from "./resource-names";

const first = "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b";
const second = "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a2c";
const subscription = "0f1e2d3c-4b5a-4968-8776-655443322110";

const subnetOf = (organizationId: string) =>
    Effect.gen(function* () {
        const names = yield* namesOf(organizationId);
        return organizationSubnetIdOf(subscription, names.resourceGroup, names);
    });

describe("binding a service to a subnet", () => {
    it("lets an organization's service be bound to its own subnet and refuses another organization's", async () => {
        const own = await Effect.runPromise(subnetOf(first));
        const others = await Effect.runPromise(subnetOf(second));

        await expect(
            Effect.runPromise(guardRails.checkNetworkBinding({ subnetId: own, organizationId: first })),
        ).resolves.toBeUndefined();
        const refused = await Effect.runPromise(
            Effect.flip(guardRails.checkNetworkBinding({ subnetId: others, organizationId: first })),
        );
        expect(refused).toMatchObject({ _tag: "GuardRailRefused", rule: "scope-too-wide" });
    });
});
