# Tailwind v4 syntax: differences from v3 and utilities that break

The canvas uses @tailwindcss/browser 4.3. No config file, no `@apply` in classes, no plugins (no `@tailwindcss/typography` `prose`, no `@tailwindcss/forms`). Theme values exist as CSS variables (`--color-*`, `--spacing`, `--text-*`, `--radius-*`, `--shadow-*`, `--font-*`).

## Renamed utilities (v3 name -> v4 name)

| v3                                      | v4                                                               |
| --------------------------------------- | ---------------------------------------------------------------- |
| `bg-gradient-to-r`                      | `bg-linear-to-r` (also `bg-linear-45`, `bg-radial`, `bg-conic`)  |
| `shadow-sm`                             | `shadow-xs`                                                      |
| `shadow`                                | `shadow-sm`                                                      |
| `drop-shadow-sm` / `drop-shadow`        | `drop-shadow-xs` / `drop-shadow-sm`                              |
| `blur-sm` / `blur`                      | `blur-xs` / `blur-sm`                                            |
| `backdrop-blur-sm` / `backdrop-blur`    | `backdrop-blur-xs` / `backdrop-blur-sm`                          |
| `rounded-sm` / `rounded`                | `rounded-xs` / `rounded-sm`                                      |
| `outline-none`                          | `outline-hidden` (`outline-none` now sets `outline-style: none`) |
| `ring` (3px)                            | `ring-3` (`ring` is now 1px)                                     |
| `flex-shrink-0` / `flex-grow`           | `shrink-0` / `grow`                                              |
| `overflow-ellipsis`                     | `text-ellipsis`                                                  |
| `decoration-slice` / `decoration-clone` | `box-decoration-slice` / `box-decoration-clone`                  |

`rounded-md`, `rounded-lg`, `rounded-xl`, `shadow-md`, `shadow-lg` keep their v3 sizes.

## Removed: opacity utilities

`bg-opacity-*`, `text-opacity-*`, `border-opacity-*`, `ring-opacity-*`, `placeholder-opacity-*`, `divide-opacity-*` do not exist. Use the slash modifier: `bg-black/50`, `text-white/80`, `border-neutral-900/10`, `bg-[#0b5cff]/15`, `bg-(--my-color)/50`.

## Changed defaults

- `border` and `divide-*` default color is `currentColor`, not gray-200. Always set a color: `border border-neutral-200`.
- `ring` default width is 1px and color `currentColor`. Write `ring-2 ring-blue-500/40` explicitly. `ring-offset-*` still exists.
- Placeholder default color is the current text color at 50% opacity; set `placeholder:text-neutral-400`.
- Buttons default to `cursor: default`; add `cursor-pointer` only if it matters for a prototype.
- `space-x-*`/`space-y-*` now use a `:not(:last-child)` selector with margin on the end side; prefer `flex gap-*` / `grid gap-*`.
- The `hidden` attribute now wins over display utilities; do not combine `hidden` with `flex`.
- Variants stack left to right: `*:first:pt-0` reads like CSS. Important modifier is a suffix: `bg-red-500!` (prefix `!` still accepted but deprecated).
- `hover:` only applies on devices that support hover.

## New and useful in v4

- `size-*`: width and height together (`size-4`, `size-10`, `size-[72px]`).
- Dynamic spacing scale: any multiple of 0.25rem works without config (`w-88`, `mt-13`, `gap-4.5`, `inset-15`). Same for `grid-cols-15`, `z-60`, `opacity-15`.
- Gradients: `bg-linear-to-b from-white to-neutral-50`, angles `bg-linear-[160deg]`, interpolation `bg-linear-to-r/oklch`, `via-*`, positions `from-10% to-90%`. Radial `bg-radial-[at_25%_25%]`.
- Container queries built in: `@container` on the parent, `@sm:` `@md:` `@lg:` ... on children, `@max-md:` for max-width; named `@container/card` + `@md/card:`.
- Arbitrary CSS variable shorthand: `bg-(--brand)`, `w-(--sidebar-width)` (v3's `bg-[--brand]` is gone; use parentheses).
- `inset-shadow-*`, `inset-ring-*`, `text-shadow-*` (4.1+), `mask-*` utilities (4.1+), `field-sizing-content`, `scheme-dark`, `inert`, `not-*` variant (`not-last:border-b`), `in-*` variant, `nth-*` variants, `starting:` variant, `wrap-break-word` / `wrap-anywhere` (4.1+).
- 3D transforms: `rotate-x-*`, `perspective-*`, `transform-3d`.
- Colors use OKLCH; the default palette names are unchanged (`neutral-500` etc.).

## Arbitrary values that commonly break

- Spaces: `grid-cols-[1fr 2fr]` breaks. Use `grid-cols-[1fr_2fr]`. A literal underscore needs `\_`.
- CSS variables in brackets: `w-[--x]` no longer works. Use `w-(--x)` or `w-[var(--x)]`.
- Font families with spaces: `font-['Space_Grotesk']`; without quotes `font-[Space_Grotesk]` is read as a family too but quoting is safer. A bare `font-[600]` is ambiguous; use `font-semibold`.
- Text color vs size with arbitrary values: `text-[14px]` is a size, `text-[#333]` a color; for variables use hints `text-(length:--s)` or `text-(color:--c)`.
- `calc` needs no spaces escaping beyond `_`: `h-[calc(100%_-_56px)]`.
- Grid templates with names or repeats: `grid-cols-[repeat(auto-fill,minmax(220px,1fr))]` works (no spaces).
- `content-['']` for pseudo elements on `before:`/`after:` is required; empty pseudo elements render nothing otherwise.

## Things that do not exist here

- `container` with config options (the `container` class exists but has no padding or centering; use `mx-auto max-w-6xl px-6`).
- `prose` (typography plugin), `form-input` (forms plugin), `aspect-w-*`/`aspect-h-*` (use `aspect-video`, `aspect-[4/3]`).
- `theme()` in class names; `@apply`; `dark:` driven by a class (dark variant follows `prefers-color-scheme`; design dark screens with explicit dark colors instead).
- `transform` and `filter` toggles are unnecessary: `rotate-3`, `blur-sm` apply directly.

## Quick check before sending a batch

1. Any `bg-gradient-*`, `*-opacity-*`, `flex-shrink`, `flex-grow`, `outline-none`, `overflow-ellipsis`, bare `shadow`/`rounded`/`blur`/`ring`? Convert per the table.
2. Every `border`/`divide` has a color.
3. No spaces inside `[...]`; variables use `(--var)`.
4. Gaps instead of `space-*` on flex/grid parents.
