---
name: whiteboard
description: Diagrams, flowcharts, user flows, architecture sketches, mind maps, low-fidelity wireframes and sticky-note boards built from absolutely positioned nodes and inline SVG arrows in a large section. Read before drawing anything that is boxes-and-arrows or a rough wireframe rather than a finished UI.
---

# Whiteboards and diagrams

A diagram explains structure: what the parts are and how they connect. Clarity of the connections matters more than decoration.

## Canvas setup

- One `section` root per board, named by subject (`Checkout flow`, `System architecture`). Give the root node an explicit height since its children are absolute: `relative w-full h-[1600px] bg-white` (size to content: 1440x900 for a small flow, 2400x1600 for a large map; set the frame width to match).
- Optional dot grid background: `style: {backgroundImage: "radial-gradient(#d4d4d4 1px, transparent 1px)", backgroundSize: "24px 24px"}` on the root. Keep it subtle or omit.
- Children are positioned with `absolute` plus `left-[x] top-[y]` (or `style: {left: "320px", top: "200px"}`). Snap every coordinate and size to a 24px (or 8px) grid so things align.
- One full-size SVG layer for all connectors as the first child: `absolute inset-0 pointer-events-none` with `attrs: {width: W, height: H, viewBox: "0 0 W H"}` matching the root. Boxes come after it so they sit on top of line ends.

## Shapes (build as components when repeated)

- Process box: `absolute w-[192px] min-h-[72px] rounded-lg border border-neutral-300 bg-white px-4 py-3 text-sm`, title `font-medium`, optional one-line detail `text-xs text-neutral-500`.
- Decision: a box with `border-dashed` or a rotated square (`rotate-45` wrapper with counter-rotated text); prefer the labeled box with a "?" title for legibility.
- Start/end: pill `rounded-full px-4 h-10 bg-neutral-900 text-white text-sm`.
- Data store / external system: box with `bg-neutral-50` and a small type label (`text-[11px] uppercase tracking-wide text-neutral-500`).
- Group / boundary: `absolute rounded-xl border border-dashed border-neutral-300` behind its members, label at top-left `text-xs font-medium text-neutral-500`.
- Sticky note: `absolute w-[200px] min-h-[160px] p-4 text-sm leading-snug shadow-xs` on a flat color (`bg-[#fde68a]` yellow, `bg-[#bbf7d0]` green, `bg-[#bfdbfe]` blue, `bg-[#fecaca]` red). Max 4 colors, each with a meaning stated in a legend. Optional `rotate-1` / `-rotate-1` on a few, never all.
- Text label: plain absolute text, `text-sm text-neutral-600`; headings `text-2xl font-semibold` at top-left of the board.

## Arrows (inline SVG)

- In the connector SVG, define one marker once: `defs > marker` with `attrs: {id: "arrow", viewBox: "0 0 10 10", refX: "9", refY: "5", markerWidth: "8", markerHeight: "8", orient: "auto-start-reverse"}` containing `path` `d: "M0,0 L10,5 L0,10 z"` `fill: "#525252"`. Marker ids are DOM ids, so use a board-unique id (`arrow-checkout`).
- Connector: `path` with `attrs: {d: "M 216 236 L 312 236", fill: "none", stroke: "#525252", "stroke-width": "1.5", "marker-end": "url(#arrow-checkout)"}`.
- Route orthogonally (horizontal and vertical segments: `M x1 y1 H xm V y2 H x2`) for flows and architecture; use gentle curves (`C`) only for mind maps.
- Attach to box edge midpoints. Compute from positions: right edge midpoint = (left + width, top + height / 2). End the line 2-4px before the target edge so the arrowhead is visible.
- Labels on connectors: small HTML text (`absolute text-xs bg-white px-1 text-neutral-500`) at the segment midpoint, not SVG text.
- Dashed for async/optional (`stroke-dasharray: "4 4"`), solid for main flow. One stroke color; accent only for the highlighted path.

## Layout rules

- Flows read left-to-right or top-to-bottom; pick one and keep it. Main path on a straight line; branches step off at 90 degrees.
- Even spacing: 96px between boxes along the flow, 48-72px between parallel lanes. Swimlanes: horizontal bands `h-[240px]` with a left label column `w-40`.
- Max ~15 nodes per board; split larger systems into several boards or groups.
- Crossing lines are a failure; reorder nodes to remove them.

## Wireframes

- Low fidelity on purpose: grayscale only (`neutral-100` to `neutral-400` fills, `neutral-900` text), boxes with an `X` (two SVG diagonals) or `bg-neutral-200` for images, real labels and headings, short real copy rather than squiggles.
- Use screen-sized frames (390 or 1440 wide) drawn as bordered boxes on the board, each with a label above, connected by arrows for the flow.
- No colors, shadows or icons beyond simple outlines; annotate with numbered callouts (`size-6 rounded-full bg-neutral-900 text-white text-xs`) and a notes column.

## Build order

1. Root section with size and connector SVG (empty) + board title.
2. All boxes in one batch with explicit ids and grid-snapped positions (first visible progress).
3. Connectors in one batch, computed from the box positions you set.
4. Labels, groups, legend.

## Verification checklist

- Every arrow starts and ends on a box edge; arrowheads visible, none hidden under boxes.
- No overlapping boxes or crossing connectors; consistent gaps.
- Box text fits (no clipping); same width for peer boxes.
- The root height covers all children; nothing positioned outside the frame.
- Legend explains every color or line style used.

## Common failures

- Boxes placed in flex layout and arrows placed by guess, so they miss after reflow. Use absolute coordinates for both.
- Many colors and shadows that make a diagram look like a UI.
- Arrowheads pointing the wrong way because `d` runs backwards.
- Section root without height, collapsing to 0 because all children are absolute.
