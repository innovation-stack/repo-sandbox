# ui: the presentational React components every screen is built from, themed with RepoSandbox, shown in Storybook 10

Stack: TypeScript, React 19, Tailwind 4, shadcn on Base UI, Storybook 10; follow their current practice, and WCAG 2.2 AA.

- Presentational only: data and callbacks arrive as props; a piece only one route uses belongs in web.
- Before adding a component, follow `docs/components.md`: the registry first, never a hand-copy.
- A story for every state a component shows; a design adds nothing here until its variant is picked.
- Read `docs/design-language.md` before building or changing what a list or page shows.

## Verify

- `bun run verify`
