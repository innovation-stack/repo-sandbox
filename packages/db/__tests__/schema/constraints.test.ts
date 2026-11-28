import { Effect, ManagedRuntime } from "effect";
import { SqlClient, SqlError } from "effect/sql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DbTest, newOrganization } from "../../src/testing";

// Each rule the domain's value types state is repeated by a `CHECK`, so a row written outside the repositories cannot
// break it. The checks hold what decoding has already done: trimmed, NFC, and lower-cased for an email.
const runtime = ManagedRuntime.make(DbTest);
beforeAll(() => runtime.runPromise(Effect.void), 30_000);
afterAll(() => runtime.dispose());

/** The constraint the database named when it refused the row, or "accepted". */
const outcomeOf = (insert: (sql: SqlClient.SqlClient, organization: string) => Effect.Effect<unknown, unknown>) =>
    runtime.runPromise(
        Effect.gen(function* () {
            const sql = yield* SqlClient.SqlClient;
            const organization = yield* newOrganization;
            return yield* insert(sql, organization.id).pipe(
                Effect.as("accepted"),
                Effect.catch((error) => {
                    const cause = SqlError.isSqlError(error) ? error.reason.cause : undefined;
                    return Effect.succeed(
                        typeof cause === "object" && cause !== null && "constraint" in cause
                            ? String(cause.constraint)
                            : "not a constraint failure",
                    );
                }),
            );
        }),
    );

const project = (name: string) => (sql: SqlClient.SqlClient, organization: string) =>
    sql`insert into projects (id, organization_id, name, slug, created_at) values (${Bun.randomUUIDv7()}, ${organization}, ${name}, ${`p-${Bun.randomUUIDv7()}`}, now())`;
const user = (displayName: string, email: string | null) => (sql: SqlClient.SqlClient, organization: string) =>
    sql`insert into users (id, organization_id, display_name, email, created_at) values (${Bun.randomUUIDv7()}, ${organization}, ${displayName}, ${email}, now())`;

describe("the project name check", () => {
    it.each([
        ["Alpha", "accepted"],
        ["支付系统", "accepted"],
        ["a".repeat(20), "accepted"],
        ["", "projects_name_valid"],
        [" Alpha", "projects_name_valid"],
        ["Alpha ", "projects_name_valid"],
        ["a".repeat(21), "projects_name_valid"],
        ["é", "projects_name_valid"],
        ["Alpha\u0001", "projects_name_valid"],
    ])("name %j is %s", async (name, expected) => {
        expect(await outcomeOf(project(name))).toBe(expected);
    });
});

describe("the user checks", () => {
    it.each([
        ["Ada", "accepted"],
        ["王小明", "accepted"],
        ["a".repeat(80), "accepted"],
        ["", "users_display_name_valid"],
        [" Ada", "users_display_name_valid"],
        ["a".repeat(81), "users_display_name_valid"],
        ["Ada\nLovelace", "users_display_name_valid"],
    ])("display name %j is %s", async (displayName, expected) => {
        expect(await outcomeOf(user(displayName, null))).toBe(expected);
    });

    it.each([
        ["ada@example.com", "accepted"],
        [null, "accepted"],
        ["Ada@example.com", "users_email_valid"],
        [" ada@example.com", "users_email_valid"],
        ["ada", "users_email_valid"],
        ["a@b@c", "users_email_valid"],
        ["a da@example.com", "users_email_valid"],
        [`${"a".repeat(250)}@b.co`, "users_email_valid"],
    ])("email %j is %s", async (address, expected) => {
        expect(await outcomeOf(user("Ada", address))).toBe(expected);
    });
});
