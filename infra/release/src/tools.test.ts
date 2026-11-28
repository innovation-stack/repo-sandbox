import { ReleaseRepository } from "@repo-sandbox/domain/release/ports";
import { BunServices } from "@effect/platform-bun";
import { Effect } from "effect";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { heldPathsOf, installedPackagesOf, unheldPaths, unlistedPackages } from "./contents";
import { release, type ReleaseTools } from "./release";
import { blockingFindings } from "./scan";
import { makeReleaseTools } from "./tools";

// These tests build the real run image with Docker, through the build's own steps, and read what it holds. Nothing is
// pushed: the registry is never reached, so any subscription id names it.

const repositoryRoot = new URL("../../..", import.meta.url).pathname;
const skill = ".agents/skills/hello-world";
const dockerfile = await Bun.file(new URL("../Dockerfile", import.meta.url)).text();
const base = /^ARG BASE=(\S+)$/m.exec(dockerfile)?.[1] ?? "";

const minutes = 60_000;

/** Runs a program to its end and gives its exit code and what it printed. */
const shell = (command: readonly string[], cwd = repositoryRoot) => {
    const done = Bun.spawnSync([...command], { cwd, stdout: "pipe", stderr: "pipe" });
    return { exitCode: done.exitCode, stdout: done.stdout.toString() };
};

/** Every file under a folder, relative to it, hidden ones included. */
const filesUnder = (folder: string) => [...new Bun.Glob("**/*").scanSync({ cwd: folder, dot: true, onlyFiles: true })];

let tools: ReleaseTools;
let commit: string;
let image: string;
let added: readonly string[];
let packages: Effect.Success<ReturnType<ReleaseTools["addedPackages"]>>;
const scratch = mkdtempSync(join(tmpdir(), "repo-sandbox-release-"));
/** The image's skills folder, copied out of it. */
const skills = join(scratch, "skills");
/** The skill as committed. */
const committed = join(scratch, "committed");
const madeImages: string[] = [];

beforeAll(async () => {
    tools = await Effect.runPromise(
        makeReleaseTools("00000000-0000-0000-0000-000000000000").pipe(Effect.provide(BunServices.layer)),
    );
    commit = await Effect.runPromise(tools.commit);
    image = await Effect.runPromise(tools.build(`test-${String(Date.now())}`, commit));
    madeImages.push(image);
    added = await Effect.runPromise(tools.addedPaths(image, base));
    packages = await Effect.runPromise(tools.addedPackages(image, base));

    const container = shell(["docker", "create", "--platform", "linux/amd64", image]).stdout.trim();
    shell(["docker", "cp", `${container}:/opt/repo-sandbox/skills/.`, skills]);
    shell(["docker", "rm", container]);

    const archive = join(scratch, "committed.tar");
    // A step that fails here leaves a folder empty, which the tests below report.
    shell(["git", "archive", "--format=tar", "--output", archive, commit, "--", skill]);
    shell(["mkdir", "-p", committed]);
    shell(["tar", "-xf", archive, "-C", committed]);
}, 30 * minutes);

afterAll(() => {
    for (const each of madeImages) {
        shell(["docker", "image", "rm", "--force", each]);
    }
    rmSync(scratch, { recursive: true, force: true });
});

