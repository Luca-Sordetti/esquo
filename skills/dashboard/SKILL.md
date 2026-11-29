---
name: dashboard
description: Analytics and monitoring dashboards (KPI rows, line/bar charts, breakdowns, data tables, filters, date ranges) and any chart drawn on the canvas. Read before designing a metrics screen or building a chart; use web-app for the surrounding shell.
---

# Dashboards

A dashboard answers "is it going well, and where should I look?" in five seconds. Hierarchy: headline KPIs, then trends, then breakdowns, then detail rows.

## Canvas setup

- One `screen` root per dashboard, 1440x900 (tall variants: increase frame height to 1400+ rather than cramming). Use the `web-app` shell (sidebar `w-60`, topbar `h-14`) as instances.
- Content area `p-6` or `p-8`, `bg-white` or `bg-neutral-50` with white panels. Grid: 12 columns, `gap-4` to `gap-6`.
- Components: KPI tile, panel (title + actions + body), legend item, table row.

## Layout

- Row 1: page title + date range picker + compare toggle + filters, `h-9` controls, right-aligned actions.
- Row 2: 4 KPI tiles (3-5 max), equal widths.
- Row 3: primary trend chart spanning 8 columns + a breakdown (top list or bar chart) in 4 columns. Chart panels 320-360px tall.
- Row 4: secondary charts in 2-3 columns or a data table full width.
- Panel: `rounded-lg border border-neutral-200 bg-white p-5`. Title `text-sm font-medium`, optional subtitle `text-xs text-neutral-500`, actions right (`size-8` ghost icon). Panels do not need shadows.
- If the background is white, separate regions by borders or spacing alone; no nested cards.

## KPI tiles

- Label `text-sm text-neutral-500`, value `text-3xl font-semibold tabular-nums tracking-tight` (28-32px), delta badge `text-xs font-medium` (`text-emerald-700 bg-emerald-50` up-good, `text-red-700 bg-red-50` down-bad) + "vs last 30 days" `text-xs text-neutral-500`.
- Optional sparkline 32-40px tall under the value, single neutral or accent stroke, no axes.
- Up is not always good (costs, churn, latency): color by meaning, not direction.

## Number formatting

- Abbreviate large numbers: 12.4K, 3.2M, $1.28M. One decimal max on abbreviated values. Full precision in tables: 12,431.
- Currency with symbol and no trailing cents above $1,000. Percentages with one decimal (4.2%); deltas with sign (+12.3%, -0.8 pts for rate changes).
- `tabular-nums` on every number; right-align numbers in tables; units in labels, not repeated in cells.
- Dates: "Mar 4" on axes, "Mar 4, 2026" in tables, ranges "Mar 1 - Mar 31".
- Data must be plausible and internally consistent: KPI totals match chart sums, deltas match the chart trend.

## Charts on the canvas

Build charts from real nodes, never a placeholder image.

- Bar charts: a flex row `flex items-end gap-2 h-48` of divs with `style: {height: "62%"}` (or `h-[62%]`) and `flex-1 rounded-t-sm bg-neutral-300`; highlight the current or key bar in accent. Labels below in a matching flex row `text-xs text-neutral-500`.
- Horizontal bars (breakdowns, top lists): rows of label + value + a track `h-2 rounded-full bg-neutral-100` with an inner fill width `%`. Best default for categorical comparisons.
- Line/area charts: an `svg` node with `class: "w-full h-60 text-<accent>"`, `attrs: {viewBox: "0 0 600 240", preserveAspectRatio: "none"}` and `path` children (`attrs: {d: "M0,180 L50,160 ...", fill: "none", stroke: "currentColor", "stroke-width": 2, "vector-effect": "non-scaling-stroke"}`). Area fill: a second path closed to the baseline with `fill-opacity` 0.08-0.12. Compute 12-30 points that follow a believable trend with noise.
- Gridlines: 3-5 horizontal lines `stroke` `#e5e5e5` 1px; y-axis labels as HTML on the left (`text-xs text-neutral-500 tabular-nums`), x-axis labels below. Put axis labels in HTML, not SVG text, so fonts match.
- Donut only for 2-4 parts of a whole: SVG circles with `stroke-dasharray`, total in the center.
- Comparison period: same hue at lower opacity or dashed (`stroke-dasharray: 4 4`), never a second bright color.
- Legends: inline above the chart, `size-2 rounded-full` swatch + label; omit when there is one series.

## Color

- Neutral base; one accent for the primary series and highlights. Secondary series in neutral grays (`#a3a3a3`, `#d4d4d4`).
- Categorical palettes only when categories must be told apart: max 5 hues, equal lightness, desaturated. Status colors reserved for good/bad.
- No gradients on bars, no colored panel backgrounds, no dark-mode neon.

## Tables

- Follow the `web-app` table rules: `h-10` rows, `tabular-nums`, right-aligned numbers, sortable header indicator on the active column, inline bars or sparklines in a column when trends matter.

## Build order

1. Shell + filter row + KPI row (first visible progress).
2. Primary chart panel, then breakdown panel.
3. Secondary row and table.
4. Pass for number consistency and alignment.

## Verification checklist

- KPI tiles equal width and height; values align on one baseline.
- Chart heights consistent within a row; axes labeled; nothing overflows its panel (check svg has width/height classes).
- Every number formatted by the rules above and tabular.
- Max one accent plus neutrals and semantic colors.
- The most important number is the largest text on the screen after the page title.

## Common failures

- 8+ KPI tiles of equal weight, nothing stands out.
- Rainbow charts, 3D, pies with many slices, dual y-axes.
- Fake charts as gray boxes or random bar heights with no trend.
- Card inside card inside card; shadows on every panel.
- Numbers that contradict each other between tiles and charts.
