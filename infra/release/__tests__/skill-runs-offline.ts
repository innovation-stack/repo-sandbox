import { Effect } from "effect";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { base, releaseTools, shell, unavailable, verdict } from "./support/checks";

// The agents program's dependencies are in the run image, installed from its lockfile, and the program runs with no
// network, so nothing can be installed when a run starts; the skill is one file, read with no network too. Sandboxes boot from a release only in the next story,
// so this check starts the image itself, on amd64 as a sandbox would. Bun's engine does not run under emulated amd64, so
// the release workflow runs it on its amd64 runner before publishing.

const platform = "linux/amd64";

if (shell(["docker", "info"]).exitCode !== 0) {
    unavailable("Docker is not running");
}
if (
    shell(["docker", "run", "--rm", "--platform", platform, "--network", "none", base, "bun", "-e", "0"]).exitCode !== 0
) {
    unavailable("this machine cannot run the image's amd64 Bun; run it on an amd64 host");
}

const tools = await releaseTools("00000000-0000-0000-0000-000000000000");
const commit = await Effect.runPromise(tools.commit);
const image = await Effect.runPromise(tools.build(`offline-${String(Date.now())}`, commit));
const scratch = mkdtempSync(join(tmpdir(), "repo-sandbox-release-"));
const failures: string[] = [];

type Lock = { packages?: Record<string, readonly unknown[]> };
type Manifest = { dependencies?: Record<string, string> };

const resolvedAs = (entry: readonly unknown[] | undefined) => (typeof entry?.[0] === "string" ? entry[0] : "");

/**
 * Checks one program of the image: every package installed beside it is one its lockfile resolves, at the lockfile's
 * version, and every dependency it declares from the registry is installed.
 * @param name what to call the program in a failure
 * @param folder the folder of the image holding its lockfile and `node_modules`, copied out under this name
 * @param manifestIn the folder of the manifest that declares the program's dependencies, from that folder
 */
const checkInstalled = async (name: string, folder: string, manifestIn: string) => {
    const copied = join(scratch, name);
    const container = shell(["docker", "create", "--platform", platform, image]).stdout.trim();
    const copy = shell(["docker", "cp", `${container}:${folder}`, copied]);
    shell(["docker", "rm", container]);
    if (copy.exitCode !== 0) {
        failures.push(`The image's ${name} cannot be read.`);
        return;
    }
    const lockFile = Bun.file(join(copied, "bun.lock"));
    const manifestFile = Bun.file(join(copied, manifestIn, "package.json"));
    if (!(await lockFile.exists()) || !(await manifestFile.exists())) {
        failures.push(`The image's ${name} has no bun.lock or package.json.`);
        return;
    }
    const lock = Bun.JSONC.parse(await lockFile.text()) as Lock;
    const resolved = new Set(Object.values(lock.packages ?? {}).map(resolvedAs));
    const manifest = (await manifestFile.json()) as Manifest;

    // Every package installed in the image is one the lockfile resolves, at the lockfile's version. A package of the
    // workspace itself is linked, never installed, so it is not among them.
    const packagePath = /(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/.][^/]*)\/package\.json$/;
    let installed = 0;
    for (const path of new Bun.Glob("node_modules/**/package.json").scanSync({ cwd: copied, dot: true })) {
        if (!packagePath.test(path)) {
            continue;
        }
        const { name: packageName, version } = (await Bun.file(join(copied, path)).json()) as {
            name?: string;
            version?: string;
        };
        if (packageName === undefined || version === undefined) {
            continue;
        }
        installed += 1;
        if (!resolved.has(`${packageName}@${version}`)) {
            failures.push(`${packageName}@${version} is installed, but the lockfile does not resolve it.`);
        }
    }
    if (installed === 0) {
        failures.push(`The image's ${name} has no dependency installed.`);
    }

    // Every dependency the program declares from the registry is installed, at the version its lockfile names.
    for (const [dependency, range] of Object.entries(manifest.dependencies ?? {})) {
        if (range.startsWith("workspace:")) {
            continue;
        }
        const locked = resolvedAs(lock.packages?.[dependency]);
        const file = Bun.file(join(copied, manifestIn, "node_modules", dependency, "package.json"));
        const version = (await file.exists()) ? ((await file.json()) as { version?: string }).version : undefined;
        if (version === undefined) {
            failures.push(`${dependency} is declared by the ${name}, but not installed in the image.`);
        } else if (locked !== `${dependency}@${version}`) {
            failures.push(`${dependency}@${version} is installed, but the lockfile names ${locked}.`);
        }
    }
};

try {
    await checkInstalled("agents program", "/opt/repo-sandbox/agents", "apps/agents");

    if (failures.length === 0) {
        // The skill read, and the program's first command, with no network to install anything from.
        const offline = (folder: string, ...command: string[]) => {
            const run = shell([
                "docker",
                "run",
                "--rm",
                "--platform",
                platform,
                "--network",
                "none",
                "--workdir",
                folder,
                image,
                ...command,
            ]);
            return run.exitCode;
        };
        const skill = offline("/opt/repo-sandbox/skills/hello-world", "cat", "SKILL.md");
        if (skill !== 0) {
            failures.push(`The skill could not be read with no network, exit code ${String(skill)}.`);
        }
        // With no command the program prints its usage and exits 2, which it only reaches once every import is found.
        const agents = offline("/opt/repo-sandbox/agents", "bun", "--no-env-file", "apps/agents/src/main.ts");
        if (agents !== 2) {
            failures.push(`The agents program did not start with no network, exit code ${String(agents)}.`);
        }
    }
} finally {
    shell(["docker", "image", "rm", "--force", image]);
    rmSync(scratch, { recursive: true, force: true });
}

verdict(
    failures,
    "The dependencies of the skill and of the agents program are installed in the image from their lockfiles, and both run with no network.",
);
