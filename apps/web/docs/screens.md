# Screens: how web builds what a person sees

- web takes its styles from `@repo-sandbox/ui/theme.css` alone: `shadcn add` does not run here, and `components.json` exists only so `@shadcn/lint` finds the theme.
- The frame's fold button is ours, because the registry's trigger sits in the header and would move with the navigation's width.
- The principles, the states a list or page shows and the rules every screen follows are in `packages/ui/docs/design-language.md`.
