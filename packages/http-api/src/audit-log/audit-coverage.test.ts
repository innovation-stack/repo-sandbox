import { AuditLogKind } from "@repo-sandbox/domain/audit-log/model";
import { Context, Option } from "effect";
import { HttpApi } from "effect/http-api";
import { describe, expect, it } from "vitest";
import { Api } from "../api";
import { Audited } from "../middleware/audited";

const reads = new Set(["GET", "HEAD", "OPTIONS", "TRACE"]);

const endpoints: { readonly name: string; readonly changesState: boolean; readonly kinds: readonly string[] }[] = [];
HttpApi.reflect(Api, {
    onGroup: () => undefined,
    onEndpoint: ({ endpoint, mergedAnnotations }) => {
        endpoints.push({
            name: `${endpoint.method} ${endpoint.path}`,
            changesState: !reads.has(endpoint.method),
            kinds: Option.getOrElse(Context.getOption(mergedAnnotations, Audited), () => []),
        });
    },
});

describe("the endpoints of the api", () => {
    const changing = endpoints.filter((endpoint) => endpoint.changesState);
    const reading = endpoints.filter((endpoint) => !endpoint.changesState);

    it("has endpoints that change state", () => {
        expect(changing.length).toBeGreaterThan(0);
    });

    for (const { name, kinds } of changing) {
        it(`${name} changes state and records an entry of a kind from the closed set`, () => {
            expect(kinds.length).toBeGreaterThan(0);
            expect(kinds.filter((kind) => !AuditLogKind.literals.some((known) => known === kind))).toEqual([]);
        });
    }

    for (const { name, kinds } of reading) {
        it(`${name} only reads and records nothing`, () => {
            expect(kinds).toEqual([]);
        });
    }
});
