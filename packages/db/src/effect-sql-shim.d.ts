// drizzle-orm 1.0.0-rc.5-5935859 types its Effect drivers against `effect/unstable/sql/SqlError`, the module's path
// before Effect 4.0 made SQL stable at `effect/sql`. Its JavaScript never imports it, so only the types need the old
// path. Remove this file (and its test) once a release with drizzle#6429 is pinned. drizzle-orm and drizzle-kit stay
// at 1.0.0-rc.5-5935859 until then: the `@rc` tag crashes on Effect 4.0.x (drizzle#6162).
declare module "effect/unstable/sql/SqlError" {
    export { SqlError } from "effect/sql/SqlError";
}
