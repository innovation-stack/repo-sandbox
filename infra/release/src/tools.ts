import {
    applicationRegistry,
    applicationRegistryNameOf,
    applicationRegistryServerOf,
} from "@repo-sandbox/azure/application-registry";
import { Effect, FileSystem, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { type AddedPackage, addedPathsOf, neededPackagesOf } from "./contents";
import { ReleaseStepFailed } from "./errors";
import type { ReleaseTools } from "./release";
import { scannerImage } from "./scan";

// The real programs: git for the committed files, Docker to build, list, scan and push, the image's own package manager
// to say what it installed, and the Azure CLI to sign in to the registry as whoever is signed in already. Every command
// runs from the repository root. What a command prints to stderr reaches the terminal of whoever runs the build, and
// nothing of it is kept or logged.

const repositoryRoot = new URL("../../..", import.meta.url).pathname;

/**
 * The image is made from these committed paths, and from nothing else in the checkout: the hello-world skill, the
 * agents program with the two packages it runs on, the Dockerfile, and the manifests that decide what is installed for
 * the program (the root's, its lockfile, and every layer's `package.json`, which the lockfile is checked against).
 */
const skill = ".agents/skills/hello-world";
const dockerfile = "infra/release/Dockerfile";
const sources = [
    skill,
    dockerfile,
    "apps/agents",
    "packages/domain",
    "packages/retry",
    "package.json",
    "bun.lock",
    "bunfig.toml",
    ":(glob)apps/*/package.json",
    ":(glob)infra/*/package.json",
    ":(glob)packages/*/package.json",
    ":(glob)tooling/*/package.json",
];

const platform = "linux/amd64";

/** Runs one command with its stdout captured, and fails naming the step when it exits non-zero or cannot start. */
const captured = (spawner: ChildProcessSpawner.ChildProcessSpawner["Service"], step: string) =>
    Effect.fn("ReleaseTools.captured")(function* (program: string, args: readonly string[]) {
        const { text, exitCode } = yield* Effect.scoped(
            Effect.gen(function* () {
                const handle = yield* spawner.spawn(
                    ChildProcess.make(program, args, { cwd: repositoryRoot, stderr: "inherit" }),
                );
                const [stdout, code] = yield* Effect.all(
                    [handle.stdout.pipe(Stream.decodeText(), Stream.mkString), handle.exitCode],
                    { concurrency: 2 },
                );
                return { text: stdout, exitCode: Number(code) };
            }),
        ).pipe(Effect.mapError(() => new ReleaseStepFailed({ step, exitCode: undefined })));
        if (exitCode !== 0) {
            return yield* new ReleaseStepFailed({ step, exitCode });
        }
        return text;
    });

/** Runs one command with its output shown to whoever runs the build, and fails naming the step when it exits non-zero. */
const shown = (spawner: ChildProcessSpawner.ChildProcessSpawner["Service"], step: string) =>
    Effect.fn("ReleaseTools.shown")(function* (program: string, args: readonly string[]) {
        const exitCode = yield* spawner
            .exitCode(ChildProcess.make(program, args, { cwd: repositoryRoot, stdout: "inherit", stderr: "inherit" }))
            .pipe(Effect.mapError(() => new ReleaseStepFailed({ step, exitCode: undefined })));
        if (Number(exitCode) !== 0) {
            return yield* new ReleaseStepFailed({ step, exitCode: Number(exitCode) });
        }
    });

const lines = (text: string) => text.split("\n").filter((line) => line.trim() !== "");

/**
 * The programs a release runs, against the application registry of one subscription.
 * @param subscriptionId the subscription the installer created the registry in
 * @returns the tools; building them needs a process spawner and a filesystem
 */
export const makeReleaseTools = Effect.fn("ReleaseTools.make")(function* (subscriptionId: string) {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const fs = yield* FileSystem.FileSystem;
    const scratch = (step: string) =>
        fs.makeTempDirectoryScoped().pipe(Effect.mapError(() => new ReleaseStepFailed({ step, exitCode: undefined })));

    /** Every entry of an image's filesystem, as `tar` lists it, from a container made but never started. */
    const listing = (image: string) =>
        Effect.scoped(
            Effect.gen(function* () {
                const step = "list the image's files";
                const folder = yield* scratch(step);
                const container = yield* Effect.acquireRelease(
                    captured(spawner, step)("docker", ["create", "--platform", platform, image]).pipe(
                        Effect.map((id) => id.trim()),
                    ),
                    (id) => captured(spawner, step)("docker", ["rm", id]).pipe(Effect.ignore),
                );
                yield* shown(spawner, step)("docker", ["export", "--output", `${folder}/filesystem.tar`, container]);
                return lines(yield* captured(spawner, step)("tar", ["-tf", `${folder}/filesystem.tar`]));
            }),
        );

    /** The packages an image's package manager has installed, each with the packages it needs, in a container that ends. */
    const installed = (image: string) =>
        captured(spawner, "list the image's packages")("docker", [
            "run",
            "--rm",
            "--platform",
            platform,
            "--entrypoint",
            "dpkg-query",
            image,
            "--show",
            `--showformat=${["Package", "Depends", "Pre-Depends"].map((field) => `\${${field}}`).join("\t")}\n`,
        ]).pipe(
            Effect.map((text) =>
                lines(text).map((line): AddedPackage => {
                    const [name = "", depends = "", preDepends = ""] = line.split("\t");
                    return { name, needs: neededPackagesOf(`${depends},${preDepends}`) };
                }),
            ),
        );

    // Every path each package owns, as its package manager lists them, and its own records under the manager's folder.
    const ownedBy = `for p in "$@"; do dpkg-query --listfiles "$p"; for f in /var/lib/dpkg/info/"$p".* /var/lib/dpkg/info/"$p":*; do if [ -e "$f" ]; then echo "$f"; fi; done; done`;

    const tools: ReleaseTools = {
        uncommitted: captured(spawner, "check the checkout")("git", [
            "status",
            "--porcelain",
            "--untracked-files=all",
            "--",
            ...sources,
        ]).pipe(Effect.map((text) => lines(text).length)),
        commit: captured(spawner, "read the commit")("git", ["rev-parse", "HEAD"]).pipe(Effect.map((id) => id.trim())),
        dockerfile: fs
            .readFileString(`${repositoryRoot}${dockerfile}`)
            .pipe(Effect.mapError(() => new ReleaseStepFailed({ step: "read the Dockerfile", exitCode: undefined }))),
        // The commit's files are taken out of git into a folder of their own, which is the build's context, so neither an
        // untracked file nor an installed node_modules of the checkout can reach the image.
        build: (version, commit) =>
            Effect.scoped(
                Effect.gen(function* () {
                    const step = "build the image";
                    const folder = yield* scratch(step);
                    const source = `${folder}/source`;
                    yield* fs
                        .makeDirectory(source)
                        .pipe(Effect.mapError(() => new ReleaseStepFailed({ step, exitCode: undefined })));
                    yield* shown(spawner, step)("git", [
                        "archive",
                        "--format=tar",
                        "--output",
                        `${folder}/source.tar`,
                        commit,
                        "--",
                        ...sources,
                    ]);
                    yield* shown(spawner, step)("tar", ["-xf", `${folder}/source.tar`, "-C", source]);
                    const image = `${applicationRegistry.repository}:${version}`;
                    yield* shown(spawner, step)("docker", [
                        "build",
                        "--platform",
                        platform,
                        "--file",
                        `${source}/${dockerfile}`,
                        "--tag",
                        image,
                        "--label",
                        `org.opencontainers.image.version=${version}`,
                        "--label",
                        `org.opencontainers.image.revision=${commit}`,
                        source,
                    ]);
                    return image;
                }),
            ),
        addedPaths: (image, base) =>
            Effect.all([listing(image), listing(base)]).pipe(
                Effect.map(([inImage, inBase]) => addedPathsOf(inImage, inBase)),
            ),
        addedPackages: (image, base) =>
            Effect.gen(function* () {
                const [inImage, inBase] = yield* Effect.all([installed(image), installed(base)]);
                const known = new Set(inBase.map(({ name }) => name));
                const packages = inImage.filter(({ name }) => !known.has(name));
                if (packages.length === 0) {
                    return { packages, owned: [] };
                }
                const owned = yield* captured(spawner, "list the packages' files")("docker", [
                    "run",
                    "--rm",
                    "--platform",
                    platform,
                    "--entrypoint",
                    "sh",
                    image,
                    "-c",
                    ownedBy,
                    "sh",
                    ...packages.map(({ name }) => name),
                ]);
                return { packages, owned: lines(owned) };
            }),
        // The scanner reads the image through the Docker daemon, and keeps its database in a volume between builds.
        scan: (image) =>
            captured(spawner, "scan the image")("docker", [
                "run",
                "--rm",
                "--volume",
                "/var/run/docker.sock:/var/run/docker.sock",
                "--volume",
                "repo-sandbox-release-scanner:/root/.cache/trivy",
                scannerImage,
                "image",
                "--scanners",
                "vuln,secret",
                "--format",
                "json",
                "--quiet",
                image,
            ]),
        // `az acr login` hands Docker a short-lived token for the registry, as whoever `az` is signed in as.
        publish: (image, version) =>
            Effect.gen(function* () {
                const step = "publish the image";
                const target = `${applicationRegistryServerOf(subscriptionId)}/${applicationRegistry.repository}`;
                yield* shown(spawner, step)("az", [
                    "acr",
                    "login",
                    "--name",
                    applicationRegistryNameOf(subscriptionId),
                ]);
                yield* shown(spawner, step)("docker", ["tag", image, `${target}:${version}`]);
                yield* shown(spawner, step)("docker", ["push", `${target}:${version}`]);
                const digests = yield* captured(spawner, step)("docker", [
                    "image",
                    "inspect",
                    "--format",
                    "{{range .RepoDigests}}{{println .}}{{end}}",
                    `${target}:${version}`,
                ]);
                const digest = lines(digests)
                    .find((each) => each.startsWith(`${target}@`))
                    ?.slice(target.length + 1);
                if (digest === undefined) {
                    return yield* new ReleaseStepFailed({ step, exitCode: undefined });
                }
                return digest;
            }),
    };
    return tools;
});
