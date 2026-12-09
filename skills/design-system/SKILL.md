---
name: design-system
description: Design tokens (set_tokens theme variables), reusable components (buttons, inputs, cards, nav, badges) as component roots, instances, variants and props, design system documentation, and generating a design system from existing frames (inventory, tokens, rewriting every frame to token classes). Read before creating any component root, before placing instances, before changing a theme, or when the user asks for a UI kit, style guide, theme or design system.
---

# Design systems on the canvas

Components are the source of truth. Build each once as a `component` root, then place it everywhere with `instance` nodes. Editing the component updates every instance.

## How components and instances work here

- Create: `{op:"add_root", kind:"component", name:"Button / Primary", node:{id:"btn-primary", tag:"button", class:"...", children:[{id:"btn-primary-label", tag:"span", text:"Get started"}]}}`. Default component frame is 480 wide; pass `frame:{width}` for another width and `below`/`beside` (a root id) to place it next to related components, on the design system page.
- Give every node that an instance may change an explicit, globally unique id (`<component>-<part>`: `card-pricing-title`, `card-pricing-price`). Ids are unique across the whole document; auto ids are random and hard to target.
- Extract: `{op:"make_component", id:"home-header", name:"Header", replace:["about-header"]}` turns an existing element into a component where it stands (it stays in its screen with its ids, like a Figma main component; `get_document` shows it with `kind="component"`) and swaps every listed copy for an instance; edit that element to change every instance; add overrides afterwards for what differed.
- Showcase: a component root alone shows one default state on a plain frame. Every turn that creates components also creates or updates the `Design system` documentation section (see below) on the same page: a 1440-wide `section` root with the page background (`bg-background`, `bg-surface` or `bg-white`, matching the tokens) and `p-16`, showing every component as labeled instances on that background. Never leave components only as bare component roots, and never add a background or padding wrapper to the component roots themselves (the canvas draws a Components board behind grouped component roots). Keep the component roots in a compact grid beside the section (move them with `update {frame}`), not spread over the page.
- Place: `{tag:"instance", component:"btn-primary", overrides:{"btn-primary-label":{text:"Book a demo"}}}`. Instances have no children; insert into an instance fails.
- Overrides per descendant id accept `text`, `class`, `attrs`. A `class` override replaces the whole class string of that node, so repeat the base classes and change only what differs. Overriding the component root id changes the outer element (e.g. width: add `w-full`).
- Change an existing instance with `{op:"update", id:<instance id>, overrides:{...}}` (replaces its overrides object, so resend all keys).
- A component cannot be deleted while instances use it. Components can contain instances of other components (a card containing a button instance).
- Only content and small visual tweaks belong in overrides. Size, tone, state and other systematic differences are props, never overrides or separate components.

## Props and variants

A component root defines typed props, like Figma variants and properties. Instances pick values; anything not set uses the default.

- Define them on the root: `{op:"update", id:"btn", props:{size:{type:"variant", options:["sm","md","lg"], default:"md"}, tone:{type:"variant", options:["primary","secondary","danger"], default:"primary"}, state:{type:"variant", options:["default","hover","disabled"], default:"default"}, label:{type:"text", node:"btn-label", default:"Button"}, icon:{type:"boolean", node:"btn-icon", default:false}}}` (or `props` on the node of `add_root` kind `component`). Each update replaces the whole definition.
- A variant sets `data-<name>="<value>"` on the component root, so one class string covers every combination: `data-[size=sm]:h-8 data-[size=sm]:px-3 data-[size=lg]:h-12` on the root, `in-data-[tone=danger]:text-red-600` on elements inside it. Write the default's look as the base classes and only the other values with `data-[...]:`. A `state` variant lets the gallery show hover, focus and disabled states statically; keep the real `hover:` classes too.
- A text prop sets the text of one element (`node`); a boolean prop hides `node` when false and sets `data-<name>="true"|"false"`.
- Place with values: `{tag:"instance", component:"btn", props:{tone:"danger", label:"Delete"}}`; change them with `{op:"update", id:<instance id>, props:{...}}` (replaces all values).
- Prop names and variant values are lowercase letters, digits and `-`. Nested components keep distinct prop names (a card's `tone` would also match a button's `in-data-[tone=…]` inside it), so prefix when they could collide (`card-tone`).
- In the showcase, show each variant prop as a row of instances, one per value, labeled with the value.

## Naming

- Root names `Category / Variant / Size`: `Button / Primary / md`, `Input / Text`, `Nav / Sidebar item / Active`. The outline sorts and groups by these names.
- Ids in kebab-case, prefixed by component: `btn-primary`, `btn-primary-label`, `btn-primary-icon`.

## Tokens (decide before components)

Tokens live in the document as Tailwind theme variables, set with `{op:"set_tokens", tokens:{...}}` (null removes one). Every frame receives them, so a class like `bg-primary` follows the theme: changing `--color-primary` restyles every screen at once. `get_document` lists the current tokens first.

