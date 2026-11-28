import { labelNames, type Labels } from "@repo-sandbox/domain/sandbox/operations";
import { Effect, Layer, type Redacted } from "effect";
import {
    FileNotFound,
    SandboxStopped,
    type CommandResult,
    type FolderEntry,
    type SandboxProvider,
    type SandboxRequest,
} from "../sandbox";
import { SandboxesAt } from "../sandboxes-at";

// A sandbox provider that is no cloud's, for the tests of a layer that opens sandboxes through `SandboxesAt`. It keeps
// the sandboxes, secrets and files of every group it is asked about in memory and answers each command as the test says.
// The Azure stand-in replays the Azure service's HTTP and so cannot serve a provider of another cloud.

/** What a command answers: its exit code and what it printed. */
export type CommandAnswer = { readonly exitCode: number; readonly stdout: string; readonly stderr: string };

/** What the provider holds of one sandbox: what it was asked with and its labels. */
export type KeptSandbox = { readonly asked: SandboxRequest; readonly labels: Labels };

/**
 * A sandbox provider that lives in memory.
 * @param answerCommand what a command answers; by default it finishes with nothing printed
 * @returns `layer`, which provides `SandboxesAt` over it, and what it was asked and holds: sandboxes, secrets, files and commands
 */
export const makeInMemorySandboxes = (
    answerCommand: (command: readonly string[]) => CommandAnswer = () => ({ exitCode: 0, stdout: "", stderr: "" }),
) => {
    const sandboxes = new Map<string, KeptSandbox>();
    const secrets = new Map<string, Redacted.Redacted>();
    const files = new Map<string, Uint8Array>();
    const commands: (readonly string[])[] = [];
    let made = 0;
    const running = (sandbox: { readonly id: string }): Effect.Effect<void, SandboxStopped> =>
        sandboxes.has(sandbox.id) ? Effect.void : Effect.fail(new SandboxStopped({ sandbox: sandbox.id }));
    const provider: SandboxProvider = {
        create: (asked, labels) =>
            Effect.sync(() => {
                made += 1;
                const id = `sandbox-${String(made)}`;
                sandboxes.set(id, { asked, labels });
                return { id };
            }),
        run: (sandbox, command) =>
            running(sandbox).pipe(
                Effect.map((): CommandResult => {
                    commands.push(command);
                    return { state: "finished", ...answerCommand(command) };
                }),
            ),
        writeFile: (sandbox, path, bytes) =>
            running(sandbox).pipe(Effect.map(() => void files.set(path, new Uint8Array(bytes)))),
        readFile: (sandbox, path) =>
            running(sandbox).pipe(
                Effect.flatMap(() => {
                    const held = files.get(path);
                    return held === undefined ? Effect.fail(new FileNotFound()) : Effect.succeed(held);
                }),
            ),
        listFolder: (sandbox, path) =>
            running(sandbox).pipe(
                Effect.flatMap(() => {
                    const prefix = path.endsWith("/") ? path : `${path}/`;
                    const entries = new Map<string, FolderEntry>();
                    for (const file of files.keys()) {
                        if (file.startsWith(prefix)) {
                            const rest = file.slice(prefix.length);
                            const name = rest.split("/")[0] ?? rest;
                            entries.set(name, { name, kind: rest.includes("/") ? "folder" : "file" });
                        }
                    }
                    return entries.size === 0 ? Effect.fail(new FileNotFound()) : Effect.succeed([...entries.values()]);
                }),
            ),
        delete: (sandbox) => Effect.sync(() => void sandboxes.delete(sandbox.id)),
        putSecret: (secret) => Effect.sync(() => void secrets.set(secret.name, secret.value)),
        deleteSecret: (name) => Effect.sync(() => void secrets.delete(name)),
        listLabelled: (label, id) =>
            Effect.sync(() => ({
                sandboxes: [...sandboxes.entries()]
                    .filter(([, kept]) => kept.labels[labelNames[label]] === id)
                    .map(([sandbox]) => sandbox),
            })),
    };
    return {
        layer: Layer.succeed(SandboxesAt, SandboxesAt.of({ open: () => Effect.succeed(provider) })),
        sandboxes,
        secrets,
        files,
        commands,
    };
};
