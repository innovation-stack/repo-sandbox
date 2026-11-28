import { OpenApi } from "effect/http-api";
import { describe, expect, it } from "vitest";
import { BrokerApi } from "./group";

/** The text `openapi:generate` writes for a document and `openapi:check` compares with the committed copy. */
const rendered = (document: unknown) => `${JSON.stringify(document, null, 4)}\n`;

describe("the description check of the broker contract", () => {
    it("shows a change to the contract as a difference from the committed description", () => {
        const current = rendered(OpenApi.fromApi(BrokerApi));
        for (const operation of ["checkConnection", "listRepositories", "listFolder", "saveKey", "removeKey"]) {
            expect(current).toContain(`broker.${operation}`);
        }

        expect(rendered(OpenApi.fromApi(BrokerApi.prefix("/changed")))).not.toBe(current);
    });
});
