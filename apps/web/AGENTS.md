# web: the React SPA people use, on TanStack Router and TanStack Query

- A screen is built from `@repo-sandbox/ui` components with data as props, reads server data only through Query, and uses the product's own words; its code sits in `src/features/<capability>/`.
- Read `docs/` before a screen, route, query or journey test.

## Verify

- `bun run verify`

## Design variants

- Variants: `apps/web/src/routes/design/{story}`, one folder per variant.
- Picked to: `apps/web/src/routes/**`.
- After a pick: `bun run --cwd apps/web routes:generate`, `bun run unused:check`.
