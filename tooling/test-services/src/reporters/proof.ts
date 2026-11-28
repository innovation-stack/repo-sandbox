import type { FullResult, Reporter, TestCase, TestResult } from "@playwright/test/reporter";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

// Writes $EVIDENCE_DIR/proof.json in shape-and-deliver's shape, one entry per test from its final attempt. A test passes
// only when it ran and passed: a skipped, fixme or expected-to-fail test never proves a criterion. It names no criterion:
// shape-and-deliver credits a test to one by its title. Each test's video is named by its path relative to EVIDENCE_DIR. axe opens a blank page of its own for every check, and each gets a
// video too, so the test's video is its longest: the screen a person saw.

type ProvedTest = { title: string; acs: string[]; passed: boolean; message?: string; video?: string };

/** shape-and-deliver's proof of what this layer's run showed. */
export default class ProofReporter implements Reporter {
    private readonly tests = new Map<string, ProvedTest>();
    // eslint-disable-next-line no-restricted-properties -- Playwright loads reporters itself; there is no Config root
    private readonly evidence = process.env.EVIDENCE_DIR ?? "test-results";

    onTestEnd(test: TestCase, result: TestResult) {
        const video = result.attachments
            .flatMap((attachment) =>
                attachment.name === "video" && attachment.path !== undefined ? [attachment.path] : [],
            )
            .toSorted((a, b) => statSync(b).size - statSync(a).size)[0];
        const passed = result.status === "passed" && test.expectedStatus === "passed";
        this.tests.set(test.id, {
            title: test
                .titlePath()
                .filter((part) => part !== "")
                .join(" › "),
            acs: [],
            passed,
            ...(passed || result.error?.message === undefined ? {} : { message: result.error.message }),
            ...(video === undefined ? {} : { video: relative(this.evidence, video) }),
        });
    }

    onEnd(_: FullResult) {
        mkdirSync(this.evidence, { recursive: true });
        writeFileSync(
            join(this.evidence, "proof.json"),
            JSON.stringify({ tests: [...this.tests.values()], thresholds: [] }, null, 2),
        );
    }
}
