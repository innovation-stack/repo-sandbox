#!/usr/bin/env bun
// Runs a test command against the running product: the HTTP server and web's dev server, on the test ports, on the
// database in DATABASE_URL (run it inside with-postgres), and stops both afterwards, whatever happens.
//
// Usage: with-stack <command> [args…]
import { spawn } from "node:child_process";
import { join } from "node:path";
import { testPorts } from "./ports";

const repoRoot = join(import.meta.dirname, "..", "..", "..");
type Env = Record<string, string | undefined>;

const serverUrl = `http://localhost:${String(testPorts.httpServer)}`;
const webUrl = `http://localhost:${String(testPorts.web)}`;
const patience = 120_000;

/** A script running in a process group of its own, so stopping it stops what it started. */
type Running = { readonly stop: () => void; readonly exited: Promise<void> };

/**
 * Start a script of a workspace package by its name, never its folder: tooling never names another layer's path. It
 * runs in a process group of its own, because `bun run` starts the script in a child that outlives a signal to it.
 * @param pkg the package's name
 * @param script the script and its arguments
 * @param env the environment
 * @returns the running script
 */
const startScript = (pkg: string, script: readonly string[], env: Env): Running => {
    const child = spawn("bun", ["run", "--cwd", repoRoot, "--filter", pkg, ...script], {
        env,
        stdio: "inherit",
        detached: true,
    });
    return {
        stop: () => {
            if (child.pid !== undefined && child.exitCode === null) {
                process.kill(-child.pid, "SIGTERM");
            }
        },
        exited: new Promise((resolve) => {
            child.once("exit", () => {
                resolve();
            });
        }),
    };
};

/**
 * Wait until a URL answers.
 * @param url the address
 * @returns true once it answers with a success status, false when it has not within the patience
 */
const answers = async (url: string) => {
    const until = Date.now() + patience;
    while (Date.now() < until) {
        const response = await fetch(url).catch(() => undefined);
        if (response?.ok === true) {
            return true;
        }
        await Bun.sleep(250);
    }
    return false;
};

/**
 * Run the command with the server and web up, and stop them when it ends.
 * @param command the test command
 * @param env the environment
 * @returns the command's exit code, or 1 when the product did not come up
 */
const withStack = async (command: readonly string[], env: Env) => {
    const server = startScript("@repo-sandbox/http-server", ["start"], { ...env, PORT: String(testPorts.httpServer) });
    const web = startScript("@repo-sandbox/web", ["dev", "--port", String(testPorts.web), "--strictPort"], {
        ...env,
        API_ORIGIN: serverUrl,
    });
    const stop = () => {
        server.stop();
        web.stop();
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
    try {
        const up = await Promise.all([answers(`${serverUrl}/api/health`), answers(webUrl)]);
        if (!up.every(Boolean)) {
            console.error(`with-stack: the server or web did not answer within ${String(patience / 1000)} seconds`);
            return 1;
        }
        return command.length > 0
            ? await Bun.spawn([...command], { env, stdout: "inherit", stderr: "inherit" }).exited
            : 0;
    } finally {
        stop();
        await Promise.all([server.exited, web.exited]);
    }
};

// eslint-disable-next-line no-restricted-properties -- a test-harness entry point, like a composition root
const env: Env = { ...process.env };
process.exit(await withStack(process.argv.slice(2), env));
