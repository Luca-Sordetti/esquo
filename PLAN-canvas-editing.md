# Canvas editing plan

Goal: bring direct manipulation on the canvas up to doop / Figma level (context menus, drag and drop, layer stack, components inside frames, a visual inspector) without losing what Esquo already does well (Tailwind classes as the source of truth, yrs document, large-canvas performance).

doop (`github.com/doop-design/doop`) is AGPL-3.0: we take ideas and behaviour only, never code.

## Where we stand

| Area                 | doop                                                                                                         | Esquo today                                                                                 |
| -------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Hover                | Outline + tag chip on hover, W×H badge on selection                                                          | Nothing on hover; selection ring only                                                       |
| Selection navigation | Click, ⇧/⌘-click, ↩ into child, ⇧↩ to parent, Tab siblings, ⌘A siblings                                      | Click picks the deepest element; no keyboard navigation                                     |
| Move elements        | Drag any element: reorder in flex/grid with insertion line, reparent into containers, across frames, ⌥ copy  | Only frames move (title drag); elements cannot be dragged                                   |
| Layers panel         | Every row: drag reorder/reparent, rename, hide, lock, context menu                                           | Expand/select only; context menu (Move to page, Delete) on roots only; generic `div` labels |
| Context menu         | Same menu on canvas and layers (clipboard, group, flex layout, component, stacking, flip, hide/lock, export) | Canvas menu is export/preview/transform oriented; nothing structural                        |
| Grouping / layout    | ⌘G wrap, ⇧⌘G ungroup, ⇧A add flex layout (infers direction and gap)                                          | None                                                                                        |
| Resize               | Corner/edge grips with W×H badge, ⇧ keeps ratio                                                              | None (only frame width via agent)                                                           |
| Components           | Main component stays in place inside any frame; "Create component", "Go to main component"                   | `make_component` moves the element out into its own root frame; components float as frames  |
| Inspector            | Sectioned visual panel (Position, Layout, Flex, Padding, Appearance, Fill, Stroke, Text, Component, Export)  | Component props, Name, raw Classes textarea, Text, Link; no numeric fields                  |
| Commands             | One action registry → shortcuts, menus, ⌘K, shortcut sheet                                                   | Shortcuts spread over `design.tsx`, `canvas.tsx`; menus hand-written                        |

Our advantage: frames render in Shadow DOM in the same document, so hit-testing, measuring and previews are synchronous (doop pays an iframe round-trip for each). Nodes have stable ids, so we never need doop's positional CSS paths.

## Phase 1: action registry and selection basics (done)

- `src/canvas/commands.ts`: one list of commands `{ id, label, shortcut, when(selection), run() }` used by keyboard handling, the canvas context menu, the layers context menu and ⌘K. Move existing shortcuts (delete, flip/rotate, select matching, crop, undo) into it.
- Hover outline + tag/name chip, drawn in the frame overlay (same layer as `data-selection-box`), updated at most once per animation frame from `pointermove` (`composedPath` → `[data-node]`).
- W×H badge under the selection.
- Keyboard: ↩ select first child, ⇧↩ parent, Tab / ⇧Tab siblings, Esc deselect, ⌘A siblings.
- Layer labels: name, else text excerpt, else `tag.firstClass`-style hint (doop shows `div · steps`), instead of bare `div`.

## Phase 2: context menus (canvas + layers, same commands) (done)

Order follows Figma: Copy, Cut, Paste, Paste to replace, Duplicate · Group (⌘G), Ungroup (⇧⌘G), Add flex layout (⇧A) · Create component (⌥⌘K), Go to main component, Detach instance · Bring to front / forward / backward / to back (sibling index via `move`) · Flip H/V · Hide (⇧⌘H), Lock (⇧⌘L) · Rename · Export… · Delete.

Core work:

- Element clipboard: copy/cut/paste subtrees (today only frames are copied). Reuse `duplicate` logic in the core with a new `paste_nodes` command.
- Group = `insert` a wrapper `div` + `move` the children in one batch; when the parent is flex, the wrapper copies direction and gap.
- Hide / Lock: new optional node fields `hidden` and `locked` (core validation, renderer skips hidden nodes and ignores locked ones for hit-testing, export drops hidden nodes, MCP `get_document` exposes both).

## Phase 3: drag and drop (v1 done, unverified in the app)

