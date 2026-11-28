import { describe, expect, it } from "vitest";
import brokerOpenapi from "../broker-openapi.json" with { type: "json" };
import openapi from "../openapi.json" with { type: "json" };

// The contracts as they are committed, read as plain JSON: a client reads these files, so a field a later change adds to
// either shows here whoever wrote it.

const cloudWord =
    /cloud|azure|vault|resource|subscription|tenant|principal|region|workspace[ -]?(id|key|name)|sandbox[ -]?group|secret[ -]?store|^address$|^arm/i;

const contracts = { "openapi.json": openapi, "broker-openapi.json": brokerOpenapi } as const;

/** The names of every field and parameter, and every enumerated or constant value, with where each is. */
const namesIn = (value: unknown, at = "#"): { readonly at: string; readonly name: string }[] => {
    if (Array.isArray(value)) {
        return value.flatMap((item, index) => namesIn(item, `${at}/${String(index)}`));
    }
    if (value === null || typeof value !== "object") {
        return [];
    }
    const node = value as Record<string, unknown>;
    const fields =
        node.properties !== null && typeof node.properties === "object"
            ? Object.keys(node.properties).map((name) => ({ at: `${at}/properties/${name}`, name }))
            : [];
    const parameter =
        typeof node.name === "string" && typeof node.in === "string" ? [{ at: `${at}/name`, name: node.name }] : [];
    const values = [node.const, ...(Array.isArray(node.enum) ? (node.enum as unknown[]) : [])]
        .filter((each): each is string => typeof each === "string")
        .map((name) => ({ at: `${at}/value`, name }));
    return [
        ...fields,
        ...parameter,
        ...values,
        ...Object.entries(node).flatMap(([key, child]) => namesIn(child, `${at}/${key}`)),
    ];
};

describe("the API contract", () => {
    for (const [file, contract] of Object.entries(contracts)) {
        it(`has no field, parameter or value that can carry a cloud resource: ${file}`, () => {
            const found = namesIn(contract).filter(({ name }) => cloudWord.test(name));

            expect(found).toEqual([]);
        });
    }
});