describe("the run image", () => {
    it(
        "holds the hello-world skill as committed and no other skill",
        async () => {
            expect(readdirSync(skills)).toEqual(["hello-world"]);

            const inImage = join(skills, "hello-world");
            const asCommitted = join(committed, skill);
            const imageFiles = filesUnder(inImage).sort();
            const committedFiles = filesUnder(asCommitted).sort();
            expect(committedFiles).toContain("SKILL.md");
            expect(imageFiles).toEqual(committedFiles);

            const differing: string[] = [];
            for (const path of committedFiles) {
                const [fromImage, fromCommit] = await Promise.all([
                    Bun.file(join(inImage, path)).bytes(),
                    Bun.file(join(asCommitted, path)).bytes(),
                ]);
                if (!Bun.deepEquals(fromImage, fromCommit)) {
                    differing.push(path);
                }
            }
            expect(differing).toEqual([]);
        },
        5 * minutes,
    );

    it("adds nothing to its base beyond the paths its Dockerfile holds and the packages it installs own", () => {
        expect(heldPathsOf(dockerfile).length).toBeGreaterThan(0);
        expect(added).toContain("/opt/repo-sandbox/skills/hello-world/SKILL.md");
        expect(unlistedPackages(packages.packages, installedPackagesOf(dockerfile))).toEqual([]);
        expect(unheldPaths(added, heldPathsOf(dockerfile), packages.owned)).toEqual([]);
    });

    it("lets a run, as the user it is made as, clone with git into a workspace of its own", () => {
        const done = shell([
            "docker",
            "run",
            "--rm",
            "--platform",
            "linux/amd64",
            "--entrypoint",
            "sh",
            image,
            "-c",
            "git --version && mkdir -p /work/run/.agents/skills && git init --quiet /work/run/repository",
        ]);
        expect(done.exitCode).toBe(0);
    });

    it(
        "holds no key, no token and no customer data",
        async () => {
            const everything = filesUnder(skills);
            expect(everything.length).toBeGreaterThan(0);

            // Files that hold a key or a token by their kind, and what an analysis of a customer's code leaves behind:
            // a checkout's history, a run's records and its database.
            const forbiddenNames =
                /(^|\/)(\.env(\..*)?|\.npmrc|\.netrc|id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|[^/]*\.(pem|key|p12|pfx|sqlite|sqlite3|db))$|(^|\/)(\.git|\.artifacts)\//;
            expect(everything.filter((path) => forbiddenNames.test(path))).toEqual([]);

            const secretShapes = [
                /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
                /\bgh[pousr]_[A-Za-z0-9]{36}\b/,
                /\bgithub_pat_[A-Za-z0-9_]{60,}/,
                /\b(AKIA|ASIA)[0-9A-Z]{16}\b/,
                /AccountKey=[A-Za-z0-9+/]{40,}={0,2}/,
                /\bsig=[A-Za-z0-9%]{40,}/,
                /\bxox[abprs]-[A-Za-z0-9-]{10,}/,
                /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
            ];
            const holding: string[] = [];
            for (const path of everything) {
                const text = await Bun.file(join(skills, path)).text();
                if (secretShapes.some((shape) => shape.test(text))) {
                    holding.push(path);
                }
            }
            expect(holding).toEqual([]);

            // The release's own scanner, which reads the whole image, base included, finds no secret either.
            const found = await Effect.runPromise(Effect.flatMap(tools.scan(image), blockingFindings));
            expect(found.secrets).toBe(0);
        },
        20 * minutes,
    );
});

describe("a release whose image holds a key", () => {
    it(
        "publishes nothing and records nothing when the scan finds a blocking issue",
        async () => {
            // The run image, which scans clean, with a token planted inside its held path. The token is made here, so no
            // token is ever committed.
            const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
            const token = `ghp_${Array.from(crypto.getRandomValues(new Uint8Array(36)), (byte) => alphabet[byte % 62]).join("")}`;
            const context = join(scratch, "planted");
            expect(shell(["mkdir", "-p", context]).exitCode).toBe(0);
            writeFileSync(join(context, "settings"), `GITHUB_TOKEN=${token}\n`);
            writeFileSync(
                join(context, "Dockerfile"),
                `FROM ${image}\nCOPY settings /opt/repo-sandbox/skills/hello-world/settings\n`,
            );
            const planted = `repo-sandbox-run:planted-${String(Date.now())}`;
            madeImages.push(planted);
            expect(
                shell(["docker", "build", "--platform", "linux/amd64", "--tag", planted, context], context).exitCode,
            ).toBe(0);
            // Only the token can block this image, so the refusal below is the scanner finding it.
            const found = await Effect.runPromise(Effect.flatMap(tools.scan(planted), blockingFindings));
            expect(found.weaknesses).toBe(0);
            expect(found.secrets).toBeGreaterThanOrEqual(1);

            const pushed: string[] = [];
            const recorded: string[] = [];
            const withPlantedImage: ReleaseTools = {
                ...tools,
                // The checkout's own state is not what this test is about.
                uncommitted: Effect.succeed(0),
                build: () => Effect.succeed(planted),
                publish: (each) =>
                    Effect.sync(() => {
                        pushed.push(each);
                        return `sha256:${"0".repeat(64)}`;
                    }),
            };
            const repository = ReleaseRepository.of({
                isRecorded: () => Effect.succeed(false),
                record: (each) =>
                    Effect.sync(() => {
                        recorded.push(each.version);
                    }),
            });

            const refusal = await Effect.runPromise(
                release(withPlantedImage, new Date()).pipe(
                    Effect.provideService(ReleaseRepository, repository),
                    Effect.flip,
                ),
            );
            expect(refusal).toMatchObject({ _tag: "ReleaseRefused", reason: "blocking findings" });
            expect(pushed).toEqual([]);
            expect(recorded).toEqual([]);
        },
        20 * minutes,
    );
});
