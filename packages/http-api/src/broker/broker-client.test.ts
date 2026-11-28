import { OrganizationId } from "@repo-sandbox/domain/organization/model";
import { ProjectId } from "@repo-sandbox/domain/project/model";
import { DocumentName, RequestKey, RunId, StageName } from "@repo-sandbox/domain/run/model";
import { Effect, Redacted, Schema } from "effect";
import { HttpClient } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { describe, expect, it } from "vitest";
import { BrokerApi } from "./group";

const organization = Schema.decodeSync(OrganizationId)("0192f5a0-7b1c-7000-8000-000000000001");
const project = Schema.decodeSync(ProjectId)("0192f5a0-7b1c-7000-8000-000000000002");
const key = Redacted.make("a-code-host-key");
const run = Schema.decodeSync(RunId)("0192f5a0-7b1c-7000-8000-000000000004");
const stage = Schema.decodeSync(StageName)("greet");
const name = Schema.decodeSync(DocumentName)("answer.md");
const requestKey = Schema.decodeSync(RequestKey)("0192f5a0-7b1c-7000-8000-000000000003");

/** A client generated from the contract, whose transport keeps the address of every request it is handed. */
const generate = Effect.gen(function* () {
    const sent: string[] = [];
    const transport = HttpClient.make((request) => {
        sent.push(request.url);
        return Effect.die("the test transport answers nothing");
    });
    const client = yield* HttpApiClient.makeWith(BrokerApi, {
        httpClient: transport,
        baseUrl: "http://broker.test",
    });
    return { client, sent };
});

describe("the client generated from the broker contract", () => {
    it("offers exactly the eight calls, each addressed to an organization", async () => {
        const { calls, sent } = await Effect.runPromise(
            Effect.gen(function* () {
                const { client, sent } = yield* generate;
                yield* Effect.exit(client.broker.checkConnection({ params: { organization }, query: { project } }));
                yield* Effect.exit(client.broker.listRepositories({ params: { organization }, query: { project } }));
                yield* Effect.exit(
                    client.broker.listFolder({ params: { organization }, query: { project, repository: "acme/shop" } }),
                );
                yield* Effect.exit(client.broker.saveKey({ params: { organization, project }, payload: { key } }));
                yield* Effect.exit(client.broker.removeKey({ params: { organization, project } }));
                yield* Effect.exit(
                    client.broker.requestRun({
                        params: { organization, project },
                        payload: { action: "hello", requestKey },
                    }),
                );
                yield* Effect.exit(client.broker.listDocuments({ params: { organization, project, run }, query: {} }));
                yield* Effect.exit(client.broker.readDocument({ params: { organization, project, run, stage, name } }));
                return { calls: Object.keys(client.broker).sort(), sent };
            }),
        );
        expect(calls).toEqual([
            "checkConnection",
            "listDocuments",
            "listFolder",
            "listRepositories",
            "readDocument",
            "removeKey",
            "requestRun",
            "saveKey",
        ]);
        expect(sent).toHaveLength(8);
        for (const url of sent) {
            expect(url).toContain(`/organizations/${organization}/`);
        }
    });

    it("refuses a call without an organization before it is sent", async () => {
        const { refused, sent } = await Effect.runPromise(
            Effect.gen(function* () {
                const { client, sent } = yield* generate;
                const none = {} as never;
                const exits = yield* Effect.all([
                    Effect.exit(client.broker.checkConnection({ params: none, query: { project } })),
                    Effect.exit(client.broker.listRepositories({ params: none, query: { project } })),
                    Effect.exit(
                        client.broker.listFolder({ params: none, query: { project, repository: "acme/shop" } }),
                    ),
                    Effect.exit(client.broker.saveKey({ params: { project } as never, payload: { key } })),
                    Effect.exit(client.broker.removeKey({ params: { project } as never })),
                    Effect.exit(
                        client.broker.requestRun({
                            params: { project } as never,
                            payload: { action: "hello", requestKey },
                        }),
                    ),
                ]);
                return { refused: exits.map((exit) => exit._tag), sent };
            }),
        );
        expect(refused).toEqual(["Failure", "Failure", "Failure", "Failure", "Failure", "Failure"]);
        expect(sent).toEqual([]);
    });
});
