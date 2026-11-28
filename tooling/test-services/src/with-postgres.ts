#!/usr/bin/env bun
// Runs a test layer's command against a migrated Postgres, then stops it. With DATABASE_URL set (compose by hand, a
// `services: postgres` container in CI) it uses that database. Without it and with WITH_POSTGRES_LOCAL=1, it starts the
// Postgres server on PATH in a throwaway folder: shape-and-deliver runs Verify inside a sandbox, where there is no
// Docker but the image ships Postgres and sets that variable. Otherwise, with Docker running, it starts the exact image
// compose.yaml pins on a free port with no volume, so each run is clean and runs side by side. Either way the server
// must be the major version compose.yaml pins, so a test never passes on an engine CI and Azure do not run. With none
// of the three it exits 69 (EX_UNAVAILABLE), which shape-and-deliver reads as an unavailable environment.
//
// Each database it migrates is empty: a test creates the organizations and projects it needs.
//
// Usage: with-postgres <command> [args…]
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const repoRoot = join(import.meta.dirname, "..", "..", "..");
type Env = Record<string, string | undefined>;

/**
 * Run a command to completion, inheriting this process's output.
 * @param argv the command
 * @param env its environment
 * @returns its exit code; 127 when the program is not on PATH
 */
const run = async (argv: readonly string[], env: Env) => {
    if (Bun.which(argv[0] ?? "") === null) {
        console.error(`with-postgres: ${argv[0] ?? "(nothing)"} is not on PATH`);
        return 127;
    }
    return Bun.spawn([...argv], { env, stdout: "inherit", stderr: "inherit" }).exited;
};

/**
 * Run each step in turn, stopping at the first that fails.
 * @param steps the commands
 * @param env their environment
 * @returns the first non-zero exit code, else 0
 */
const runAll = async (steps: readonly (readonly string[])[], env: Env) => {
    for (const step of steps) {
        const code = await run(step, env);
        if (code !== 0) {
            console.error(`with-postgres: \`${step.join(" ")}\` exited ${String(code)}`);
            return code;
        }
    }
    return 0;
};

/**
 * A TCP port nothing listens on now, chosen by the system.
 * @returns a TCP port nothing is listening on
 */
const freePort = () =>
    new Promise<number>((resolve) => {
        const server = createServer().listen(0, "127.0.0.1", () => {
            const address = server.address();
            server.close(() => {
                resolve(typeof address === "object" && address !== null ? address.port : 0);
            });
        });
    });

/**
 * Run `command` against a throwaway Postgres, stopping and removing it whatever happens.
 * @param command the test command
 * @param env the environment
 * @returns the exit code
 */
const withThrowawayPostgres = async (command: readonly string[], env: Env) => {
    const folder = mkdtempSync(join(tmpdir(), "repo-sandbox-pg-"));
    const data = join(folder, "data");
    const port = String(await freePort());
    const local = { ...env, LC_ALL: "en_US.UTF-8" };
    try {
        const started = await runAll(
            [
                ["initdb", "-D", data, "-U", "repo-sandbox", "--auth=trust", "--no-sync"],
                ["pg_ctl", "-D", data, "-o", `-p ${port} -k '' -F`, "-l", join(folder, "postgres.log"), "-w", "start"],
                ["createdb", "-h", "127.0.0.1", "-p", port, "-U", "repo-sandbox", "repo-sandbox"],
            ],
            local,
        );
        return started === 0
            ? await migrateAndRun(command, `postgres://repo_sandbox@127.0.0.1:${port}/repo_sandbox`, env)
            : started;
    } finally {
        await run(["pg_ctl", "-D", data, "-m", "fast", "stop"], local);
        rmSync(folder, { recursive: true, force: true });
    }
};

/**
 * The Postgres major version every test server must have: the one compose.yaml pins, which CI and Azure follow.
 * @returns the major version, such as 17
 */
const pinnedMajor = async () => {
    const marker = "image: postgres:";
    const compose = await Bun.file(join(repoRoot, "compose.yaml")).text();
    const start = compose.indexOf(marker);
    const major = start < 0 ? Number.NaN : Number.parseInt(compose.slice(start + marker.length), 10);
    if (Number.isNaN(major)) {
        throw new Error("with-postgres: compose.yaml has no `image: postgres:<major>` line to take the version from");
    }
    return major;
};

/**
 * The major version of the Postgres server at a URL.
 * @param url the database's URL
 * @returns the major version, or undefined when the server does not answer
 */
const serverMajor = async (url: string) => {
    const sql = new Bun.SQL(url);
    try {
        const rows: unknown = await sql`select current_setting('server_version_num')::int as version`;
        const version = Array.isArray(rows) ? (rows[0] as { version?: unknown } | undefined)?.version : undefined;
        return typeof version === "number" ? Math.floor(version / 10_000) : undefined;
    } catch {
        return undefined;
    } finally {
        await sql.close();
    }
};

/**
 * Refuse a server that is not the pinned major version.
 * @param url the database's URL
 * @returns 0 when it is the pinned version, else 1 after saying what to do
 */
