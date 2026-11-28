import { makeInMemoryVault } from "@repo-sandbox/vault/in-memory-vault";
import { SecretRef } from "@repo-sandbox/vault/vault";
import { VaultsAt } from "@repo-sandbox/vault/vaults-at";
import { ConfigProvider, Effect, Layer, Redacted } from "effect";
import { describe, expect, it } from "vitest";
import { checkModelIsReachable } from "../src/features/broker/operations";

// The check the broker makes before it serves, with the in-memory vault standing for the application vault.

const applicationModelKey = "sk-application-model-secret";
const settings = {
    APPLICATION_VAULT_ADDRESS: "https://kv-app-test.vault.azure.net/",
    MODEL_PROVIDER: "azure",
    MODEL_ID: "a-deployment",
    MODEL_ENDPOINT: "https://models.example.com/openai/v1",
    MODEL_PATH: "/responses",
    MODEL_KEY_HEADER: "api-key",
};

const startedWith = (holding: boolean) => {
    const { vault } = makeInMemoryVault();
    const put = holding
        ? vault.put(SecretRef.make({ kind: "application-model-key" }), Redacted.make(applicationModelKey))
        : Effect.void;
    return put.pipe(
        Effect.andThen(Effect.exit(checkModelIsReachable)),
        Effect.provide(
            Layer.mergeAll(
                Layer.succeed(VaultsAt, VaultsAt.of({ open: () => Effect.succeed(vault) })),
                ConfigProvider.layer(ConfigProvider.fromEnv({ env: settings })),
            ),
        ),
        Effect.runPromise,
    );
};

describe("a broker started with an application vault", () => {
    it("without the model's key stops, naming the secret and never a value", async () => {
        const exit = await startedWith(false);

        expect(exit._tag).toBe("Failure");
        const said = JSON.stringify(exit) + String(exit._tag === "Failure" ? exit.cause : "");
        expect(said).toContain("application-model-key");
        expect(said).not.toContain(applicationModelKey);
    });

    it("holding the model's key goes on to serve", async () => {
        const exit = await startedWith(true);

        expect(exit._tag).toBe("Success");
    });
});
