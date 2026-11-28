# Design language: how every screen looks and behaves

Screens of the same kind look and behave the same everywhere. Values live in the tokens and looks in the stories; only the rules no code shows are here.

## Principles

- Consistency over local taste: one pattern per need, reused by every screen.
- Words are the product's, in the person's language: a message says what happened and what to do next, never a code, a stack or an id.
- State is never colour alone: it is also an icon or a word. Colour is spent on problems, and one accent marks only the main action; a met rule stays in the text colour.

## The four states

Every list, page and section of a page shows content, loading, no data and error, the same way throughout, so one failing never takes down its neighbours.

- Loading is shaped like the content, `Skeleton`; never a spinner or a blank page.
- No data says why and what to do next, `NoDataState`; it is not an error.
- Error says what went wrong and offers the control that tries again, `ErrorState`; it is announced to a screen reader and is not an empty list.

## Screens

- Every list, form and page is reachable and operable with the keyboard and a screen reader: focus is visible and follows the order read, and every control has an accessible name.
- A page opens with a breadcrumb, `Trail`, then a heading and a subheading, `PageOpening`; its sections have a heading and a thin rule, never a card, and stack in `Sections`, whose gap no screen overrides.
- A screen never sets its own density or offers a control for it; every screen is built and checked in both themes and both densities.
- An icon beside a word is hidden from a screen reader; an icon alone is a control or a signal and has a name.
- Movement says where something came from or went and never decorates; nothing waits for it to end, and less motion shows the same state without it.
- A brief message names its severity in words first, with an icon, and is announced without taking focus, politely except an error; it holds nothing a person must do.

## Forms

- A form sits on its own page when it is short, in its own section when it shares a page, and in a raised layer when it opens from a control; its measure is one reading column.
- A field's label sits above it and its hint, one line, directly under it; an error takes the line between them, in words, and the hint stays.
- An error appears when a person leaves a field, never while they first type in it; once shown, it follows what they type until it is fixed.
- The action that completes a form is disabled until every field passes and while it runs; it comes first, then Cancel, neither named OK or Yes.
- A status shows only for a check a person waits on: Checking in words, a met rule as its check icon alone, a broken one in words.
- A help link sits at the end of a raised layer's title, worded Learn more.
- An irreversible consequence is told where a person acts: in the action's name, and in the raised layer that asks to confirm it.
