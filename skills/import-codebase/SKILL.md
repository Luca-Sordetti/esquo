---
name: import-codebase
description: Reproducing an existing app or site on the canvas from its source code (React, Next.js, Vue, Nuxt, Svelte, Laravel Blade/Inertia, React Native, plain HTML) - finding the routes, design tokens and shared components, then rebuilding every page faithfully as screens. Read before any codebase import, when the chat has an attached codebase.
---

# Importing a codebase

Goal: the canvas becomes a faithful, editable copy of the product as it looks today, organised like a design file. Reproduce, do not redesign: same layout, copy, colors, spacing and states. Taste memories and references do not apply to an import.

## 1. Map the project (read before building)

1. `codebase_tree` at the root (depth 2), then read the manifest: `package.json`, `composer.json`, `app.json`, `pubspec.yaml`. It tells you the framework.
2. Find the routes. Where they live:
    - Next.js: `app/**/page.tsx` (App Router) or `pages/**`. Layouts in `app/**/layout.tsx`.
    - Nuxt: `pages/**/*.vue`, layouts in `layouts/`. Vue SPA: the router file (`router/index.ts`).
    - SvelteKit: `src/routes/**/+page.svelte`. Remix / React Router: `app/routes/**` or the router config.
    - Laravel: `routes/web.php` with `resources/views/**/*.blade.php`, or Inertia pages in `resources/js/Pages/**`.
    - Expo / React Native: `app/**` (Expo Router) or the navigator files; screens are mobile (390 wide).
    - Plain sites: every `.html` file.
3. Find the design system: Tailwind config or `@theme` blocks in CSS, CSS variables, the global stylesheet, font imports, and the shared UI folder (`components/ui`, `components/`, `resources/js/Components`). Note the colors, radii, fonts and dark/light mode.
4. Write a short plan before building, as a ```plan block: the pages to create (group routes by area, for example Marketing, App, Settings, Auth) and the screens in each, with their routes.

Do not read every file. Read the layout shells, the shared components that appear on many screens, and each page file; skim long files.

Then go straight on to building in the same turn. Never end your turn after the plan or a progress message: the import is done only when every planned screen exists on the canvas.

## 2. Build

- One canvas page per area (`add_page`), named after the area. Put the screens of that area on it, left to right in route order, 160 px apart.
- Shared UI first: the app shell (navigation, sidebar, header, footer) and the repeated components (buttons, cards, list rows, form fields) as component roots on a "Components" page, then place instances in screens. Keep their real names.
- One screen root per route, named after the route (`/settings/billing` → "Settings / Billing"). Desktop screens are 1440 wide; mobile apps 390 wide. Use the app's real breakpoint behaviour only if the user asks for mobile too.
- Translate the code into semantic HTML with Tailwind classes: keep the real Tailwind classes when the code uses Tailwind; convert CSS modules, styled-components or Vue/Blade styles into equivalent classes or arbitrary values. Reproduce theme tokens with arbitrary values (`bg-[#0B5CFF]`) when they are not default Tailwind colors.
- Use the real copy from the code and the locale files. Where data comes from an API, fill realistic sample data that matches the types and the product (names, amounts, dates), never lorem ipsum.
- Icons: insert them with search_icons and get_icon from the icon set the code imports (lucide, heroicons, tabler…); images: reuse files from `public/` or `assets/` only if you can reference them, otherwise generate or leave a neutral placeholder block of the right size.
- Important states as extra screens next to the page: empty state, error, open modal or drawer, logged-out, when the code clearly has them. Name them "<Screen> · <state>".

## 3. Divide the work (parallel agents)

When you are one of several agents, split by canvas page (area), not by individual screens, so each agent owns its shell and components. The first agent builds the Components page first; the others read it with `get_document` before using instances.

## 4. One turn

The whole import happens in this one turn, however many screens it has. Work through the plan screen by screen with tool calls only: do not write progress notes between screens, because any message without a tool call ends your turn and leaves the import half done. Before your final reply, compare the plan with `get_document` and build anything still missing.

## 5. Check

After each screen, `view_frame` it and compare with what the code renders: layout, spacing, colors, copy. Fix differences before moving on. Then call `link_screen` with the screen id and the source files it comes from (the route page, its layout and the components it renders), so Esquo can show when the design and the code drift apart. Your only text reply comes at the very end: a short list of the pages and screens imported and anything skipped (and why).
