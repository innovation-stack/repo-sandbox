import { RequestKey } from "@repo-sandbox/domain/run/model";
import { ConfigProvider, Duration, Effect, Layer, Schema } from "effect";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AgentsService, isWorthAsking } from "./agents-service";
import { startStandInModel, type StandInModel } from "./testing/stand-in-model";

const key = Schema.decodeSync(RequestKey);

let folder = "";
let model: StandInModel;

beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "agents-"));
    model = startStandInModel({ kind: "answers", text: "Hello back" });
});

afterEach(() => {
    model.stop();
    rmSync(folder, { recursive: true, force: true });
});

const settings = () =>
    ConfigProvider.layer(
        ConfigProvider.fromUnknown({
            AGENTS_STORAGE_FILE: join(folder, "agents.sqlite"),
            MODEL_PROVIDER: "azure",
            MODEL_ID: "a-deployment",
            MODEL_ENDPOINT: model.baseUrl,
            MODEL_PATH: "/responses",
            MODEL_KEY_HEADER: "api-key",
        }),
    );

describe("a request key given twice", () => {
    it("returns the first request and does not ask the model again", async () => {
        const requestKey = key("greeting-1");
        const statuses = await Effect.runPromise(
            Effect.gen(function* () {
                const service = yield* AgentsService;
                yield* service.answer({ requestKey, prompt: "Hello world", folder });
                let first = yield* service.statusOf(requestKey);
                while (first.status === "running") {
                    yield* Effect.sleep(Duration.millis(50));
                    first = yield* service.statusOf(requestKey);
                }
                // The same key with another prompt is still the first request.
                const again = yield* service.answer({ requestKey, prompt: "Another prompt", folder });
                return { first, again };
            }).pipe(Effect.provide(AgentsService.layer.pipe(Layer.provide(settings()))), Effect.scoped),
        );

        expect(statuses.first).toMatchObject({ status: "done", answer: "Hello back", stopReason: "stop" });
        expect(statuses.again).toEqual(statuses.first);
        expect(model.asked()).toBe(1);
    });
});

describe("a model error's worth asking again", () => {
    it.each([
        'Azure OpenAI API error (429): {"code":"429","message":"Rate limit is exceeded."}',
        "Azure OpenAI API error (503): The server is overloaded.",
        "Request timed out.",
    ])("holds for a failure another try can mend: %s", (text) => {
        expect(isWorthAsking(text)).toBe(true);
    });

    it.each([
        'Azure OpenAI API error (401): {"code":"401","message":"Access denied due to invalid subscription key."}',
        'Azure OpenAI API error (400): {"code":"400","message":"The request is not valid."}',
    ])("does not hold for a failure that needs a person: %s", (text) => {
        expect(isWorthAsking(text)).toBe(false);
    });
});
