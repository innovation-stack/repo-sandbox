import { describe, expect, it } from "vitest";
import { brokerOpenApiDocument, cloudResourcePointers, openApiDocument } from "./openapi-document";

describe("the guard against a cloud resource in the contract", () => {
    it("finds no field, parameter or value of the contracts that names a piece of cloud", () => {
        expect(cloudResourcePointers(openApiDocument)).toEqual([]);
        expect(cloudResourcePointers(brokerOpenApiDocument)).toEqual([]);
    });

    it("finds a field, a parameter and a value that name a cloud resource, its address, or where it lives", () => {
        const document = {
            paths: { "/x": { get: { parameters: [{ name: "subscriptionId", in: "query" }] } } },
            components: {
                schemas: {
                    Organization: {
                        properties: {
                            name: { type: "string" },
                            vaultAddress: { type: "string" },
                            status: { enum: ["ready", "sandbox group"] },
                        },
                    },
                },
            },
        };

        expect(cloudResourcePointers(document)).toEqual([
            "#/paths/~1x/get/parameters/0/name",
            "#/components/schemas/Organization/properties/vaultAddress",
            "#/components/schemas/Organization/properties/status/enum",
        ]);
    });
});
