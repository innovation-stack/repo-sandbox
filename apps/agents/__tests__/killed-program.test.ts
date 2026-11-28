import { afterEach, describe, expect, it } from "vitest";
import { programWorld, type PrintedStatus, type ProgramWorld } from "./support/program";

// The program run as a sandbox runs it, killed in the middle of a request and started again on the same storage file.

let world: ProgramWorld | undefined;
afterEach(() => {
    world?.dispose();
    world = undefined;
});

const untilEnded = async (program: ProgramWorld, requestKey: string) => {
    let status: PrintedStatus | undefined;
    for (let tries = 0; tries < 120; tries += 1) {
        status = await program.status(requestKey);
        if (status !== undefined && status.status !== "running") {
            return status;
        }
        await Bun.sleep(500);
    }
    return status;
};

describe("a request still running when the program is killed and started again", () => {
    it("finishes by itself and shows its second attempt", async () => {
        world = programWorld({ kind: "answers", text: "Hello back", afterMs: 4_000 });
        await world.start();

        // The caller's command ends with the program, as it does in a sandbox; the request was still running.
        const caller = world.ask("killed-request", "Hello world");
        await Bun.sleep(1_500);
        expect((await world.status("killed-request"))?.status).toBe("running");
        world.kill();
        await caller;

        await world.start();
        const status = await untilEnded(world, "killed-request");

        expect(status).toMatchObject({ status: "done", answer: "Hello back", attempt: 2 });
    }, 120_000);
});
