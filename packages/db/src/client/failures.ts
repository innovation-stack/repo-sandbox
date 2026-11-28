import { StorageUnavailable } from "@repo-sandbox/domain/storage/errors";
import { Cause, Effect } from "effect";
import { SqlError } from "effect/sql";

/**
 * The SQL failure inside what a repository's query failed with. Drizzle's Effect driver wraps the `SqlError` in an
 * `EffectDrizzleQueryError`, whose cause may itself be a `Cause`.
 */
const sqlErrorOf = (error: unknown) => {
    if (SqlError.isSqlError(error)) {
        return error;
    }
    const cause = typeof error === "object" && error !== null && "cause" in error ? error.cause : undefined;
    const failure = Cause.isCause(cause) ? Cause.squash(cause) : cause;
    return SqlError.isSqlError(failure) ? failure : undefined;
};

/** The state code Postgres gives a statement a foreign key refused. */
const foreignKeyViolationCode = "23503";

/**
 * Whether a query failed on the named unique index, and so on a rule the domain states.
 * @param error what the query failed with
 * @param constraint the unique index's name, exported by its table's schema file
 * @returns true when that index refused the row
 */
export const isUniqueViolation = (error: unknown, constraint: string) => {
    const reason = sqlErrorOf(error)?.reason;
    return reason?._tag === "UniqueViolation" && reason.constraint === constraint;
};

/**
 * Whether a query failed on a foreign key, which refuses a row that names a missing row, or the removal of a row that
 * another still names. The driver gives the state code of the failure and not a reason of its own, so it is read from
 * the cause.
 * @param error what the query failed with
 * @returns true when a foreign key refused the statement
 */
export const isForeignKeyViolation = (error: unknown) => {
    const reason = sqlErrorOf(error)?.reason;
    return (
        reason?._tag === "ConstraintError" &&
        typeof reason.cause === "object" &&
        reason.cause !== null &&
        "code" in reason.cause &&
        reason.cause.code === foreignKeyViolationCode
    );
};

const unavailable = (error: unknown) => {
    switch (sqlErrorOf(error)?.reason._tag) {
        case "ConnectionError":
            return new StorageUnavailable({
                reason: "unreachable",
                fix: "Check that the database is running and that DATABASE_URL names it, then retry.",
            });
        case "AuthenticationError":
        case "AuthorizationError":
            return new StorageUnavailable({
                reason: "unauthorized",
                fix: "The database refused the login or the statement: check the credentials and the role's grants.",
            });
        case "LockTimeoutError":
        case "StatementTimeoutError":
        case "DeadlockError":
        case "SerializationError":
            return new StorageUnavailable({
                reason: "busy",
                fix: "The database was busy or the statement ran too long: retry shortly.",
            });
        case "ConstraintError":
        case "SqlSyntaxError":
        case "UniqueViolation":
        case "UnknownError":
        case undefined:
            return undefined;
    }
};

/**
 * What a query's failure means to a caller: an unreachable, busy or refusing database is `StorageUnavailable`; any other
 * failure is a defect, which is logged with the query's name and never shown to a person.
 * @param error what the query failed with
 * @returns an effect that fails with `StorageUnavailable` or dies
 */
export const unavailableOrDie = (error: unknown): Effect.Effect<never, StorageUnavailable> => {
    const failure = unavailable(error);
    return failure === undefined ? Effect.die(error) : Effect.fail(failure);
};
