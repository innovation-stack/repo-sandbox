import { StorageUnavailable } from "@repo-sandbox/domain/storage/errors";
import { Effect } from "effect";
import { SqlError } from "effect/sql";
import { describe, expect, it } from "vitest";
import { isForeignKeyViolation, isUniqueViolation, unavailableOrDie } from "./failures";

const failing = (reason: SqlError.SqlError["reason"]) => new SqlError.SqlError({ reason });
const cause = new Error("driver detail");

describe("what a failed query means", () => {
    it.each([
        [new SqlError.ConnectionError({ cause }), "unreachable"],
        [new SqlError.AuthenticationError({ cause }), "unauthorized"],
        [new SqlError.StatementTimeoutError({ cause }), "busy"],
        [new SqlError.DeadlockError({ cause }), "busy"],
    ])("%s is storage unavailable, %s", async (reason, expected) => {
        const failure = await Effect.runPromise(Effect.flip(unavailableOrDie(failing(reason))));

        expect(failure).toBeInstanceOf(StorageUnavailable);
        expect(failure.reason).toBe(expected);
    });

    it("is a defect when it is not the database's availability", async () => {
        const exit = await Effect.runPromiseExit(unavailableOrDie(failing(new SqlError.SqlSyntaxError({ cause }))));

        expect(exit._tag).toBe("Failure");
        expect(exit._tag === "Failure" && exit.cause.reasons.some((reason) => reason._tag === "Die")).toBe(true);
    });

    it("finds a unique violation of the named index only", () => {
        const violation = failing(new SqlError.UniqueViolation({ cause, constraint: "an_index" }));

        expect(isUniqueViolation(violation, "an_index")).toBe(true);
        expect(isUniqueViolation(violation, "another_index")).toBe(false);
        expect(isUniqueViolation(failing(new SqlError.ConnectionError({ cause })), "an_index")).toBe(false);
    });

    it("finds a foreign key violation by the state code of the driver's failure", () => {
        const refused = failing(
            new SqlError.ConstraintError({ cause: Object.assign(new Error("driver detail"), { code: "23503" }) }),
        );
        const notNull = failing(
            new SqlError.ConstraintError({ cause: Object.assign(new Error("driver detail"), { code: "23502" }) }),
        );

        expect(isForeignKeyViolation(refused)).toBe(true);
        expect(isForeignKeyViolation(notNull)).toBe(false);
        expect(isForeignKeyViolation(failing(new SqlError.ConnectionError({ cause })))).toBe(false);
    });
});