- Names are semantic, never the raw value: `--color-background`, `--color-surface`, `--color-border`, `--color-foreground`, `--color-muted` (secondary text), `--color-primary`, `--color-primary-hover`, `--color-primary-subtle`, `--color-primary-foreground` (text on primary), `--color-success`, `--color-success-subtle`, `--color-warning…`, `--color-danger…`. Fonts `--font-sans`, `--font-display`, `--font-mono`. Radii `--radius-control`, `--radius-card`. Shadows `--shadow-card`, `--shadow-popover`. Add font sizes (`--text-body: 14px`) only when the product uses a custom scale.
- Classes come from the namespace: `bg-primary`, `text-muted`, `border-border`, `bg-primary/10`, `font-display`, `rounded-card`, `shadow-popover`.
- When tokens exist, style with token classes everywhere (components, screens, docs) instead of raw values (`bg-[#0B5CFF]`, `text-neutral-500`, `rounded-xl`). Raw values are only for one-off artwork.
- Palette rules: one neutral ramp, one accent with base/hover/subtle steps, semantic success/warning/danger with a subtle tint each. Type: one scale, body 14 (app) or 16 (marketing), weights 400/500/600. One control radius, one container radius, `rounded-full` for avatars and pills only. Shadows for popovers and menus only.
- Font tokens hold a full stack with a system fallback (`'Inter', ui-sans-serif, system-ui, sans-serif`).
- Themes (a second brand, a seasonal or client variant of the same system): create one with `"theme:<id>": "Name"`, override only the tokens that change as `"theme:<id>:--color-primary"` (and `"theme:<id>:dark:--color-primary"` for its dark mode), then switch frames with `update {theme:"<id>"}`. Components and classes stay the same; never duplicate tokens under new names for a variant.

## Generating a design system from existing frames

When the user asks to create or extract the design system of a project that already has screens:

1. Inventory: `get_document`, then read the HTML of every screen and component root. Count the colors (arbitrary hex and Tailwind palette classes), fonts, radii and shadows in use and note where each appears.
2. Decide the tokens: merge near-duplicates (two greys 2% apart are one token), map each value to a semantic role, and write them in one `set_tokens` op. Show them in a ```palette block.
3. Components: every repeated piece of UI (buttons, inputs, badges, nav items, cards, table rows) becomes a component root on a page named "Design system" (create it with `add_page`), using token classes; reuse existing components instead of duplicating them.
4. Rewrite every frame, root by root: replace raw values with token classes and hand-built copies with instances. The result must look identical; `view_frame` each root after rewriting it and fix any difference.
5. Document: a `Design system` section on that page with swatches (token class + name + value), the type scale, radii and the component gallery as instances.
6. Finish only when no screen still uses a raw value that has a token. Say in one sentence which tokens to change to retheme the product.

## Core components (build in this order)

1. Button: primary (filled accent), secondary (border, neutral), ghost (no border), destructive. Sizes sm `h-8 px-3 text-sm`, md `h-9 px-4 text-sm`, lg `h-11 px-5 text-base`. `inline-flex items-center justify-center gap-2 rounded-md font-medium`, optional `size-4` icon.
2. Input: `h-9 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm placeholder:text-neutral-400`, plus a field component (label + input + help text) and an error variant.
3. Select, checkbox, radio, switch (as static visuals: switch `w-9 h-5 rounded-full` track with `size-4` knob).
4. Badge: `inline-flex h-5 items-center rounded-full px-2 text-xs font-medium` in neutral, accent, success, warning, danger.
5. Card: `rounded-xl border border-neutral-200 bg-white p-6`, with title/body/footer slots as ids.
6. Navigation: topbar, sidebar item (default/active), tabs (default/active), breadcrumb.
7. Avatar, table row, list item, modal, toast as needed.

## Documentation section

- After components exist, add a `section` root named `Design system` (1440 wide, `p-16`, `flex flex-col gap-20`, the page background token and foreground token on the root so it reads like a real page) that documents them: title + one-line principles; color swatches (`size-16 rounded-lg` + name + hex in `text-xs font-mono`); type specimen (each step with size/line-height label); spacing and radius samples; then each component as instances in a grid with variant labels above (`text-xs font-medium text-neutral-500`).
- Use a 2-column layout per component: left label + usage note (one sentence, when to use / when not), right the instances in all variants and states.
- The docs section uses instances, never copies, so it stays in sync. When components are added later, add their row to it in the same turn.
- Give components that fill their parent (`w-full`) a fixed-width wrapper in the docs (`w-80`), or they collapse to nothing in a flex row.

## Build order

1. Tokens written with `set_tokens` (from the user's brand, `get_style`, or taste memories).
2. Button and input components in one batch (first visible progress).
3. Remaining core components, a few per batch.
4. Docs section with swatches, type, radius, then the component gallery; required whenever components exist.
5. Then screens that use the instances.

## Verification checklist

- Every repeated element on screens is an instance (check `get_document` outline: no duplicated hand-built buttons).
- Component ids are explicit and every overridden node has one.
- Variants share sizing: all md controls are the same height.
- Components and screens use token classes, not raw values; one neutral ramp only.
- Focus and disabled states exist for button and input (focus ring `ring-2 ring-<accent>/30`, disabled `opacity-50`).

## Common failures

- Building screens first and extracting components later; instances drift from hand-built copies.
- Huge override payloads that rebuild the component per instance.
- Relying on auto ids, then being unable to override text.
- Mixing `gray`, `zinc` and `slate` across components.
- Over-rounded, shadowed, gradient buttons; every component wrapped in a card on the docs page.