const checkMajor = async (url: string) => {
    const wanted = await pinnedMajor();
    const found = await serverMajor(url);
    if (found === wanted) {
        return 0;
    }
    console.error(
        found === undefined
            ? `with-postgres: no Postgres answers at the database URL. Fix: docker compose up -d postgres, and DATABASE_URL=postgres://repo_sandbox:repo_sandbox@localhost:5432/repo_sandbox.`
            : `with-postgres: the server is Postgres ${String(found)}, but compose.yaml pins ${String(wanted)}, the major version CI and Azure run. Fix: docker compose up -d postgres with DATABASE_URL=postgres://repo_sandbox:repo_sandbox@localhost:5432/repo_sandbox, or install Postgres ${String(wanted)}.`,
    );
    return 1;
};

/**
 * Migrate the database, then run the command against it.
 * @param command the test command
 * @param url the database's URL
 * @param env the environment
 * @returns the exit code
 */
const migrateAndRun = async (command: readonly string[], url: string, env: Env) => {
    // A black-box run makes far more calls from one address than a person would, so the api's rate limits are off.
    const testEnv = { ...env, APP_ENVIRONMENT: "development", DATABASE_URL: url, RATE_LIMIT_ENABLED: "false" };
    return (
        (await checkMajor(url)) ||
        (await runAll(
            // db's script by its package name, never its folder: tooling never names another layer's path.
            [["bun", "run", "--cwd", repoRoot, "--filter", "@repo-sandbox/db", "drizzle:migrate"]],
            testEnv,
        )) ||
        runAll(command.length > 0 ? [command] : [], testEnv)
    );
};

/** The exit code of a command whose environment is unavailable, as shape-and-deliver reads it (`EX_UNAVAILABLE`). */
const unavailable = 69;

/**
 * Run a program to completion and keep what it printed.
 * @param argv the command
 * @returns its exit code and its standard output; 127 when the program is not on PATH
 */
const capture = async (argv: readonly string[]) => {
    if (Bun.which(argv[0] ?? "") === null) {
        return { code: 127, out: "" };
    }
    const child = Bun.spawn([...argv], { stdout: "pipe", stderr: "pipe" });
    const [out, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
    return { code, out: out.trim() };
};

/**
 * The image compose.yaml pins for Postgres, digest included.
 * @returns the image reference, such as postgres:17.11-alpine@sha256:…
 */
const pinnedImage = async () => {
    const compose = await Bun.file(join(repoRoot, "compose.yaml")).text();
    const match = /^\s*image:\s*(postgres:\S+)/m.exec(compose);
    if (match?.[1] === undefined) {
        throw new Error("with-postgres: compose.yaml has no `image: postgres:<tag>` line");
    }
    return match[1];
};

/**
 * Run `command` against the pinned Postgres image in a throwaway container on a free port, removing it whatever
 * happens.
 * @param command the test command
 * @param env the environment
 * @returns the exit code; 69 when the container cannot be started or never answers
 */
const withDockerPostgres = async (command: readonly string[], env: Env) => {
    const name = `repo-sandbox-pg-${String(process.pid)}-${String(Date.now())}`;
    try {
        const started = await capture([
            "docker",
            "run",
            "--detach",
            "--name",
            name,
            "--env",
            "POSTGRES_USER=repo_sandbox",
            "--env",
            "POSTGRES_PASSWORD=repo_sandbox",
            "--env",
            "POSTGRES_DB=repo_sandbox",
            "--publish",
            "127.0.0.1::5432",
            await pinnedImage(),
        ]);
        if (started.code !== 0) {
            console.error(`with-postgres: docker could not start the pinned Postgres (exit ${String(started.code)}).`);
            return unavailable;
        }
        const address = (await capture(["docker", "port", name, "5432/tcp"])).out.split("\n")[0] ?? "";
        const url = `postgres://repo_sandbox:repo_sandbox@127.0.0.1:${address.slice(address.lastIndexOf(":") + 1)}/repo_sandbox`;
        for (let attempt = 0; attempt < 120; attempt += 1) {
            if ((await serverMajor(url)) !== undefined) {
                return await migrateAndRun(command, url, env);
            }
            await Bun.sleep(500);
        }
        console.error("with-postgres: the pinned Postgres never accepted connections.");
        return unavailable;
    } finally {
        await capture(["docker", "rm", "--force", "--volumes", name]);
    }
};

/**
 * Tells whether Docker is installed and its daemon answers.
 * @returns true when `docker info` succeeds
 */
const dockerRuns = async () => (await capture(["docker", "info"])).code === 0;

const command = process.argv.slice(2);
// eslint-disable-next-line no-restricted-properties -- a test-harness entry point, like a composition root
const env: Env = { ...process.env };
const given = env.DATABASE_URL;
const local = given === undefined || given === "";
if (!local) {
    process.exit(await migrateAndRun(command, given, env));
}
if (env.WITH_POSTGRES_LOCAL === "1") {
    process.exit(await withThrowawayPostgres(command, env));
}
if (await dockerRuns()) {
    process.exit(await withDockerPostgres(command, env));
}
console.error(
    "with-postgres: no database is available. Fix: start Docker; or DATABASE_URL=postgres://repo_sandbox:repo_sandbox@localhost:5432/repo_sandbox after docker compose up -d postgres; or WITH_POSTGRES_LOCAL=1 to start the Postgres on PATH, as the sandbox image does.",
);
process.exit(unavailable);
