# db: the Postgres schema, migrations and repositories, through Drizzle on Effect v4

- Row types never leave this layer: repositories decode rows into the domain's schemas, and a transaction holds no call to another system.
- An operation's tables, repositories and migration arrive with the story that builds it, never with a design.
- A timestamp comes from `DateTime.nowAsDate`, and the repository makes an id with `Bun.randomUUIDv7()`.
- Read `docs/schema-changes.md` for a table, relation or migration; the drizzle pin: `src/effect-sql-shim.d.ts`.

## Verify

- `bun run verify`
