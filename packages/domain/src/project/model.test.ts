import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { CodeHostConnection } from "../code-host/model";
import { OrganizationId } from "../organization/model";
import { ProjectId, ProjectName, projectStatusOf } from "./model";

const decode = Schema.decodeSync(ProjectName);
const accepted = (name: string) => () => decode(name);

describe("a project name", () => {
    it.each(["Alpha", "支付系统", "مشروع", "Café 2", "a".repeat(20)])("accepts %s", (name) => {
        expect(accepted(name)).not.toThrow();
    });

    it.each(["", " Alpha", "Alpha ", "a".repeat(21), "Alpha!", "Alpha\tBeta", "🚀"])("refuses %j", (name) => {
        expect(accepted(name)).toThrow();
    });

    it("counts a composed and a decomposed letter alike, so the database sees one name", () => {
        expect(decode("é".repeat(20))).toBe("é".repeat(20));
        expect(accepted("é".repeat(21))).toThrow();
    });
});

describe("an id", () => {
    it("is not interchangeable with another entity's id", () => {
        const organizationId = Schema.decodeSync(OrganizationId)("01900000-0000-7000-8000-000000000000");
        // @ts-expect-error an organization id is not a project id
        const asProject: typeof ProjectId.Type = organizationId;
        expect(asProject).toBe(organizationId);
    });

    it("must be a version 7 uuid", () => {
        expect(() => Schema.decodeSync(ProjectId)("not-an-id")).toThrow();
    });
});

describe("a project's status", () => {
    const connection = (ids: boolean, connectedAt: Date | null) =>
        Schema.decodeSync(CodeHostConnection)({
            appId: ids ? "412873" : null,
            installationId: ids ? "50219338" : null,
            connectedAt,
        });

    it("is configured once the code host is connected", () => {
        expect(projectStatusOf({ codeHost: connection(true, new Date()), deletion: null })).toBe("configured");
    });

    it.each([
        ["no ids kept", connection(false, null)],
        ["ids kept but not yet connected", connection(true, null)],
    ])("needs setup with %s", (_, codeHost) => {
        expect(projectStatusOf({ codeHost, deletion: null })).toBe("needs setup");
    });

    it.each(["deleting", "deletion failed"] as const)(
        "is %s once a deletion has started, whatever the connection",
        (state) => {
            expect(projectStatusOf({ codeHost: connection(true, new Date()), deletion: { state, attempt: 1 } })).toBe(
                state,
            );
        },
    );
});
