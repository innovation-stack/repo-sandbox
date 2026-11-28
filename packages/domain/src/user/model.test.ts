import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { Email, UserDisplayName } from "./model";

const email = Schema.decodeUnknownSync(Email);
const displayName = Schema.decodeUnknownSync(UserDisplayName);

describe("an email", () => {
    it("is trimmed and lower-cased, so two spellings of one address are one value", () => {
        expect(email("  Ada@Example.COM ")).toBe("ada@example.com");
    });

    it.each(["", "ada", "ada@", "@example.com", "a@b@c", "a da@example.com", `${"a".repeat(250)}@b.co`])(
        "refuses %j",
        (value) => {
            expect(() => email(value)).toThrow();
        },
    );
});

describe("a user display name", () => {
    it("accepts a name in any script, up to eighty characters", () => {
        expect(displayName("Ada Lovelace")).toBe("Ada Lovelace");
        expect(displayName("王小明")).toBe("王小明");
        expect(() => displayName("a".repeat(80))).not.toThrow();
    });

    it.each(["", " Ada", "Ada ", "a".repeat(81), "Ada\nLovelace"])("refuses %j", (value) => {
        expect(() => displayName(value)).toThrow();
    });
});
