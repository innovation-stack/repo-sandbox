import { afterEach, describe, expect, it } from "vitest";
import { programWorld, type ProgramWorld } from "./support/program";

// The program run as a sandbox runs it, given its model by the application's model setting.

let world: ProgramWorld | undefined;
afterEach(() => {
    world?.dispose();
    world = undefined;
});

describe("a program started with a model setting", () => {
    it("asks the model of the provider the setting names, at the endpoint the setting names", async () => {
        world = programWorld({ kind: "answers", text: "Hello back" }, "0.05,0.05", {
            provider: "azure",
            model: "the-configured-deployment",
        });
        await world.start();

        const status = await world.ask("model-setting-request", "Hello world");

        expect(status).toMatchObject({ status: "done", answer: "Hello back" });
        expect(world.model.calls()).toEqual([{ path: "/openai/v1/responses", model: "the-configured-deployment" }]);
    }, 60_000);

    it("stops when the provider is one pi-ai does not know, naming the setting", async () => {
        world = programWorld({ kind: "answers", text: "Hello back" }, "0.05,0.05", { provider: "no-such-provider" });

        const ended = await world.startToTheEnd();

        expect(ended.exitCode).not.toBe(0);
        expect(ended.printed).toContain("MODEL_PROVIDER");
        expect(ended.printed).not.toContain("no-such-provider");
        expect(world.model.asked()).toBe(0);
    }, 60_000);
});
