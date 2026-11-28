import { Effect, ManagedRuntime } from "effect";
import { SqlClient } from "effect/sql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DbTest } from "../../src/testing";

const runtime = ManagedRuntime.make(DbTest);
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

describe("an organization name", () => {
    it("that repeats another ignoring case is refused, as a project name that does is", async () => {
        const outcome = await runtime.runPromise(
            Effect.gen(function* () {
                const sql = yield* SqlClient.SqlClient;
                yield* sql`insert into organizations (id, name, slug, created_at) values (${Bun.randomUUIDv7()}, ${"Acme"}, ${"acme"}, now())`;
                return yield* sql`insert into organizations (id, name, slug, created_at) values (${Bun.randomUUIDv7()}, ${"acme"}, ${"acme-2"}, now())`.pipe(
                    Effect.flip,
                );
            }).pipe(Effect.orDie),
        );

        expect(outcome._tag).toBe("SqlError");
    });
});
