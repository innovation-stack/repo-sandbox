import { ProvisionerAlreadyRunning } from "@repo-sandbox/domain/organization/errors";
import { ProvisionerLock } from "@repo-sandbox/domain/organization/ports";
import { Effect, Layer } from "effect";
import { SqlClient, SqlError } from "effect/sql";
import { unavailableOrDie } from "./client/failures";

// A session-level advisory lock, which Postgres releases when the connection holding it closes: a provisioner that was
// killed leaves nothing to clean up. The connection is reserved for as long as the lock is held, because a lock taken
// on a pooled connection would outlive the use that took it.
const lockKey = "provisioner";

export const ProvisionerLockDb = Layer.effect(
    ProvisionerLock,
    Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const acquire = Effect.gen(function* () {
            const connection = yield* sql.reserve;
            const rows: unknown = yield* connection.execute(
                "select pg_try_advisory_lock(hashtext($1)) as held",
                [lockKey],
                undefined,
            );
            const held = Array.isArray(rows) && (rows[0] as { held?: unknown } | undefined)?.held === true;
            if (!held) {
                return yield* new ProvisionerAlreadyRunning();
            }
            // The connection goes back to the pool when the scope closes, so the lock is let go first.
            yield* Effect.addFinalizer(() =>
                connection.execute("select pg_advisory_unlock(hashtext($1))", [lockKey], undefined).pipe(Effect.ignore),
            );
        }).pipe(Effect.withSpan("ProvisionerLock.acquire"), Effect.catchIf(SqlError.isSqlError, unavailableOrDie));
        return ProvisionerLock.of({ acquire });
    }),
);
