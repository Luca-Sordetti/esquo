---
name: polish
description: Final polish pass on existing screens or components, in five steps - worst-case data, layout shift, mobile feel, motion review and interaction details. Read when the user asks to polish, refine, stress-test, finish or "make it feel native" on a design, or to try the worst case.
---

# Polishing a design

A polish pass makes a design that already looks right hold up with real data, real devices and real interaction. It keeps the design's look, layout and content: change only what a step below finds, never restyle or rebuild.

The method and the sub-guides come from Emil Kowalski's design engineering skills (github.com/emilkowalski/skills, MIT, see `LICENSE.txt`, pinned to commit `f2a50de`): `worst-case` (break-ui catalog), `layout-shift` (fix-layout-shift catalog), `mobile-native`, `motion` (review-animations standards) and `design-engineering` (emil-design-eng). They were written for coding agents working in an app repository: ignore their parts about dev servers, browsers, scripts, videos, React and JavaScript, and mentions of other skills that are not installed here. On the canvas, apply what changes the HTML and Tailwind classes.

## Scope

Polish the selected roots, or every screen on the page the user is viewing when nothing is selected. Run every step that applies to each root; skip a step only when it has nothing to check (no motion, not a mobile frame). Do the whole pass in this turn and report at the end.

## 1. Worst case (`worst-case` guide)

1. List every value the root renders from data: names, emails, titles, counts, prices, dates, badges, statuses, avatars, list lengths.
2. `duplicate` the root `below` itself, named `<name> / Worst case`, and replace its demo values with realistic worst cases from the guide, spread across rows (row 1 the long hyphenated name, row 2 the unbreakable email, row 3 the one-letter name, a count of exactly 1, a missing optional field, a missing avatar, a large number). Values must be plausible, never `aaaa…`.
3. When the root shows a list or table, also cover the empty state and the single-item state, in the same copy or one more duplicate.
4. `view_frame` the copy and look for the failure signatures: squished avatars or icons (`shrink-0`), text overflowing a flex or grid child (`min-w-0`, `minmax(0,1fr)`), emails and URLs running past the edge (`[overflow-wrap:anywhere]`), trailing actions pushed out, wrapping badges (`whitespace-nowrap shrink-0`), avatars adrift next to wrapped text (`items-start`), "1 members", untruncated or unreadable text (`truncate` / `line-clamp-2` plus a `title`), proportional digits in columns (`tabular-nums`).
5. Decide per field: wrap names and titles, end-truncate secondary metadata, middle-truncate file names and paths, clamp card previews, never truncate numbers, amounts or dates.
6. Fix the original root, then apply the same fixes to the worst-case copy and keep it as the regression frame. Components get the fix once, on the component root.

## 2. Layout shift (`layout-shift` guide)

A static frame cannot shift, so check the markup for what would move once it is built:

- Images and media have `width`/`height` or an aspect ratio.
- Numbers that update (prices, counters, timers) use `tabular-nums`.
- Buttons whose label changes (Save / Saving…, Copy / Copied) keep their width (`min-w-*` or a fixed grid cell).
- Hover, active and selected states never change font weight, border width or padding: keep a transparent border, use `ring`/`outline`, or a color change.
- Form fields reserve room for their error text, so the submit button does not move.
- Skeletons and loading states drawn on the canvas have exactly the size and structure of the content they replace.

## 3. Mobile (`mobile-native` guide)

For frames 430 px wide or less, and the mobile breakpoints of responsive designs:

- Inputs, selects and textareas use at least 16 px text (`text-base`), or iOS zooms the page.
- Tap targets are at least 44 px high, with the space between them.
- Content clears the notch and the home indicator: `pt-[env(safe-area-inset-top)]`, `pb-[env(safe-area-inset-bottom)]` on fixed bars and bottom sheets.
- Full-height layouts use `h-dvh` / `min-h-dvh`, never `h-screen`.
- Buttons and controls get `touch-manipulation`, `select-none` and `[-webkit-tap-highlight-color:transparent]`, with their own `active:` state instead of the gray flash.
- Tailwind v4 `hover:` already applies only on devices that hover; do not add hover-only affordances that touch users need (actions revealed on hover must also be visible or reachable on mobile).
- Horizontal carousels use `snap-x snap-mandatory` with `snap-start` items.

## 4. Motion (`motion` guide)

Designs are captured as still frames, so motion is limited to interaction:

- No entrance, scroll or looping animations: they play on every render and captures catch them halfway.
- Transitions name their properties (`transition-colors`, `transition-[transform,opacity]`), never `transition-all`; 150-200 ms with `ease-out` or a custom curve from the guide, never `ease-in`.
- Press feedback on buttons: `active:scale-[0.97]` with a short transform transition. Nothing scales from 0.
- Popovers and menus drawn open set their `origin-*` to the trigger side; modals stay centered.
- Frequent or keyboard-driven actions get no animation; anything with motion has a `motion-reduce:` fallback.

## 5. Interaction details (`design-engineering` guide)

Every interactive element has hover, active, `focus-visible` and disabled states that set background and foreground together with readable contrast. Check the details the guide's review checklist covers: consistent radii and spacing, press states, popover origins, icon alignment, optical balance of icon buttons, consistent transition timing across the screen.

## Finish

`view_frame` every root you touched (the originals and the worst-case copies) and fix what still breaks. The final reply is a short Before / After / Why table, one row per change, grouped by step, then one line per decision that had more than one right answer (truncate or wrap, what a missing field shows) with your choice, and what already held up.
