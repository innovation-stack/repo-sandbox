import { Effect, Option } from "effect";
import { describe, expect, it } from "vitest";
import type { ServiceRequest } from "./providers/azure-sandbox-service";
import { azureSandboxesFrom } from "./azure-sandboxes";
import { SandboxesAt } from "./sandboxes-at";
import { standInService } from "./testing/stand-in-service";

const group = (name: string) =>
    `/subscriptions/0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b/resourceGroups/rg-${name}/providers/Microsoft.App/sandboxGroups/sg-${name}`;

const stubbed = () => {
    const service = standInService();
    return { requests: service.requests, layer: azureSandboxesFrom(Option.none(), () => service.http) };
};

const dataCalls = (requests: readonly ServiceRequest[]) => requests.filter((request) => request.plane === "sandboxes");

describe("the sandbox provider opened at an organization's group", () => {
    it("is opened once for each address and reaches only that address's group", async () => {
        const { requests, layer } = stubbed();

        await Effect.runPromise(
            Effect.gen(function* () {
                const door = yield* SandboxesAt;
                const first = yield* door.open(group("acme"), new Date(0));
                const again = yield* door.open(group("acme"), new Date(0));
                const other = yield* door.open(group("beta"), new Date(0));
                expect(again).toBe(first);
                yield* first.delete({ id: "one" });
                yield* other.delete({ id: "two" });
            }).pipe(Effect.provide(layer)),
        );

        expect(requests.filter((request) => request.plane === "management")).toHaveLength(2);
        expect(dataCalls(requests).map((request) => request.url.includes("/sandboxGroups/sg-acme/"))).toEqual([
            true,
            false,
        ]);
        expect(dataCalls(requests).map((request) => request.url.includes("/sandboxGroups/sg-beta/"))).toEqual([
            false,
            true,
        ]);
    });

    it("refuses an address that is not a sandbox group's, so no token can be sent anywhere else", async () => {
        const { requests, layer } = stubbed();

        const exit = await Effect.runPromise(
            Effect.exit(
                SandboxesAt.use((door) => door.open("https://evil.example.com/", new Date(0))).pipe(
                    Effect.provide(layer),
                ),
            ),
        );

        expect(exit._tag === "Failure" && JSON.stringify(exit.cause)).toContain("misconfigured");
        expect(requests).toEqual([]);
    });
});
