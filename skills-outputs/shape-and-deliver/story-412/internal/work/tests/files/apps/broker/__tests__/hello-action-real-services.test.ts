import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The live tests are only as live as what they import and replace: this reads their source, comments left out.

const sourceOf = (name: string) =>
    readFileSync(join(import.meta.dirname, name), "utf8")
        .split("\n")
        .filter((line) => !line.trim().startsWith("//"))
        .join("\n");

describe("the live tests of the Hello action", () => {
    it("reach the real service their path talks to, with no in-memory implementation, stand-in service, test code host or model double", () => {
        const source = sourceOf("hello-action.live.test.ts");

        for (const double of [
            /in-memory/i,
            /stand-?in/i,
            /code-host\/testing/,
            /startTestCodeHost/,
            /makeInMemory/,
            /\bvi\.(mock|fn|spyOn)\b/,
            /layerFor\(/,
            /AuditLogIgnoring/,
        ]) {
            expect(double.test(source), `the Hello action's live tests use ${String(double)}`).toBe(false);
        }
    });

    it("stop naming a missing setting and never skip", () => {
        const source = sourceOf("hello-action.live.test.ts");
        expect(/skipIf|\.skip\b|\.todo\(/.test(source), "the Hello action's live tests skip").toBe(false);
        expect(source, "the Hello action's live tests do not stop on a missing setting").toContain(
            "bun run azure:live-check",
        );
    });
});
