# Components: what ui holds and how each one is proved

Lint and `tokens:check` hold the mechanical rules and name the fix; this page holds the reasons.

## Before adding

- Run `shadcn add <name>` after `search`, `docs` and `view` (`bunx --no-install shadcn`), and keep the file as the CLI writes it, adapting only what lint refuses, and the padding and gaps of the primitives the stories show (badge, button, tooltip, empty, sidebar, list row, table, key hint, alert dialog) to RepoSandbox's named spacing steps; after `--overwrite` reconcile those by hand. Three more departures are kept, so reconcile them too: the list row marks the current row with a tint and a leading bar, so selection is not told by colour alone; the table has a numeric flag on its header and cell that right-aligns a column's numbers, since a screen may not restyle a primitive; the alert dialog carries the side panel's shadow, so the two frames match.
- No registry match means the docs and libraries of Base UI, assistant-ui or Storybook, then our own design, and the pull request says what each lacked.
- A plan for a component names the `add` command and the files it writes as its own step.

## After an add

- Components stay flat in `src/components/`, with no folders and no barrel, imported per file as `@repo-sandbox/ui/components/<name>`. Why: the CLI knows only the flat path, so `--diff` and `--overwrite` keep working, and a barrel loads every component in development.
- `cn` comes from shadcn's npm package, so there is no `utils.ts`; the `utils` alias in `components.json` exists only because the CLI's schema requires it, and ui's tsconfig keeps its one `paths` entry because the CLI resolves aliases only through it.
- Run `add` with stdin closed so it never prompts; it may overwrite a primitive we have, so read `--dry-run --diff` first. After it: list every file it wrote in `shadcnPrimitives` in `eslint.config.ts`, and move the variables it appended to `.storybook/storybook.css` into `theme.css`, each with a `light-dark()` value and its reason in a comment beside it.
- Don't `shadcn add` assistant-ui's registry blocks: the base thread block writes 24 files in folders, overwrites a primitive, uses Tailwind's numeric spacing and adds 9 unpinned dependencies. Use no `unstable_*` API and no `AssistantCloud`, which sends threads to assistant-ui's servers.

## Sidebar

- The provider sets `--sidebar-width` and `--sidebar-width-icon` inline, which no stylesheet beats, so the app passes them through its `style` prop.
- `use-mobile.ts` compares `max-width: 904px`, RepoSandbox's `md`, and Tailwind's `md:` shows the sidebar from 905 pixels: the two must agree, or a window between them shows neither the sidebar nor the sheet.
- Ctrl or Command and B toggles it, from anywhere, including a text field: the handler is the library's, and generated primitives stay as the CLI writes them (adapted only where lint refuses, and to the spacing steps above). Revisit when a text composer exists.
- On the rail a hidden label drops out of an entry's accessible name, so each entry carries an `aria-label` while folded.
