import { afterEach, describe, expect, it } from "vitest";
import { programWorld, type ProgramWorld } from "./support/program";

// The program run as a sandbox runs it, a command at a time, asked twice with one request key.

let world: ProgramWorld | undefined;
afterEach(() => {
    world?.dispose();
    world = undefined;
});

describe("a prompt sent again with a request key the program already answered", () => {
    it("returns the first run and does not ask the model again", async () => {
        world = programWorld({ kind: "answers", text: "Hello back" });
        await world.start();

        const first = await world.ask("repeated-request", "Hello world");
        expect(first).toMatchObject({ status: "done", answer: "Hello back" });
        expect(world.model.asked()).toBe(1);

        const again = await world.ask("repeated-request", "Hello world");

        expect(again).toEqual(first);
        expect(world.model.asked()).toBe(1);
    }, 60_000);
});
