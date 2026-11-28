import { ReleaseRepository } from "@repo-sandbox/domain/release/ports";
import { Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";
import type { AddedPackage } from "./contents";
import { release, versionOf, type ReleaseTools } from "./release";

const commit = "1f38dc64aa0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d";
const digest = `sha256:${"a".repeat(64)}`;
const builtAt = new Date("2026-11-12T23:30:00Z");

const dockerfile = [
    "# Holds /opt/repo-sandbox/skills/hello-world/",
    "# Installs git",
    "ARG BASE=oven/bun:1.4.3-slim@sha256:14a223fa35747ec728bce300ef85888bc5f7958164d15bbba6a54b22b52a3288",
].join("\n");

const clean = JSON.stringify({ Results: [{ Vulnerabilities: [], Secrets: [] }] });
const withSecret = JSON.stringify({ Results: [{ Secrets: [{ Severity: "MEDIUM" }] }] });

/** Stub tools that record which steps ran; each test changes the one answer it is about. */
const toolsWith = (answers: {
    uncommitted?: number;
    added?: readonly string[];
    packages?: readonly AddedPackage[];
    report?: string;
}) => {
    const ran: string[] = [];
    const step = <A>(name: string, answer: A) =>
        Effect.sync(() => {
            ran.push(name);
            return answer;
        });
    const tools: ReleaseTools = {
        uncommitted: step("uncommitted", answers.uncommitted ?? 0),
        commit: Effect.succeed(commit),
        dockerfile: Effect.succeed(dockerfile),
        build: (version) => step("build", `repo-sandbox-run:${version}`),
        addedPaths: () =>
            Effect.succeed(answers.added ?? ["/opt/repo-sandbox/", "/opt/repo-sandbox/skills/hello-world/SKILL.md"]),
        addedPackages: () =>
            Effect.succeed({
                packages: answers.packages ?? [
                    { name: "git", needs: ["perl", "libc6"] },
                    { name: "perl", needs: ["libperl5.40"] },
                    { name: "libperl5.40", needs: [] },
                ],
                owned: ["/usr/bin/git", "/usr/lib/git-core"],
            }),
        scan: () => step("scan", answers.report ?? clean),
        publish: () => step("publish", digest),
    };
    return { tools, ran };
};

const run = (tools: ReleaseTools, alreadyRecorded: readonly string[] = []) => {
    const recorded: string[] = [];
    const repository = ReleaseRepository.of({
        isRecorded: (version) => Effect.succeed(alreadyRecorded.includes(version)),
        record: (each) =>
            Effect.sync(() => {
                recorded.push(each.version);
            }),
    });
    return Effect.runPromiseExit(
        release(tools, builtAt).pipe(Effect.provideService(ReleaseRepository, repository)),
    ).then((exit) => ({ exit, recorded }));
};

describe("a release", () => {
    it("is versioned by the UTC day it was built and the commit's short id", () => {
        expect(versionOf(builtAt, commit)).toBe("2026.11.12-1f38dc6");
    });

    it("publishes and records the image when every check passes", async () => {
        const { tools, ran } = toolsWith({});
        const { exit, recorded } = await run(tools);
        expect(Exit.isSuccess(exit)).toBe(true);
        expect(ran).toEqual(["uncommitted", "build", "scan", "publish"]);
        expect(recorded).toEqual(["2026.11.12-1f38dc6"]);
    });

    it("builds nothing from a checkout with uncommitted changes", async () => {
        const { tools, ran } = toolsWith({ uncommitted: 2 });
        const { exit, recorded } = await run(tools);
        expect(Exit.isFailure(exit)).toBe(true);
        expect(ran).toEqual(["uncommitted"]);
        expect(recorded).toEqual([]);
    });

    it("builds and publishes nothing when its version is already recorded", async () => {
        const { tools, ran } = toolsWith({});
        const { exit, recorded } = await run(tools, ["2026.11.12-1f38dc6"]);
        expect(Exit.isFailure(exit)).toBe(true);
        expect(ran).toEqual(["uncommitted"]);
        expect(recorded).toEqual([]);
    });

    it("publishes nothing when the image holds a path the Dockerfile does not name", async () => {
        const { tools, ran } = toolsWith({ added: ["/opt/repo-sandbox/skills/hello-world/SKILL.md", "/root/.env"] });
        const { exit, recorded } = await run(tools);
        expect(Exit.isFailure(exit)).toBe(true);
        expect(ran).not.toContain("publish");
        expect(recorded).toEqual([]);
    });

    it("publishes the files of a named package and of what it needs, through other packages too", async () => {
        const { tools } = toolsWith({
            added: ["/opt/repo-sandbox/skills/hello-world/SKILL.md", "/usr/bin/git", "/usr/lib/git-core/"],
        });
        const { exit } = await run(tools);
        expect(Exit.isSuccess(exit)).toBe(true);
    });

    it("publishes nothing when the image adds a package the Dockerfile neither names nor needs", async () => {
        const { tools, ran } = toolsWith({
            packages: [
                { name: "git", needs: [] },
                { name: "netcat-openbsd", needs: [] },
            ],
        });
        const { exit, recorded } = await run(tools);
        expect(Exit.isFailure(exit)).toBe(true);
        expect(ran).not.toContain("publish");
        expect(recorded).toEqual([]);
    });

    it("publishes nothing when the scan finds a blocking issue", async () => {
        const { tools, ran } = toolsWith({ report: withSecret });
        const { exit, recorded } = await run(tools);
        expect(Exit.isFailure(exit)).toBe(true);
        expect(ran).toEqual(["uncommitted", "build", "scan"]);
        expect(recorded).toEqual([]);
    });

    it("publishes nothing when the scan's report cannot be read", async () => {
        const { tools, ran } = toolsWith({ report: "not json" });
        const { exit } = await run(tools);
        expect(Exit.isFailure(exit)).toBe(true);
        expect(ran).not.toContain("publish");
    });
});
