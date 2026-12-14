The checks found:
- azure-live-check: `bun run live-check` exited 1. Its output ends:
@repo-sandbox/db drizzle:migrate: No config path provided, using default 'drizzle.config.ts'
@repo-sandbox/db drizzle:migrate: Reading config file '/Users/anupvasudeva/me/projects/repo-sandbox/.claude/worktrees/shape-and-deliver-94c0d9/packages/db/drizzle.config.ts'
@repo-sandbox/db drizzle:migrate: Using 'bun' driver for database querying
@repo-sandbox/db: [⣷] applying migrations...[2K[1G[⣯] applying migrations...[2K[1G[⣟] applying migrations...[2K[1G[✓] migrations applied successfully!
@repo-sandbox/db drizzle:migrate: Exited with code 0
$ with-postgres bun --no-env-file src/main.ts
✖ Settings: /Users/anupvasudeva/me/projects/repo-sandbox/.claude/worktrees/shape-and-deliver-94c0d9/.env.local does not exist. Fix: copy .env.example to .env.local and fill in what its live check section names
with-postgres: `bun --no-env-file src/main.ts` exited 1
error: script "live-check" exited with code 1

- AC-1 has no passing test
- AC-2 has no passing test
- AC-3 has no passing test
- AC-4 has no passing test
- AC-5 has no passing test
- AC-6 has no passing test