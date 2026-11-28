import { describe, expect, it } from "vitest";
import { applicationVaultNameOf } from "./application-vault";

describe("the application vault's name", () => {
    it("is one Key Vault takes: 3 to 24 characters, starting with a letter, with no double dash", () => {
        const name = applicationVaultNameOf("0197A1B2-7C3D-7E4F-8A5B-6C7D8E9F0A1B");

        expect(name).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
        expect(name.length).toBeGreaterThanOrEqual(3);
        expect(name.length).toBeLessThanOrEqual(24);
    });

    it("is the same for a subscription however its id is written, and differs between subscriptions", () => {
        expect(applicationVaultNameOf("0197A1B2-7C3D-7E4F-8A5B-6C7D8E9F0A1B")).toBe(
            applicationVaultNameOf("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b"),
        );
        expect(applicationVaultNameOf("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b")).not.toBe(
            applicationVaultNameOf("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1c"),
        );
    });
});
