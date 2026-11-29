---
name: bold-contrast
description: High-impact black and white with huge condensed or heavy type and one saturated yellow accent. Fits launches, events, sports, music, fashion, campaigns and brands that want energy and confidence.
---

# Bold contrast

Loud through scale and contrast, not through effects. Few elements, each very large.

## Palette

- Base pair: `#0a0a0a` and `#ffffff`, used as alternating full-bleed section backgrounds
- Muted `#8a8a8a` (on black) / `#5c5c5c` (on white), rules `#2a2a2a` on black
- Accent `#ffd60a` (saturated yellow) for CTAs, highlights behind words, and one big shape per section; text on yellow is `#0a0a0a`
- No other colors in UI.

## Type

- Display: `Anton` or `Archivo Black` (or `Archivo` 800 condensed width), uppercase allowed for display only. Body: `Archivo` or `Inter` 400/500.
- Scale (desktop): display 160/0.9 tracking -0.01em, H1 96/0.95, H2 56/1.0, H3 28/1.15, body 18/1.55, small 14.
- Mobile: display 72, H1 52, H2 34, body 16.
- Headlines 2-5 words. Body kept short and set smaller for contrast with the display.

## Shape and space

- Radius: 0 everywhere; pills (`rounded-full`) allowed only for the CTA button.
- Full-bleed sections, content 1280 max width, 12 columns.
- Spacing: generous around display type (section padding 128-160px), tight inside text groups.
- Thick rules (4px) and big numerals as structural elements.

## Depth

- None. No shadows, no gradients, no blur. Overlap elements instead (image cutting into a headline, yellow block behind text).

## Imagery

- High-contrast photography, often black-and-white, cropped tight; cutouts via `remove-background` placed over solid color blocks. No illustrations or icons beyond arrows.

## Do

- Alternate black and white sections to create rhythm.
- Highlight one word per headline with a yellow background (`bg-[#ffd60a] px-2`).
- Use giant numbers for dates, prices and stats.

## Don't

- Neon colors, glow, gradients, or yellow body text on white (fails contrast).
- More than one display family or decorative fonts.
- Small timid layouts with lots of medium-sized elements.
