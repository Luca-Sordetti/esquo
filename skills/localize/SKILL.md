---
name: localize
description: Translate screens into other languages as copies of the original, with right-to-left layouts for Arabic, Hebrew, Persian and Urdu, a pseudo-locale for testing text expansion, and fixes for text that no longer fits. Read when the user asks to translate, localize, internationalize, test text expansion or support RTL.
---

# Localizing screens

Each language is an exact copy of the original screen with only its text and direction changed, so the team can compare them side by side and spot what breaks.

## Scope

Translate the roots the user names (or selects) into every language asked, in this turn. Never edit the original roots except to make them direction-safe (step 4). Report at the end with the list of frames you added.

## 1. Copy

For each root and language, in this order: `{op:"duplicate", id:<root>, name:"<Root name> · <code>", below:<previous copy or the root>}` so the copies form a column under the original (`· FR`, `· DE`, `· AR`, `· PSEUDO`). Then read the copy with `get_document`.

## 2. Mark the language

`update` the copy's root node: `attrs: {lang:"fr"}` (BCP 47: `pt-BR`, `zh-Hans`), plus `dir:"rtl"` for Arabic, Hebrew, Persian and Urdu. Everything inside inherits it.

## 3. Translate

- Every visible text node, and the `alt`, `aria-label`, `placeholder`, `title` and `value` attributes.
- Inside instances, never edit the component: set the instance's text props (`update {id:<instance>, props}`) or `overrides` (`{nodeId: {text}}`, attrs for labels). Read the component with `get_document` to find its text nodes.
- Keep brand and product names, people's names, code, URLs and emails as they are. Localize formats: dates, times, numbers, decimal separators and currencies (`1 234,50 €` in French, `$1,234.50` in US English), units, address and phone patterns, and quotation marks.
- Write natural, idiomatic copy for that market, not word-for-word translation, at the same tone and register. Keep button labels short and imperative.
- Fix wrong-looking glyphs: Japanese, Chinese, Korean, Arabic and Hebrew text needs a font that covers it. When the design's font lacks the script, add a fallback Google Font token (`Noto Sans JP`, `Noto Sans Arabic`, `Noto Sans Hebrew`…) with `set_tokens` and put it on the copy's root (`font-[...]` or a `--font-*` token class).

## 4. Right-to-left

The copy must mirror like a native RTL product, not just right-align text:

- Replace physical classes with logical ones, in the original root too, so both directions share one design: `ml-`/`mr-` → `ms-`/`me-`, `pl-`/`pr-` → `ps-`/`pe-`, `left-`/`right-` → `start-`/`end-`, `text-left`/`text-right` → `text-start`/`text-end`, `rounded-l-`/`rounded-r-` → `rounded-s-`/`rounded-e-`, `border-l`/`border-r` → `border-s`/`border-e`. Flex and grid already follow `dir`.
- Icons that point in a direction (arrows, chevrons, back, send, progress) flip with `rtl:-scale-x-100`. Never flip logos, media controls (play), checkmarks, clocks or numbers.
- Translate-based animations and absolute offsets need `rtl:` counterparts (`translate-x-4 rtl:-translate-x-4`).
- Numbers and Latin product names stay left-to-right inside RTL text; that is automatic.

## 5. Pseudo-locale

`Pseudo-locale` is a layout test, not a language: replace every string with an accented, about 40% longer version wrapped in brackets, so untranslated text and clipping stand out: `Settings` → `[Šéţţîñĝš ·······]`, `Save changes` → `[Šåvé çĥåñĝéš ········]`. Keep `lang="en-XA"`, numbers and names unchanged.

## 6. Make it fit

German, French and Finnish run 30 to 40% longer than English; CJK is shorter but taller. After translating, `view_frame` each copy (desktop and mobile) and fix every text overflow it lists, and anything clipped, wrapped badly or pushed out of line in the screenshots:

- Prefer layout fixes that also make the original robust: let widths grow (`min-w-0`, `flex-wrap`, `w-auto` instead of fixed widths, `max-w-*` instead of `w-*`), allow labels to wrap to two lines, stack button groups on mobile.
- Apply the same fix to the original root (and to the component when the problem is inside one), so every language benefits.
- Shorten a translation only when no layout fix works, and keep its meaning.
