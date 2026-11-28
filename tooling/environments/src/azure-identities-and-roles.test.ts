import { Effect, Layer, Sink, Stream } from "effect";
import { ChildProcessSpawner } from "effect/process";
import { describe, expect, it } from "vitest";
import type { Environment } from "./environments";
import { installAzureIdentitiesAndRoles } from "./azure-identities-and-roles";

const subscription = "00000000-0000-4000-8000-000000000001";

const dev: Environment = {
    name: "dev",
    composeFile: "compose.yaml",
    envFile: ".env.local",
    exampleFile: ".env.example",
    azureIdentitiesAndRoles: true,
    ports: {},
    services: "",
    apps: "",
};

/** A machine whose every command is recorded and answers with the given output and exit code. */
const machine = (output = "Azure identities and roles are installed: nothing changed\n", exit = 0) => {
    const ran: { program: string; args: readonly string[]; env: Record<string, string | undefined> }[] = [];
    const encoded = new TextEncoder().encode(output);
    const layer = Layer.succeed(
        ChildProcessSpawner.ChildProcessSpawner,
        ChildProcessSpawner.make((command) => {
            if (command._tag !== "StandardCommand") {
                return Effect.die("a piped command");
            }
            ran.push({
                program: command.command,
                args: command.args,
                env: { ...command.options.env },
            });
            return Effect.succeed(
                ChildProcessSpawner.makeHandle({
                    pid: ChildProcessSpawner.ProcessId(1),
                    exitCode: Effect.succeed(ChildProcessSpawner.ExitCode(exit)),
                    isRunning: Effect.succeed(false),
                    kill: () => Effect.void,
                    stdin: Sink.drain,
                    stdout: Stream.make(encoded),
                    stderr: Stream.empty,
                    all: Stream.make(encoded),
                    getInputFd: () => Sink.drain,
                    getOutputFd: () => Stream.empty,
                    unref: Effect.succeed(Effect.void),
                }),
            );
        }),
    );
    return { ran, layer };
};

describe("starting the development environment", () => {
    it("installs the Azure identities and roles on its own as the developer's account when the env file names a subscription", async () => {
        const { ran, layer } = machine();

        const said = await Effect.runPromise(
            installAzureIdentitiesAndRoles(dev, { AZURE_SUBSCRIPTION_ID: subscription }).pipe(Effect.provide(layer)),
        );

        expect(ran).toHaveLength(1);
        expect(ran[0]?.program).toBe("bun");
        expect(ran[0]?.args.join(" ")).toContain("azure:install-identities-and-roles");
        expect(ran[0]?.env.AZURE_SUBSCRIPTION_ID).toBe(subscription);
        expect(ran[0]?.env.AZURE_CLIENT_ID).toBeUndefined();
        expect(said).toBe("Azure identities and roles are installed: nothing changed");
    });

    it("runs no installer and says it skipped when the env file names no subscription", async () => {
        const { ran, layer } = machine();

        for (const env of [{}, { AZURE_SUBSCRIPTION_ID: "" }]) {
            const said = await Effect.runPromise(installAzureIdentitiesAndRoles(dev, env).pipe(Effect.provide(layer)));

            expect(said).toContain("skipped");
        }
        expect(ran).toEqual([]);
    });

    it("stops the start with the installer's own error and what to do when the installer fails", async () => {
        const { layer } = machine("Cannot install: provider Microsoft.App failed with 403\n", 1);

        const failure = await Effect.runPromise(
            Effect.flip(
                installAzureIdentitiesAndRoles(dev, { AZURE_SUBSCRIPTION_ID: subscription }).pipe(
                    Effect.provide(layer),
                ),
            ),
        );

        expect(failure).toMatchObject({ _tag: "StepFailed", step: "Azure identities and roles" });
        expect(JSON.stringify(failure)).toContain("Cannot install");
        expect(JSON.stringify(failure)).toContain("az login");
    });
});
