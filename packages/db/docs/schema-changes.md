# Changing the schema safely

api rolls out while the old version still runs, and the migration job runs first, so **every migration must work with the code that is live now**, not only with the code it ships with. Test: would the version deployed today still run correctly after it?

- Every schema change ships with `bun run drizzle:generate --name <what changed>`, never written by hand; `--custom` is for what the generator cannot write.
- No rename in one step: the generator prompts on a rename and runs unattended. A rename is expand then contract: add the new column, write both, backfill, drop the old one in a later release. A change that drops one check or index and adds another of the same kind to a table asks the same question: generate the drop and the addition as two migrations.
- `NOT NULL` or a drop comes only once no live code needs the old shape. A backfill is its own idempotent job, batched and safe to rerun, never part of a migration, so no long update holds locks during the deploy.
- A migration that touches an existing table sets `lock_timeout` and `statement_timeout` first. An index on a big table is built `CONCURRENTLY`, alone in a `--custom` file, because migrations run in a transaction.
- A `CHECK` repeats a domain rule the database can state (trim, NFC, length, control characters, an email's shape); a rule with no portable form, such as letters of any script, stays in the domain.
- When two branches each add a migration, `drizzle:check` fails: drop your unmerged migration, rebase, and generate it again.
- Migrations hold no seed data: a migrated database is empty (`remove-default-organization` removes the organization an early migration created, unless it holds a project); `push` touches only a throwaway local database.
- A table name is the glossary's code name in snake case and plural; a word the glossary lacks is a gap to raise, not one to invent.
