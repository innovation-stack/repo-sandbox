import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { guardRails } from "../src/guard-rails";

// The guard rail every pull token passes before anything is made: what a token for an organization's registry may do.

const refusalOf = (actions: readonly string[]) => Effect.runSync(Effect.flip(guardRails.checkPullToken({ actions })));

describe("the pull token", () => {
    it("is let through only when it reads the content of one repository and nothing else", () => {
        expect(Effect.runSync(guardRails.checkPullToken({ actions: ["repositories/run/content/read"] }))).toBe("run");
    });

    it.each([
        ["writes", ["repositories/run/content/read", "repositories/run/content/write"]],
        ["deletes", ["repositories/run/content/delete"]],
        ["reads every repository", ["repositories/*/content/read"]],
        ["reads two repositories", ["repositories/run/content/read", "repositories/other/content/read"]],
        ["does nothing at all", []],
    ])("is refused as too wide when it %s", (_, actions) => {
        expect(refusalOf(actions)).toMatchObject({ _tag: "GuardRailRefused", rule: "token-too-wide" });
    });
});
