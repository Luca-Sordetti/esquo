---
name: slides
description: Presentation decks and single slides built as 1920x1080 slide roots (pitch decks, talks, reports, internal reviews). Read before creating or restyling any slide or deck.
---

# Slides

A slide is read in 3 seconds from the back of a room. One idea per slide, stated as a sentence, with one supporting element.

## Canvas setup

- Each slide is an `add_root` with `kind: "slide"` (frame 1920x1080, 16:9, the default). Never build slides as `screen` roots: screens get a mobile view and are not exported as a deck. Convert a deck built as screens with `update {kind: "slide"}` on each root.
- Reading order is rows top to bottom, then left to right: the PDF export and the share link's arrow-key slideshow follow it. Add each slide `beside` the previous one, and start a new row every 4 slides with `below` the first slide of the row above. Name `01 Title`, `02 Problem`, ... so order is obvious.
- Build a slide master as components: `slide-header` (section label + page number), `slide-footer` (logo, deck title, number), and shared blocks (stat, quote, bullet). Instance them on every slide so margins never drift.
- Slide root: `relative flex h-dvh flex-col overflow-hidden px-[120px] py-[96px] bg-white text-neutral-900`. Margins 96-120px on all sides, the same on every slide.

## Importing a PowerPoint deck

- An attached `.pptx` arrives as markdown, one `<!-- Slide N -->` section per slide in order (title as `#`, body lines, tables, `![alt](assets/...)` pictures, speaker notes), plus a rendered image of every slide (`slide-N.png`). The pictures are saved in the project: use their `assets/...` paths as img src.
- Rebuild it as one `slide` root per slide, in the same order and with the same wording; keep speaker notes out of the slides. Follow each slide render for layout, colors and imagery (fonts can differ slightly from the original), unless the user asks for a redesign.
- Repeated pictures (logos, backgrounds) belong in the slide master components, not on each slide.

## Type sizes (at 1920x1080)

- Title slide headline: 120-144px (`text-[128px]`), `font-semibold tracking-tight leading-[1.0]`.
- Statement / slide title: 72-96px (`text-7xl` = 72, `text-8xl` = 96), max 2 lines, max ~12 words.
- Regular slide title: 56-64px (`text-6xl` = 60).
- Body and bullets: 32-40px (`text-[36px] leading-[1.35]`). Never under 28px for content; 20-24px only for labels, sources and footers.
- Big number: 160-240px, tabular, with a 32px label below.
- Max 2 families, 2 weights. Line length max ~45 characters for body.

## Layouts (use 5-6, repeat them)

1. Title: headline + subtitle (40px muted) + presenter/date at bottom-left (24px). Optional full-bleed image right half.
2. Section divider: large number ("02") + section name, accent background or plain with accent rule.
3. Statement: one sentence at 72-96px, left-aligned, vertically centered, optional small label above. The most useful layout; use it often.
4. Two-column: title top; left text (3 bullets max), right visual; columns 50/50 or 40/60, gap 96px.
5. Chart: title states the takeaway ("Revenue doubled after the March launch"), chart fills ~70% of the area, one series highlighted in accent, others neutral, source line at the bottom 20px.
6. Big numbers: 2-4 stats in a row, each number + one-line label.
7. Quote: quote at 56-64px with hanging quote mark, attribution 28px muted with name and role, optional portrait `size-40 rounded-full`.
8. Image: full-bleed `object-cover` image with a short caption or title on a solid band; never text directly on a busy photo without a scrim (`bg-black/50`).

## Content rules

- Titles are full sentences carrying the conclusion ("Churn fell 18% after onboarding v2"), not topics ("Churn").
- Max 3 bullets, max 8 words each. If more is needed, split into slides.
- No paragraphs, no tables over 4x4, no screenshots shrunk below readability (crop and zoom instead).
- Write real content for the topic; invent consistent, plausible data if none is given and keep numbers consistent across slides.
- Charts: build as SVG or div bars (see the `dashboard` skill for chart construction), no 3D, no pie charts with more than 3 slices, direct labels instead of legends.

## Consistency across the deck

- Same margins, title position (top-left at the margin) and title size on every content slide.
- One accent color, used for the single thing to look at on each slide.
- Background: one choice for content slides (white or near-black `#0f0f0f`), optional inverted color for dividers. Do not change backgrounds per slide.
- Page number and footer in the same spot on every slide except title and dividers.

## Build order

1. Agree on the outline: list slide titles as sentences first (one batch of empty slide roots with titles only). This is the first visible progress and shows the narrative.
2. Master components (header, footer, number).
3. Fill slides in order, 2-4 slides per batch.
4. Final pass across all slides: margins, title baseline, accent usage.

## Verification checklist

- Every slide has one idea; its title alone makes sense.
- No text under 28px except labels/footers; no line over ~45 characters at body size.
- Titles start at the same x/y on every content slide.
- Nothing crosses the 96px margin except full-bleed images.
- Accent appears once or twice per slide, never as large decorative fills on content slides.

## Common failures

- Web-page density: 16-20px text, cards, many bullets.
- Different layout on every slide, so the deck has no rhythm.
- Decorative gradients, icons in circles next to every bullet, stock-photo backgrounds behind text.
- Titles that are labels ("Market") instead of claims.
