<!-- markdownlint-disable-file MD033 MD041 -->
<!-- A functional story's body, tags `story` `functional`, and `prototypes` when the look or flow is a real choice:
     the tracker shows the title above it, so it starts at ##. A plain imperative title of 72 characters or fewer,
     no type prefix, no emoji, no line crediting the tool that wrote it, no local plan or path a clone doesn't have.
     Use the product's own words. Delete a section with nothing to say, never leave one empty, remove every comment. -->

## Story

<!-- As a <role>, I want <capability>, so that <outcome>. -->

## Context

<!-- Linked issues and pull requests (#7), the decision docs that apply and constraints; for a screen, how it should
     look (sizes, colours, motion, icons) as a design note, never a criterion. -->

## Acceptance criteria

<!-- One paragraph per criterion, with no blank line inside it and no list item anywhere in this section: a blank line
     splits a criterion in two, and a list item joins every paragraph to the item above it. Each says what a person
     or a system sees, never how it is built, and is worth a test: without it an outcome goes unproved. Keep them few;
     past 12, split the story or add a `Why this many:` line to Context. -->

**AC-1: <one observable behaviour>.**
Given <the state>, when <a person or system acts>, then <what they see>.

## Terminologies

<!-- One list item per term this story introduces or changes: the term, then the sentence its `@definition` will
     carry, copied from the epic. Only these; a term the story merely uses is not listed. -->

## Journey

<!-- The one journey this story adds to or changes, named as the epic names it, with its id as its `@user-journey`
     writes them (a new journey gets a new id: its name in lower-case words joined by hyphens), steps numbered.
     Say it twice, as a person lives it, each step on its own line naming who acts and what they see, in the product's
     words and never how it is built. Before is today's journey in full, or "New journey" when there is none. After is the
     whole journey once this story ships, not a diff: shape-and-deliver writes it as the journey's description and in its
     spec, so a requirement author can read the journey without running the product. One section per journey; delete the
     section when the story touches none. -->

**Journey:** <id> <name>

**Before:**

1. <who acts, what they see>

**After:**

1. <who acts, what they see>

## Screens

<!-- Only with `prototypes`. One list item per screen: its name, the route it sits at and the states it shows (empty,
     loading, filled, error). The screens a person sees, never how they are built. -->

## Out of scope

<!-- What this story will not do, so the plan doesn't grow. -->
