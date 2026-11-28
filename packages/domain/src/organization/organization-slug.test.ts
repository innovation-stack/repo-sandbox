import { Effect, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { nextFreeSlug, OrganizationName, slugOf } from "./model";
import { makeOrganizationSlug } from "./operations";

const named = Schema.decodeSync(OrganizationName);

describe("an organization's address name", () => {
    it("is billing-team for the name Billing Team", () => {
        expect(Effect.runSync(makeOrganizationSlug(named("Billing Team"), new Set()))).toBe("billing-team");
    });

    it("is billing-team-2 for the name Billing  Team with two spaces when billing-team is taken", () => {
        expect(Effect.runSync(makeOrganizationSlug(named("Billing  Team"), new Set(["billing-team"])))).toBe(
            "billing-team-2",
        );
    });

    it("is refused as a word the product uses for the name Api", () => {
        const refusal = Effect.runSync(Effect.flip(makeOrganizationSlug(named("Api"), new Set())));

        expect(refusal._tag).toBe("OrganizationSlugReserved");
    });
});

describe("the address name a name makes", () => {
    it.each([
        ["Café Déjà 2", "cafe-deja-2"],
        ["支付 Team", "team"],
    ])("of %j is %j", (name, slug) => {
        expect(slugOf(name)).toBe(slug);
    });
});

describe("the next free address name", () => {
    it("is -3 when billing-team and billing-team-2 are taken", () => {
        expect(nextFreeSlug("billing-team", new Set(["billing-team", "billing-team-2"]))).toBe("billing-team-3");
    });
});
