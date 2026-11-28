import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { modelEnvironmentOf, modelSettingOf } from "./operations";

const values = {
    MODEL_PROVIDER: "azure",
    MODEL_ID: "a-deployment",
    MODEL_ENDPOINT: "https://models.example.com/openai/v1",
    MODEL_PATH: "/responses",
    MODEL_KEY_HEADER: "api-key",
};

const setting = (overrides: Readonly<Record<string, string | undefined>> = {}) =>
    Effect.runSync(modelSettingOf({ ...values, ...overrides }));

describe("the model setting", () => {
    it("names the first value that is missing or malformed and never echoes it", () => {
        const refused = Effect.runSync(
            Effect.flip(modelSettingOf({ ...values, MODEL_ENDPOINT: "ftp://secret-host/", MODEL_PATH: undefined })),
        );

        expect(refused.setting).toBe("MODEL_ENDPOINT");
        expect(JSON.stringify(refused)).not.toContain("secret-host");
    });

    it("reads an empty prefix as none", () => {
        expect(setting({ MODEL_KEY_PREFIX: "" }).prefix).toBeUndefined();
        expect(setting({ MODEL_KEY_PREFIX: "Bearer " }).prefix).toBe("Bearer ");
    });

    it("gives the program an environment that reads back as the same setting", () => {
        const changed = setting({ MODEL_ENDPOINT: "https://other.example.org/v2", MODEL_KEY_PREFIX: "Bearer " });

        expect(Effect.runSync(modelSettingOf(modelEnvironmentOf(changed)))).toEqual(changed);
    });
});
