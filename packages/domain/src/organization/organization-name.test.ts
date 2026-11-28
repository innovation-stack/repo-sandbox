import { ProjectName } from "../project/model";
import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { OrganizationName } from "./model";

describe("an organization name", () => {
    it("of 21 characters or more is refused, as a project name of that length is", () => {
        const name = "A".repeat(21);

        expect(() => Schema.decodeSync(ProjectName)(name)).toThrow();
        expect(() => Schema.decodeSync(OrganizationName)(name)).toThrow();
    });
});
