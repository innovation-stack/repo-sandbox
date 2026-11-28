import { PgClient } from "@effect/sql-pg";
import * as PgDrizzle from "drizzle-orm/effect-postgres";
import { Context, Effect, Layer, type Redacted } from "effect";
import { relations } from "./relations";

/** What a composition root decodes and hands over: the pool's connection string, redacted. */
export type DbSettings = { readonly url: Redacted.Redacted };

/** RepoSandbox's database: Drizzle on Effect, with the relations of every table. */
export type Database = PgDrizzle.EffectPgDatabase<typeof relations>;

/** The one door to Postgres. Repositories `yield* Db`; only a composition root provides it. */
export class Db extends Context.Service<Db, Database>()("repo-sandbox/db/client/db/Db") {
    /** Drizzle over a `PgClient` the composition root provides. */
    static readonly layer = Layer.effect(
        Db,
        PgDrizzle.make({ relations }).pipe(Effect.provide(PgDrizzle.DefaultServices)),
    );

    /**
     * `layer` over one pool at the settings' URL, which it also exposes as `SqlClient` for the services that need raw
     * SQL. The composition root reads the connection string; this layer names no environment key.
     * @param settings the decoded settings
     * @returns `Db` and `SqlClient`, on one pool
     */
    static readonly layerFrom = (settings: DbSettings) =>
        Db.layer.pipe(Layer.provideMerge(PgClient.layer({ url: settings.url })));
}
