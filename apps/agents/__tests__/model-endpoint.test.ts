import { modelEnvironmentOf, modelSettingOf } from "@repo-sandbox/domain/application-setting/operations";
import { modelHostOf } from "@repo-sandbox/domain/sandbox/operations";
import { Effect } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { programWorld, type ProgramWorld } from "./support/program";

// The one place the model's endpoint is changed: the Model setting. The rule the broker puts on a run's sandbox comes
// from it by `modelHostOf`, and the environment the program is started with by `modelEnvironmentOf`.

const values = {
    MODEL_PROVIDER: "azure",
    MODEL_ID: "a-deployment",
    MODEL_PATH: "/responses",
    MODEL_KEY_HEADER: "api-key",
};

const settingAt = (endpoint: string) => Effect.runSync(modelSettingOf({ ...values, MODEL_ENDPOINT: endpoint }));

const worlds: ProgramWorld[] = [];
afterEach(() => {
    for (const world of worlds.splice(0)) {
        world.dispose();
    }
});

describe("the model's endpoint in the settings", () => {
    it("is followed by the egress rule and by the program from that one change", async () => {
        for (const path of ["/first/v1", "/second/v2"]) {
            // The rule needs a hostname, which a stand-in on this machine's address has not: the same change on a named host.
            const rule = Effect.runSync(modelHostOf(settingAt(`https://models.example.com${path}`)));
            const world = programWorld({ kind: "answers", text: "Hello back" }, "0.05,0.05", {
                environment: (baseUrl) => modelEnvironmentOf(settingAt(`${new URL(baseUrl).origin}${path}`)),
            });
            worlds.push(world);
            await world.start();

            const status = await world.ask("endpoint-request", "Hello world");

            expect(status).toMatchObject({ status: "done", answer: "Hello back" });
            expect(rule).toMatchObject({ host: "models.example.com", path: `${path}/responses` });
            expect(world.model.calls().map((call) => call.path)).toEqual([rule.path]);
        }
    }, 120_000);
});
