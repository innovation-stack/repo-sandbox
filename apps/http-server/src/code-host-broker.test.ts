import { OrganizationId } from "@repo-sandbox/domain/organization/model";
import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { ProjectId } from "@repo-sandbox/domain/project/model";
import { BrokerApi } from "@repo-sandbox/http-api/broker/group";
import { Effect, Exit, Redacted, Schema, Tracer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { describe, expect, it } from "vitest";
import { throughBroker } from "./code-host-broker";

const organization = { id: Schema.decodeSync(OrganizationId)("0192f5a0-7b1c-7000-8000-000000000001") };
const project = Schema.decodeSync(ProjectId)("0192f5a0-7b1c-7000-8000-000000000002");

/**
 * Asks the broker through its generated client, with a broker that answers one fixed response.
 * @param answer the broker's status and body
 * @param ask what to ask the port
 * @returns how the call ended, as the person's side sees it
 */
const asked = async (
    answer: { readonly status: number; readonly body?: unknown },
    ask: (broker: ReturnType<typeof throughBroker>) => Effect.Effect<void, unknown, OrganizationRepository>,
) =>
    Effect.runPromiseExit(
        Effect.gen(function* () {
            const transport = HttpClient.make((request) =>
                Effect.succeed(
                    HttpClientResponse.fromWeb(
                        request,
                        new Response(answer.body === undefined ? null : JSON.stringify(answer.body), {
                            status: answer.status,
                            headers: { "content-type": "application/json" },
                        }),
                    ),
                ),
            );
            const client = yield* HttpApiClient.makeWith(BrokerApi, {
                httpClient: transport,
                baseUrl: "http://broker.test",
            });
            return yield* ask(throughBroker(client));
        }).pipe(Effect.provideService(OrganizationRepository, organization)),
    );

/** The failure a call ended in, by its tag. */
const tagOf = (exit: Exit.Exit<void, unknown>) => (Exit.isFailure(exit) ? String(exit.cause) : "success");

describe("the broker as the domain's port", () => {
    it("tells a code host that refused the credentials from one that could not answer", async () => {
        const refused = await asked(
            { status: 503, body: { code: "CODE_HOST_UNAVAILABLE", reason: "refused" } },
            (broker) => broker.checkConnection(project),
        );
        const busy = await asked({ status: 503, body: { code: "CODE_HOST_UNAVAILABLE", reason: "busy" } }, (broker) =>
            broker.checkConnection(project),
        );

        expect(tagOf(refused)).toContain("CodeHostRefused");
        expect(tagOf(busy)).toContain("CodeHostBusy");
    });

    it("takes an organization whose secret store is not prepared as not ready, and not as a failure of the broker", async () => {
        const exit = await asked({ status: 200, body: { code: "SECRET_STORE_NOT_READY" } }, (broker) =>
            broker.saveKey(project, Redacted.make("key")),
        );

        expect(tagOf(exit)).toContain("OrganizationNotReady");
    });

    it("takes a secret store that could not answer as busy, and a saved key as done", async () => {
        const busy = await asked({ status: 503, body: { code: "SECRET_STORE_UNAVAILABLE" } }, (broker) =>
            broker.removeKey(project),
        );
        const saved = await asked({ status: 204 }, (broker) => broker.saveKey(project, Redacted.make("key")));

        expect(tagOf(busy)).toContain("CodeHostBusy");
        expect(tagOf(saved)).toBe("success");
    });

    it("tells an installation that is gone from a refusal and from a code host that could not answer when listing, and a check never tells gone", async () => {
        const reading = (reason: string) =>
            asked({ status: 503, body: { code: "CODE_HOST_UNAVAILABLE", reason } }, (broker) =>
                broker.listRepositories(project).pipe(Effect.asVoid),
            );
        const checking = await asked(
            { status: 503, body: { code: "CODE_HOST_UNAVAILABLE", reason: "gone" } },
            (broker) => broker.checkConnection(project),
        );

        expect(tagOf(await reading("gone"))).toContain("CodeHostGone");
        expect(tagOf(await reading("refused"))).toContain("CodeHostRefused");
        expect(tagOf(await reading("busy"))).toContain("CodeHostBusy");
        expect(tagOf(checking)).toContain("CodeHostRefused");
    });

    it("answers the repositories the broker lists with their default branches, and an organization not prepared as not ready", async () => {
        const listed = await Effect.runPromise(
            Effect.gen(function* () {
                const transport = HttpClient.make((request) =>
                    Effect.succeed(
                        HttpClientResponse.fromWeb(
                            request,
                            new Response(
                                JSON.stringify({
                                    repositories: [{ id: "acme/shop", name: "acme/shop", defaultBranch: "trunk" }],
                                }),
                                { status: 200, headers: { "content-type": "application/json" } },
                            ),
                        ),
                    ),
                );
                const client = yield* HttpApiClient.makeWith(BrokerApi, {
                    httpClient: transport,
                    baseUrl: "http://broker.test",
                });
                return yield* throughBroker(client).listRepositories(project);
            }).pipe(Effect.provideService(OrganizationRepository, organization)),
        );
        const notReady = await asked({ status: 200, body: { code: "SECRET_STORE_NOT_READY" } }, (broker) =>
            broker.listRepositories(project).pipe(Effect.asVoid),
        );

        expect(listed.map(({ fullName, defaultBranch }) => [fullName, defaultBranch])).toEqual([
            ["acme/shop", "trunk"],
        ]);
        expect(tagOf(notReady)).toContain("OrganizationNotReady");
    });

    it("tells a folder cut short, a repository no longer reached and a refusal apart when listing a folder, and names each entry by its own name", async () => {
        const reading = (answer: { readonly status: number; readonly body: unknown }) =>
            asked(answer, (broker) => broker.listFolder(project, "acme/shop", "src").pipe(Effect.asVoid));
        const listed = await Effect.runPromise(
            Effect.gen(function* () {
                const transport = HttpClient.make((request) =>
                    Effect.succeed(
                        HttpClientResponse.fromWeb(
                            request,
                            new Response(
                                JSON.stringify({
                                    entries: [
                                        { path: "src/web", type: "folder" },
                                        { path: "src/main.ts", type: "file" },
                                    ],
                                }),
                                { status: 200, headers: { "content-type": "application/json" } },
                            ),
                        ),
                    ),
                );
                const client = yield* HttpApiClient.makeWith(BrokerApi, {
                    httpClient: transport,
                    baseUrl: "http://broker.test",
                });
                return yield* throughBroker(client).listFolder(project, "acme/shop", "src");
            }).pipe(Effect.provideService(OrganizationRepository, organization)),
        );

        expect(
            tagOf(await reading({ status: 503, body: { code: "CODE_HOST_UNAVAILABLE", reason: "truncated" } })),
        ).toContain("FolderCutShort");
        expect(tagOf(await reading({ status: 404, body: { code: "FOLDER_NOT_FOUND" } }))).toContain("FolderGone");
        expect(
            tagOf(await reading({ status: 503, body: { code: "CODE_HOST_UNAVAILABLE", reason: "gone" } })),
        ).toContain("CodeHostGone");
        expect(
            tagOf(await reading({ status: 503, body: { code: "CODE_HOST_UNAVAILABLE", reason: "refused" } })),
        ).toContain("CodeHostRefused");
        expect(tagOf(await reading({ status: 200, body: { code: "SECRET_STORE_NOT_READY" } }))).toContain(
            "OrganizationNotReady",
        );
        expect(listed).toEqual([
            { name: "web", kind: "folder" },
            { name: "main.ts", kind: "file" },
        ]);
    });

    it("starts no span of the call for a folder, whose address holds the repository's name and the folder's path", async () => {
        const spans: Tracer.NativeSpan[] = [];
        const tracer = Tracer.make({
            span: (options) => {
                const span = new Tracer.NativeSpan(options);
                spans.push(span);
                return span;
            },
        });
        await asked({ status: 200, body: { entries: [] } }, (broker) =>
            broker
                .listFolder(project, "acme/shop", "src/secret-plans")
                .pipe(Effect.asVoid, Effect.provideService(Tracer.Tracer, tracer)),
        );

        expect(JSON.stringify(spans.map((span) => [...span.attributes.values()]))).not.toContain("secret-plans");
    });
});
