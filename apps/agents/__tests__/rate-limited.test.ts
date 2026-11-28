import { afterEach, describe, expect, it } from "vitest";
import { programWorld, type ProgramWorld } from "./support/program";

// The program run as a sandbox runs it, a command at a time, against a model that keeps answering with its rate limit.

let world: ProgramWorld | undefined;
afterEach(() => {
    world?.dispose();
    world = undefined;
});

describe("a request whose model keeps answering with a rate limit", () => {
    it("fails with a model error and the provider's text when the rate limit outlasts the retries, and is never done", async () => {
        const providerText = "Rate limit is exceeded. Try again in 60 seconds.";
        world = programWorld({ kind: "rate limited", text: providerText });
        await world.start();

        const status = await world.ask("rate-limited-request", "Hello world");

        expect(status?.status).toBe("failed");
        expect(status).toMatchObject({ reason: "model error" });
        expect(status?.text).toContain(providerText);
        expect(status?.answer).toBeUndefined();
        // The model was asked again after the first refusal, not given up on at once.
        expect(world.model.asked()).toBeGreaterThan(1);
    }, 60_000);
});
