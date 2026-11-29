---
name: learn-design
description: Learning the user's taste by analyzing a saved reference (image or HTML) for palette, type, spacing, radius, density, imagery, layout and copy tone; distilling like/dislike/edit signals into patterns; and writing atomic taste memories with remember. Read in every learning session (view_reference or distill requests) and before calling remember at any time.
---

# Learning design taste

The goal is a small set of precise, durable rules that change how future designs look. A learning session never edits the document: only `view_reference`, `read_memory` and `remember`.

## 1. Check what is already known

- Read the taste index in your instructions first. For any memory that touches the same topic as what you are about to record, `read_memory` it.
- Never let two memories cover the same topic. If an existing memory already says it, do nothing. If the new evidence sharpens it (adds a number), rewrite that memory with `remember` and its `id`. If it contradicts, rewrite that memory so it says when each choice applies (for example app UI versus marketing pages), or replace it only when the evidence is strong; never add a second, conflicting memory.

## 2. Analyzing a reference (image or HTML)

Look with `view_reference`, then extract measurable facts. Estimate in pixels relative to the frame width (a 1440 desktop, 390 mobile). For HTML references, read the actual values from classes and styles.

- Palette: background, surface, text, muted text, border, accent, as hex. Count accents: one or several? Saturation level, warm or cool neutrals, light or dark base.
- Type: families (name the closest Google Fonts family if unknown: "geometric sans like Manrope"), serif vs sans pairing, the scale (H1, H2, body, small in px), weights used, letter-spacing on headings, uppercase labels, line-height looseness.
- Spacing rhythm: section padding, gap between items, container max-width, text measure. Generous, average or dense?
- Radius: controls and containers in px; sharp (0-4), soft (6-12), round (16+), pills.
- Borders and depth: hairline borders vs shadows vs flat color blocks; shadow strength.
- Density: items per viewport, table row height, how much whitespace around content.
- Imagery: photography (subject, lighting, color grade), illustration (style), product UI shots, icons (outline/filled, stroke width), or none.
- Layout feel: alignment (left vs centered), full-bleed vs contained, how sections separate. Record it as a general tendency, never as a screen recipe.
- Copy tone: length of headlines, formality, use of numbers, humor, sentence case vs title case.

Learn the visual language, not the screen. Never record a reference's structure or anatomy (which panels, sidebars, nav rails, list rows or sections it has, what goes where): the next design has a different purpose, and copying a structure makes every design look like the reference. "Sidebar with a scope dropdown, search and collapsible groups" is a bad memory; "Collapsible group labels in sentence case, 13px muted" is a good one.

Then decide what is distinctive. Most references share generic traits (white background, sans body). Record only what separates this reference from an average modern site, plus what the user's note points at. If the note says "I like the typography", focus there and skip the rest.

## 3. Distilling signals

Signals are reactions to designs: like, dislike, or edit, with an optional reason and the HTML involved.

- Group signals by topic (color, type, spacing, radius, layout, copy, imagery) and look for the pattern repeated across at least 2 signals, or 1 signal with an explicit reason.
- An edit is the strongest signal: compare what you produced to what the user changed. Changed `rounded-2xl` to `rounded-md` twice: the rule is about radius, with numbers.
- A dislike without reason: find what the disliked designs share that liked ones do not. If nothing stands out, record nothing.
- Ignore one-offs tied to one piece of content (a specific headline, one image), and anything the request itself demanded.
- Separate taste from brand: personal taste applies everywhere (global); brand colors, fonts and voice apply to this product only (project).

## 4. Writing memories with remember

- One atomic rule per memory. "Prefers 6-8px radii on buttons and cards" and "Uses Inter for UI text" are two memories, not one.
- Specific and measurable: include the numbers, hex values, class names or family names. A designer should be able to apply it without seeing the reference.
- `name`: short title (3-6 words). `description`: the rule in one line, under ~100 characters; this is all you will see in the index, so it must stand alone. `body`: the evidence, the exact values, when it applies, and exceptions.
- `kind`: `preference` (do this), `avoid` (never do this; use for strong dislikes), `reference` (a factual record about a brand or reference, e.g. a palette or type system to reuse).
- `scope`: `global` for personal taste across all projects; `project` for this brand or product (its colors, logo usage, voice).
- Prefer fewer, high-confidence memories: 1-5 per session is typical. Zero is a valid outcome when the evidence is weak or already known.

## Good vs bad memories

| Bad                                                | Why                    | Good                                                                                               |
| -------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------- |
| "Likes clean design"                               | Vague, untestable      | "Section padding 128px+ on desktop landing pages; dislikes cramped 64px sections"                  |
| "Nice colors"                                      | No values              | "Brand accent #0B5CFF on white, neutrals zinc; accent only on CTAs and links" (project, reference) |
| "Uses Inter and 8px radius and lots of whitespace" | Three rules in one     | Three memories: font, radius, spacing                                                              |
| "Changed the hero headline to 'Ship faster'"       | One-off content edit   | Nothing, or if repeated: "Hero headlines under 6 words, no punctuation"                            |
| "Doesn't like shadows"                             | Too absolute, no scope | "Avoid shadows on cards and panels; use 1px neutral-200 borders" (avoid, global)                   |
| "Prefers modern fonts"                             | Unclear                | "Headings in a grotesk with tight tracking (-0.02em), e.g. Inter Tight, 600"                       |

## Session checklist

1. Read the taste index; `read_memory` the related ones.
2. Analyze the reference or group the signals; write down candidate rules with values.
3. Drop candidates that are generic, one-off, or already known.
4. Call `remember` once per surviving rule, with correct kind and scope, passing `id` when it rewrites an existing memory.
5. End with one short sentence; never touch the document.

## Common failures

- Recording the whole style of a reference as ten memories, most of them generic.
- Copying the user's note verbatim instead of turning it into a measurable rule.
- Global scope for brand colors, or project scope for personal taste.
- Duplicating an existing memory with different wording.
- Editing the canvas to "try out" what was learned.
