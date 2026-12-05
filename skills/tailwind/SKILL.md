---
name: tailwind
description: How to write Tailwind v4 classes for this canvas (rendered by @tailwindcss/browser 4.3, no config file), covering layout, sizing, arbitrary values, fonts, colors, SVG, and what not to do. Read when classes do not render as expected, when unsure of v4 syntax, or before your first edit in a session if you are not fluent in Tailwind v4.
---

# Tailwind on this canvas

Every node is real HTML styled by Tailwind v4 in the browser. There is no `tailwind.config.js`, no custom theme file and no plugins. What you can use: default v4 utilities, arbitrary values, arbitrary properties, and inline `style` as a last resort.

Read the sub-guide `v4-syntax` (`read_skill` with `guide: "v4-syntax"`) when you learned Tailwind on v3, when a utility seems to have no effect, or before using gradients, shadows, rings, opacity, container queries or arbitrary values.

## Ground rules

- Put all styling in `class`. Use `style` only for values Tailwind cannot express cleanly: computed percentages in charts (`{height: "62%"}`), complex `grid-template-areas`, `font-family` with fallbacks, or `background-image: url(...)`.
- Prefer scale values over arbitrary ones: `size-4.5`, `mt-7`, `w-88` work in v4 (spacing is a multiplier of 0.25rem, any integer or .5 step). Use `w-[372px]` only for a true one-off.
- Arbitrary values: no spaces, use `_` for spaces (`grid-cols-[240px_1fr]`, `font-['IBM_Plex_Sans']`). Type hints when ambiguous: `text-(length:--my-size)`, `bg-[color:#0f0f0f]` is rarely needed.
- Colors: default palette (`neutral-50` ... `neutral-950`, `red`, `emerald`, `blue`, ...) or hex arbitrary (`bg-[#0b5cff]`, `text-[#1a1a1a]`). Opacity with slash: `bg-black/40`, `text-neutral-900/70`, `bg-[#0b5cff]/10`.
- Theme variables are available as CSS vars: `var(--color-neutral-200)`, `var(--spacing)`, `var(--text-sm)`. Use them in `style` when needed.
- Classes are matched literally: never build class names dynamically, and keep one class string per node (no duplicates or conflicting utilities like `p-4 p-6`; the last one in CSS order wins, not the last in the string).

## Root and layout

- Screen roots have a fixed frame; give their node `h-dvh w-full` (or `min-h-dvh`) plus layout classes; the canvas pins `dvh`/`screen` heights to the frame height, while `h-full` collapses to the content because the frame has no sized parent. Section and component roots grow with content; do not set heights on them.
- Use flex and grid for everything; absolute positioning only for overlays, badges, whiteboards and decorative pinned elements (parent needs `relative`).
- `min-w-0` on flex children that contain truncating text; `shrink-0` on icons and avatars.
- Breakpoints (`md:`, `lg:`) follow the frame width: each root renders in its own viewport sized to its frame. Still build separate desktop and mobile roots when the user asks for both, and use container queries (`@container` on a parent, `@md:` on children) when one component must adapt inside different layouts.

## Typography

- Fonts: load a Google Fonts family for the whole project with a `set_tokens` op: `{"google:Inter": "wght@400;500;600;700", "--font-sans": "'Inter', ui-sans-serif, system-ui, sans-serif"}` (variable fonts take a range, `wght@100..900`). Every frame, preview, share and export then loads it, and `font-sans` (or `font-display` for `--font-display`) uses it; never add `link` nodes for fonts. `get_document` lists the loaded families. Without a font token, `font-sans`, `font-serif`, `font-mono` are system stacks.
- Sizes `text-xs` (12) `sm` (14) `base` (16) `lg` (18) `xl` (20) `2xl` (24) `3xl` (30) `4xl` (36) `5xl` (48) `6xl` (60) `7xl` (72) `8xl` (96) `9xl` (128). Line-height shorthand: `text-sm/6`, `text-5xl/[1.05]`.
- `tracking-tight` on headings 30px+; `tabular-nums` for numbers; `text-balance` for headings, `text-pretty` for paragraphs; `truncate` / `line-clamp-2` for overflow.

## Images and icons

- `img` needs `attrs: {src, alt}` and sizing classes: `w-full aspect-[4/3] object-cover` or explicit `size-*`. Use `generate_image` mode ai and paste the returned `assets/...` path as `src`.
- Icons: small inline `svg` nodes with `attrs: {viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round"}`, class `size-4` or `size-5`, `path` children with `attrs.d` (Lucide-style paths). Color with `text-*` on the svg. Keep icons simple and consistent (one stroke width).
- SVG attributes go in `attrs`; Tailwind fill/stroke utilities also work: `fill-current`, `stroke-neutral-300`, `stroke-2`.

## States

- The canvas is static: `hover:` and `focus:` only show on interaction. To present a state, build it explicitly (a hovered row with `bg-neutral-50`, a focused input with `ring-2`), usually as a component variant.
- `disabled:` and `aria-*:` variants work when the attribute is set in `attrs`.

## Verification

- After a batch, `get_document` with the root id and scan for: misspelled or v3-only utilities (see `v4-syntax`), missing `relative` parents for `absolute` children, flex children without `min-w-0` that overflow, images without dimensions.
- If an op fails, read its error, fix that op and resend only it.

## Common failures

- Using v3 names (`bg-gradient-to-r`, `shadow-sm` expecting the old size, `flex-shrink-0`, `bg-opacity-50`, `ring` expecting 3px blue).
- Spaces inside arbitrary values, which split into broken classes.
- Responsive prefixes expected to adapt to the frame width.
- Inline `style` for things Tailwind covers, which blocks later class edits.
- Huge arbitrary-value soup (`mt-[13px] text-[15.5px]`); stick to the scale for rhythm.
