import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { blockingFindings } from "./scan";

const reportOf = (vulnerabilities: readonly { Severity: string; FixedVersion?: string }[]) =>
    JSON.stringify({ Results: [{ Vulnerabilities: vulnerabilities }, { Vulnerabilities: null }] });

describe("what blocks a release", () => {
    it.each([
        ["a critical weakness with a fix", { Severity: "CRITICAL", FixedVersion: "1.2.4" }, 1],
        ["a high weakness with a fix", { Severity: "HIGH", FixedVersion: "3.0.1" }, 1],
        ["a high weakness with no fix yet", { Severity: "HIGH", FixedVersion: "" }, 0],
        ["a high weakness the scanner gives no fixed version", { Severity: "HIGH" }, 0],
        ["a medium weakness with a fix", { Severity: "MEDIUM", FixedVersion: "2.0.0" }, 0],
    ])("%s", async (_, found, blocking) => {
        const counted = await Effect.runPromise(blockingFindings(reportOf([found])));
        expect(counted.weaknesses).toBe(blocking);
    });

    it("counts every key, token or password found, whatever its severity", async () => {
        const report = JSON.stringify({ Results: [{ Secrets: [{ Severity: "LOW" }, { Severity: "CRITICAL" }] }] });
        expect(await Effect.runPromise(blockingFindings(report))).toEqual({ weaknesses: 0, secrets: 2 });
    });

    it("finds nothing in a report with no results", async () => {
        expect(await Effect.runPromise(blockingFindings("{}"))).toEqual({ weaknesses: 0, secrets: 0 });
    });
});
