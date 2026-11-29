---
name: swiss-minimal
description: Strict grid, black-on-white typography, one red accent, almost no decoration. Fits portfolios, agencies, architecture, design tools, and any brand that wants to look confident and rational.
---

# Swiss minimal

Typography and the grid do all the work. Asymmetric layouts, big type, generous white space, flat surfaces.

## Palette

- Background `#ffffff`, alternate surface `#f4f4f4`
- Text `#111111`, muted `#6b6b6b`, hairline `#e2e2e2`
- Accent `#e63312` (signal red), used for one element per view: a CTA, an active state, a number
- No other hues. Images in full color are fine; UI stays monochrome.

## Type

- Family: `Inter Tight` for headings, `Inter` for body (or `Inter` alone). Mono labels: `JetBrains Mono` at 12px, optional.
- Scale (desktop): display 96/1.0 600 tracking -0.03em, H1 64/1.05, H2 40/1.1, H3 24/1.25, body 17/1.55 400, small 13/1.4, labels 12 uppercase tracking 0.06em.
- Mobile: display 48, H1 40, H2 28, body 16.
- Weights 400 and 600 only. Left-aligned always; no centered paragraphs.

## Shape and space

- Radius: 0 on containers and images, 2px (`rounded-xs`) on buttons and inputs.
- 12-column grid, 24px gutters, 1280 max width, 48px side margins. Place text in columns 1-7 and let images break to the edge.
- Spacing: generous. Section padding 128px desktop, 72px mobile. Large jumps between sizes (16, 32, 64, 128).
- Dividers: 1px `#111111` rules at full column width for section headers, `#e2e2e2` for lists.

## Depth

- No shadows. No gradients. Separation by rules, white space and the alternate surface.

## Imagery

- Large, unframed photography or product shots, sharp corners, aligned to grid columns. Black-and-white or natural color. No illustrations, no icons beyond simple 1.5px outline arrows.

## Do

- Use numbered sections (01, 02) and big index numbers in the accent or text color.
- Let one oversized headline dominate each section.
- Align everything to column edges; leave columns empty on purpose.

## Don't

- Rounded cards, pill buttons, soft shadows, colored backgrounds.
- More than one red element per view.
- Center-aligned hero layouts with symmetric decoration.
