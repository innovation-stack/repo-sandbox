import { spawn } from "node:child_process";
import { createServer } from "node:net";

/** A server started for one test, on a port of its own and the database the other tests use. */
export type StartedServer = { readonly url: string; readonly stop: () => Promise<void> };

/**
 * A TCP port nothing listens on now, chosen by the system.
 * @returns the port
 */
const freePort = () =>
    new Promise<number>((resolve) => {
        const probe = createServer().listen(0, "127.0.0.1", () => {
            const address = probe.address();
            probe.close(() => {
                resolve(typeof address === "object" && address !== null ? address.port : 0);
            });
        });
    });

/**
 * Starts the server the way the acceptance run does, with the given settings and nothing else changed; it shares the
 * database of the server under test.
 * @param settings the environment settings to set, by name
 * @returns the server's address, and a way to stop it
 */
export const startServerWithSettings = async (settings: Readonly<Record<string, string>>): Promise<StartedServer> => {
    const port = await freePort();
    const assignments = Object.entries(settings).map(([name, value]) => `${name}=${value}`);
    const child = spawn("env", [`PORT=${port}`, ...assignments, "bun", "run", "start"], {
        stdio: "ignore",
        detached: true,
    });
    const stop = () =>
        new Promise<void>((resolve) => {
            if (child.pid === undefined || child.exitCode !== null) {
                resolve();
                return;
            }
            child.once("exit", () => {
                resolve();
            });
            // The script runs in a child that outlives a signal to `bun run`, so the whole group is signalled.
            process.kill(-child.pid, "SIGTERM");
        });
    const url = `http://localhost:${String(port)}`;
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
        const answered = await fetch(`${url}/api/health`).then(
            (response) => response.ok,
            () => false,
        );
        if (answered) {
            return { url, stop };
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
    }
    await stop();
    throw new Error("The server with its own settings did not start.");
};
