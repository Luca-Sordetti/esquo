---
name: sync-codebase
description: Syncing screens with their linked codebase after one side changed - updating the design from changed source files, or writing design changes back into the code with write_code. Read before any sync the user started from the Sync review.
---

# Syncing design and code

The project is linked to a codebase. Each linked screen remembers its source files. The user reviewed what drifted and chose a direction per screen. Apply exactly those directions, nothing else.

## Code to design

1. `read_code` every changed file listed for the screen (and the files it imports when the change touches them).
2. `get_document` the screen and compare: find what the code now renders differently (copy, layout, classes, new or removed sections, components, tokens).
3. Edit the screen with `edit_document`. Keep the screen's ids, name, page and position; change only what the code changed. Shared UI changed in a component file goes into the component root, so every screen using it follows.
4. `view_frame` the screen and fix differences.

## Design to code

1. `get_document` the screen and `read_code` its source files.
2. Work out what the design changed (the user's edits since the last sync). Ask with a `choices` block only if a change is truly ambiguous.
3. Write the change in the code with `write_code`, in the project's own style: its components, props, Tailwind classes or CSS approach, its copy and locale files. Prefer small `edits` over rewriting whole files. Never touch unrelated code, config, dependencies or tests.
4. Never write code for screens set to Code to design.

## Screens not linked yet

The user linked a code folder to a design that already exists. For each such screen:

- Design to code: look for the route or component that renders it (`codebase_tree`, then `read_code`). If it exists, make it match the screen. If not, create it where the project's routing expects it, reusing its layout and components.
- Code to design: find its source files and update the screen from them, as above.

## Empty folder

When the codebase folder is empty, the design is the start of a new project. Ask once with a `choices` block which stack to use (suggest React + Vite + Tailwind CSS first, then Next.js, Nuxt, Astro), unless the user already said. Then write a minimal project with `write_code`: the manifest (`package.json` with scripts and dependencies), config files, the design tokens as the Tailwind theme, one component file per canvas component and one route per screen. You cannot run commands, so end by telling the user how to install and start it (for example `yarn install` then `yarn dev`).

## Conflicts

A conflict is a screen where both sides changed. The user already picked which side wins; apply that direction. The losing side's changes are replaced.

## Finish

After each screen, call `link_screen` with its source files (add new files you created, drop deleted ones), so both sides are saved as in sync. Do every screen in this one turn, with tool calls only between screens. Your only text reply comes at the end: one line per screen with what changed and on which side.
