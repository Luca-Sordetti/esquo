---
name: web-app
description: SaaS and web application screens (app shell with sidebar or topbar, lists, tables, forms, settings, detail pages, empty and loading states). Read before designing any logged-in product UI on desktop or tablet; use dashboard for analytics-heavy screens.
---

# Web app screens

App UI is a tool. Optimize for scanning, density and predictability; decoration costs attention.

## Canvas setup

- Each view is a `screen` root, 1440x900 (also 1280x800 for laptop checks). Name it by view: `Invoices / List`, `Invoices / Detail`, `Settings / Billing`.
- Build the shell (sidebar, topbar), button, input, badge, table row and nav item as `component` roots first, then place instances in every screen so all views stay identical. See the `design-system` skill.
- Screen root: `flex h-full bg-white text-neutral-900 text-sm` (app UI base size is 14px). Content scrolls inside the main area, never the shell.

## Shell

- Sidebar: `w-60` (240px; 224-256 range), full height, `border-r`, background white or `bg-neutral-50`. Top: workspace switcher 56px tall. Nav items `h-8 px-2 rounded-md text-sm gap-2` with `size-4` icons; active item `bg-neutral-100 font-medium` (or accent text), not a filled accent block. Group headings `text-xs font-medium text-neutral-500 mt-6 mb-1 px-2`. Bottom: user menu.
- Topbar (in main area): `h-14 px-6 border-b flex items-center justify-between`. Left: breadcrumb or page title. Right: search (`w-64`), primary action, avatar.
- Topbar-only apps (few sections): `h-14`, logo + 4-6 tabs + right actions; content `max-w-6xl mx-auto`.
- Page header inside main: title `text-xl font-semibold` (20-24px), one-line description `text-sm text-neutral-500`, actions right-aligned. `px-6 py-5` or `px-8 py-6`.

## Density and spacing

- Base unit 4px. Typical gaps: `gap-2` inside controls, `gap-4` between related fields, `gap-6`/`gap-8` between groups.
- Control heights: 32px compact (`h-8`), 36px default (`h-9`), 40px for primary forms (`h-10`). One height per screen.
- Type: page title 20-24, section title 16 `font-semibold`, body 14, secondary 13 (`text-[13px]` only if the style asks) or `text-xs` 12 for meta. Never body below 13px.
- Colors: neutrals carry 90% of the UI. Accent only for primary buttons, links, focus, selected state. Status colors (green/amber/red) only in badges and inline status, desaturated tints (`bg-emerald-50 text-emerald-700`).
- Borders over shadows: `border-neutral-200` for dividers and containers. Shadows only for floating layers (menus, popovers, modals: `shadow-lg`).

## Tables

- Header row `h-9 text-xs font-medium text-neutral-500 bg-neutral-50 border-b`, cells `px-4`. Body rows `h-12` (comfortable) or `h-10` (compact), `border-b border-neutral-100`, hover `bg-neutral-50`.
- Numbers right-aligned with `tabular-nums`; text left; status as badge; dates short ("Mar 4, 2026"); actions a `size-8` ghost icon button at row end.
- First column carries the identity (name + secondary line or avatar). 5-8 columns max at 1440.
- Above the table: filter bar (search `w-72`, 2-3 filter buttons, view toggle right). Below: pagination `text-sm` ("1-25 of 1,284").
- Fill with 8-12 realistic rows: varied names, amounts, statuses. Never repeat the same row.

## Forms

- Single column, `max-w-xl`. Label above input (`text-sm font-medium`, `mb-1.5`), help text below (`text-xs text-neutral-500`).
- Group related fields under section titles; in settings use two columns: left 1/3 title + description, right 2/3 fields, divided by `border-t py-8`.
- Inputs `h-9 rounded-md border border-neutral-300 px-3 text-sm`, placeholder `text-neutral-400`. Error state: `border-red-500` + red message below.
- Actions at the bottom right: primary + secondary ghost. Destructive actions isolated in a "Danger zone" block.

## States (design at least one per main list view)

- Empty: centered in content area, `max-w-sm`, small icon or simple illustration (48px), title `text-base font-semibold`, one sentence, one primary action. Explain what will appear here.
- Loading: skeleton blocks matching real row/card heights (`bg-neutral-100 rounded animate-pulse`), not spinners for full pages.
- Error: inline banner `rounded-md border border-red-200 bg-red-50 text-red-800 p-3 text-sm` with a retry action.
- Modals: `w-[480px]` (small) to `w-[640px]`, `rounded-xl p-6 shadow-xl`, title + body + right-aligned actions. Overlay `bg-black/40`. Build them as a separate screen copy with the overlay, not on top of the original.

## Navigation rules

- Max 2 levels in the sidebar. Use tabs (`border-b`, active tab with 2px accent underline) for sub-views of one object.
- Breadcrumbs only for 3+ levels deep.
- Detail pages: header with object name, status badge, key actions; body two columns (main `flex-1`, side panel `w-80` with metadata as label/value pairs).

## Build order

1. Components: nav item, button (primary/secondary/ghost), input, badge, table row.
2. Shell screen: sidebar + topbar + empty main. Show this first.
3. Page header, then filter bar, then table/content in separate batches.
4. Extra states and modals as duplicated screens.

## Verification checklist

- Sidebar and topbar identical across screens (instances, same widths).
- All controls in a row share one height and align on center.
- Numeric columns right-aligned and tabular.
- No text overflowing cells: long values use `truncate` with a fixed or `min-w-0` column.
- Contrast: secondary text at least `text-neutral-500` on white.
- Exactly one primary button visible per view region.

## Common failures

- Marketing-sized type (32px+ titles, 18px body) inside the app.
- Every block in a shadowed card on a gray background. Use one white surface with dividers.
- Rainbow status colors and colored icons in the sidebar.
- Placeholder data ("Item 1", "John Doe" in every row).
- Content stretching to 1440px with lines of 200 characters; cap readable text and forms.
