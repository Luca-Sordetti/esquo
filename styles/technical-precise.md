---
name: technical-precise
description: Dense, exact, developer-tool aesthetic with mono details, hairline borders and a single green accent on near-white or near-black. Fits devtools, APIs, infrastructure, data products, dashboards and technical documentation.
---

# Technical precise

Looks engineered: tight grid, small type, visible structure, numbers and code treated as first-class content.

## Palette

- Light: background `#ffffff`, surface `#fafafa`, border `#e5e5e5`, text `#0a0a0a`, muted `#737373`
- Dark variant: background `#0a0a0a`, surface `#141414`, border `#262626`, text `#ededed`, muted `#a1a1a1`
- Accent `#16a34a` (green) for primary actions, success, live indicators and the highlighted chart series
- Semantic red `#dc2626` and amber `#d97706` only for errors and warnings.

## Type

- UI and headings: `Geist` (or `Inter`), code and numbers: `Geist Mono` (or `JetBrains Mono`).
- Scale (desktop marketing): H1 56/1.05 600 tracking -0.03em, H2 36/1.15, H3 20/1.3, body 16/1.6, small 14, mono labels 12.
- App scale: title 20, section 15 600, body 14/1.5, table 13, meta 12 mono.
- Weights 400, 500, 600. Numbers always `tabular-nums`.

## Shape and space

- Radius: 6px controls (`rounded-md`), 8px panels (`rounded-lg`), never above 12px.
- Grid: 12 columns, 1200 max width marketing; app content full width with 24px padding.
- Spacing: dense. Section padding 80px marketing; app gaps 12-16px; table rows 36-40px.
- Visible structure: 1px borders around panels, dashed borders for empty slots, grid-line backgrounds sparingly.

## Depth

- Borders over shadows. `shadow-lg` only on menus and dialogs. No gradients except a faint top fade on hero code blocks if needed.

## Imagery

- Real product UI, terminal and code blocks (mono 13px, `#0a0a0a` background with syntax colors limited to 3-4 muted hues), architecture diagrams with thin lines. No stock photos, no 3D illustrations.

## Do

- Show actual commands, API responses and metrics in copy and visuals.
- Use mono for labels like `v2.4.1`, IDs, timestamps, keyboard shortcuts.
- Keep status dots small (`size-2`) and meaningful.

## Don't

- Neon green on black, glowing effects, glassmorphism terminals.
- Large radii, playful illustrations, emoji.
- Mixing more than one accent across charts and buttons.
