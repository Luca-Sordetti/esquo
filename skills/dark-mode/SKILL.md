---
name: dark-mode
description: Give a project a dark theme - dark values for every color token, raw colors in frames turned into tokens or dark-only classes, then every screen checked in dark mode. Read when the user asks for dark mode, a dark theme, or night mode, or to fix colors that break in dark mode.
---

# Dark mode

A dark theme only works when every color on a screen follows it. A dark value per token is the easy half; the real work is the frames: any `bg-white`, `text-black`, palette class (`bg-slate-50`) or arbitrary color (`bg-[#F5F6FB]`) stays light in dark mode and leaves white blocks with unreadable text. Do the whole project in this turn and report at the end.

## How dark mode works here

- `set_tokens` with a `dark:` key sets a token's value in dark frames: `{"dark:--color-surface": "#16181D"}`. The light value stays under the plain key.
- A frame shows dark mode with `update {mode: "dark"}` on its root (`"light"` turns it back). `view_frame` then renders it dark.
- A `dark:` class (`dark:bg-surface`, `dark:invert`) applies only in dark frames. Use it only for what tokens cannot express.

## 1. Inventory

Read the outline (`get_document` without id) for the tokens, then read every screen, slide and component root. List every color used that is not a token class: `white`, `black`, palette colors, arbitrary hex/rgb, `accent-[…]`, `fill-[…]`, `stroke-[…]`, gradients, shadows with colors, and opacity variants of them (`bg-white/10`, `border-white/20`).

## 2. Complete the tokens

Map each raw color to an existing token with the same role. Add a token only for a role that has none, named like the project's existing tokens (keep their prefix and style, e.g. `sb-card` next to `sb-surface`): typically the page background, a card or elevated surface, the text on a brand fill, and a border. Never rename or delete existing tokens.

Then set a `dark:` value for every color token in one `set_tokens` op, choosing each by its role, not by inverting it:

- Page background: a near-black tinted with the brand hue (lightness about 12 to 16%), never pure `#000`.
- Surfaces and cards: one or two steps lighter than the page background (elevation is lighter, not shadowed). Soft or tinted backgrounds (`*-soft`, `*-subtle`) become a low-chroma dark tint of their hue.
- Text: near-white for primary text (not pure white), a mid gray at 4.5:1 or more on every surface for muted text.
- Borders and dividers: a few steps above the surface, visible but quiet.
- Brand and status colors: keep the hue, lift the lightness and lower the chroma a little so they do not vibrate on dark; the text on them must still reach 4.5:1 (switch that `-foreground` token to dark text when the fill becomes light).
- Fills that already are dark in light mode (a navy hero, a dark footer) can stay close to their value; check their text still contrasts.

## 3. Rewrite the frames

Replace every raw color from the inventory with its token class in the same edit (`bg-white` → `bg-card` or `bg-background`, `text-white` on a brand fill → `text-primary-foreground`, `bg-white/10` → `bg-card/10`), inside components too (edit the component root, not each instance). Keep layout, spacing and content unchanged.

Use `dark:` classes only where a token cannot carry the change:

- A dark logo or icon image on a transparent background: `dark:invert` or `dark:brightness-0 dark:invert`, or a light version if one exists in `assets/`.
- Photos stay as they are; text over photos keeps its scrim.
- Shadows mostly disappear on dark surfaces: add `dark:shadow-none` with a `dark:border` where a card relied on its shadow.
- Native controls: add `dark:[color-scheme:dark]` on inputs and selects.

## 4. Check every screen in dark

For each screen and slide: `update {mode: "dark"}`, `view_frame`, and fix what is still light, unreadable or invisible (a border on the same color as its surface, a muted label below 4.5:1, a hover state that turns white). Then `view_frame` once in light mode to confirm nothing changed there. Leave each frame in the mode it had before you started, unless the user asked to show the dark versions, and end by telling the user they can switch any frame with the sun/moon toggle in its title.