- Canvas: pointer down on a selected element starts a gesture after 3 px. Preview = `translate` on the dragged element inside the shadow root plus an insertion line in the overlay; commit = one `move` op (one undo step); Esc cancels.
- Drop target: nearest container under the pointer (`elementsFromPoint` on the shadow root, skipping the dragged subtree and locked nodes). Within ~12 px of a container edge the drop becomes a sibling slot. In flex/grid, score each child's before/after edge by main-axis distance + 4 × cross-axis distance and draw the line on the best slot. Absolute children move by rewriting `left-[..]/top-[..]`.
- Across frames: the same gesture, the target frame found from the hovered `[data-frame]`. Instances: dragging inside an instance is blocked (overrides cannot reorder), only the instance itself moves.
- ⌥-drag duplicates (same as frames today).
- Layers panel: pointer drag with a drop line (before / inside / after by row thirds), reparent across frames, same `move` op.
- During any gesture add an adopted sheet with `* { transition: none !important }` so the design's own transitions do not animate the preview.

## Phase 4: resize and spacing handles (done)

- Corner and edge grips on the selected element with W×H badge; ⇧ keeps ratio. Writes `w-*`/`h-*`: snaps to the Tailwind scale when within 2 px, otherwise `w-[123px]`. Drag to the parent's edge offers Fill (`w-full` / `flex-1`).
- Padding and gap handles: pills per padding side and between flex children, drag writes `p*-`/`gap-` through `padded`/`gapped` (done).

## Phase 5: inspector rework (done)

v1 shipped: Layout (display, position, W/H with Auto/Fixed/Hug/Fill, clip content), Auto layout (direction, wrap, 3×3 alignment, spacing, gap), Padding (H/V or per side), Appearance (opacity, radius, fill color, stroke, shadow), Text (font, weight, size, line height, tracking, color, align), Classes collapsed. Single selection and base classes only. Since then: variant-aware edits (`activeVariant`), margin (negative and `auto` kept), min/max, multi-select with "Mixed" values, radius per corner, grid columns and gap, Export section (scale and format). Phase 5 is complete.

Foundation: `src/canvas/classes.ts`, a Tailwind class reader/writer per property group (padding, gap, size, flex, radius, colors, typography, opacity, shadow) that respects variants. Edits go to the variant of the view being edited: base classes on the mobile view, `lg:` on the desktop view of a responsive screen when the base differs; states (`hover:`) only through an explicit state switch. Values snap to the scale and theme tokens, falling back to arbitrary values.

Sections (shown only when they apply, collapsed state remembered):

1. Header: tag + name (rename inline), breadcrumb `in parent`, component badge.
2. Component: props (existing), Go to main component, Detach; on a main component its description and instance count.
3. Alignment: align/distribute buttons (multi-select or within parent).
4. Position: X/Y (read-only for flow layout), position type (static, relative, absolute, sticky), order in parent, rotation and flip.
5. Layout: display, W/H with mode Fixed / Hug / Fill, min/max, clip content.
6. Flex / Grid: direction, wrap, 3×3 alignment matrix, gap, space between/around/evenly; grid columns.
7. Padding: linked or per side; Margin collapsed by default.
8. Appearance: opacity, radius (linked or per corner), visibility.
9. Fill (reuse `src/panels/fill.tsx`), Stroke (color, width, style, sides), Effects (shadow, inner shadow, blur).
10. Text: font (tokens first, then Google fonts via the existing `FontPicker`), size, weight, line height, letter spacing, color, alignment, decoration.
11. Link (existing), Export (scale, format, Copy as PNG).
12. Classes: the raw textarea moved to the bottom, collapsed, for power users.

Controls: a `NumberField` with scrub on its icon (⇧ ×10, ⌥ ×0.1, ↑/↓ nudge, Esc cancels, `calculate` arithmetic), token chips for colors and spacing, "Mixed" for multi-select, skeletons with the exact layout while a selection loads. A scrub previews in the shadow DOM and commits one op on release.

## Phase 6: components inside frames (option A done: `make_component` keeps the element in place; component roots still work and live in a `Components` section)

Today a component is a root frame. Two options:

- **A. In-place main components (doop/Figma model).** Any element can be a main component and stays where it is; instances point to its id. `make_component` no longer moves the element; deleting or moving a main updates its instances. Touches the core model, MCP tools, exports, the design-system skill and the agent prompt; needs a migration for existing component roots (leave them as roots, they keep working).
- **B. Component roots inside a section frame.** Keep component roots but let them be placed inside a "Components" section frame (parent section, laid out by the section). Smaller change, but components still cannot live inside a real screen.

## Performance rules for every phase

- Gestures preview locally (shadow DOM transforms, overlay elements) and commit once: one op batch, one undo step, no store update per pointer move.
- Hover and drop-target probes at most once per animation frame; overlays positioned from cached rects, refreshed by `ResizeObserver` as today.
- No React re-render of frames during gestures: overlays and previews are imperative, like `startMove` and the selection boxes.
- Layers panel stays windowed; drag-over computations work on the flattened visible rows.

## Suggested order

Phase 1 → 2 → 5 (biggest daily UX win) → 3 → 4 → 6 once the component model is decided. Each phase ships on its own and updates `docs/roadmap.md`.
