import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { SecretRef, secretNameOf } from "./vault";

const project = "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b";
const make = (fields: { kind: string; name?: string; project?: string }) =>
    Schema.decodeUnknownSync(SecretRef)({ project, ...fields });

describe("an integration key's secret in a customer's vault", () => {
    it("is a kind of secret of its own, named for the project and the key's own name", () => {
        const ref = make({ kind: "integration-key", name: "tickets" });

        expect(secretNameOf(ref)).toBe(`${project}-integration-key-tickets`);
        expect(secretNameOf(make({ kind: "code-host-key" }))).toBe(`${project}-code-host-key`);
    });

    it("stays within the 127 characters the vault allows, for the longest name it accepts", () => {
        const longest = `a${"b".repeat(62)}`;

        expect(secretNameOf(make({ kind: "integration-key", name: longest })).length).toBeLessThanOrEqual(127);
        expect(() => make({ kind: "integration-key", name: `${longest}b` })).toThrow();
    });

    it.each(["Tickets", "has space", "under_score", "-leading", "trailing-", "double--dash", ""])(
        "refuses the key name %j, which the vault would not take",
        (name) => {
            expect(() => make({ kind: "integration-key", name })).toThrow();
        },
    );

    it("needs a name for an integration key and allows none for any other kind", () => {
        expect(() => make({ kind: "integration-key" })).toThrow();
        expect(() => make({ kind: "code-host-key", name: "tickets" })).toThrow();
    });
});

describe("the application's own key in the application vault", () => {
    it("is named for its kind alone, and belongs to no project", () => {
        const ref = Schema.decodeSync(SecretRef)({ kind: "application-model-key" });

        expect(secretNameOf(ref)).toBe("application-model-key");
    });

    it("is refused with a project, and any project's secret is refused without one", () => {
        expect(() => make({ kind: "application-model-key" })).toThrow();
        expect(() => Schema.decodeSync(SecretRef)({ kind: "model-credentials" })).toThrow();
    });
});
