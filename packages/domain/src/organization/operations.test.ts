import { Effect, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { Organization, OrganizationId, OrganizationName } from "./model";
import { createOrganization } from "./operations";
import { OrganizationDirectory, type NewOrganization } from "./ports";

const id = Schema.decodeSync(OrganizationId)("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b");

const notAsked = Effect.die("creating an organization does not ask this of the store");

/** A store that keeps what each organization is created with; creating is all it is asked. */
const keeping = () => {
    const created: NewOrganization[] = [];
    const directory: OrganizationDirectory["Service"] = {
        create: (organization) =>
            Effect.sync(() => {
                created.push(organization);
                return new Organization({
                    ...organization,
                    id,
                    status: "preparing",
                    failureReason: null,
                    createdAt: new Date(0),
                });
            }),
        addressNamesFrom: () => Effect.succeed(new Set<string>()),
        current: notAsked,
        list: notAsked,
        getBySlug: () => notAsked,
        startRemoval: () => notAsked,
        findByAddressName: () => notAsked,
        isNameFree: () => notAsked,
        move: () => notAsked,
        listPreparing: notAsked,
        listDeleting: notAsked,
        listAwaitingRelease: notAsked,
        finishPreparation: () => notAsked,
        finishRemoval: () => notAsked,
        failRemoval: () => notAsked,
    };
    return { directory, created };
};

describe("creating an organization", () => {
    it("places a new organization with no region chosen in Central India", async () => {
        const { directory, created } = keeping();

        await Effect.runPromise(
            createOrganization(Schema.decodeSync(OrganizationName)("Mumbai Works")).pipe(
                Effect.provideService(OrganizationDirectory, directory),
            ),
        );

        expect(created.map(({ placement }) => ({ cloud: placement.cloud, region: placement.region }))).toEqual([
            { cloud: "azure", region: "centralindia" },
        ]);
    });
});
