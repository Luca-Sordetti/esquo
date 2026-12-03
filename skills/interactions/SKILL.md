---
name: interactions
description: Hover, focus and press transitions, and working components in the prototype - accordions, carousels, tabs, dropdown menus, mobile navigation, modals, toggles and forms. Read before building any screen or component with buttons, links, cards, menus, sliders or collapsible content.
---

# Interactions

Designs open as a clickable prototype in the browser (Preview, share links), so interactive elements must feel finished there: every state change is animated and collapsible content really opens and closes.

## Transitions on every state

- Every element with a `hover:`, `focus-visible:`, `active:` or `group-hover:` class also gets a transition, set on the element whose style changes (a child styled with `group-hover:` gets its own transition).
- Name the properties: `transition-colors` for background, text, border and fill changes; `transition-[color,background-color,box-shadow]` when a ring or shadow changes too; `transition-transform` for movement and press scale; `transition-opacity` for fades. Never `transition-all`.
- Timing: `duration-150 ease-out` for colors, `duration-200 ease-out` for transforms and shadows. Never `ease-in`, never above 300 ms for hover.
- Buttons get press feedback: `active:scale-[0.98]` with `transition-[color,background-color,transform]`.
- Arrows and chevrons that nudge on hover move a few pixels (`group-hover:translate-x-0.5 transition-transform`), never more.
- Add `motion-reduce:transition-none` on anything that moves (transforms), not on color changes.
- Hover never changes font weight, border width or padding, so nothing shifts.

## Accordions, FAQs and disclosures

Build them with native `<details>` and `<summary>`: they open and close in the prototype with no script, and the preview animates their height.

```html
<div class="divide-y divide-border">
	<details name="faq" class="group">
		<summary
			class="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium transition-colors hover:text-primary [&::-webkit-details-marker]:hidden"
		>
			How does billing work?
			<svg class="size-4 shrink-0 transition-transform duration-200 ease-out group-open:rotate-180 motion-reduce:transition-none">…</svg>
		</summary>
		<div class="pb-4 text-muted-foreground">Answer text.</div>
	</details>
</div>
```

- The trigger is the `<summary>`, the content is one wrapper element after it. Never fake an accordion with divs, `peer` checkboxes or a hidden state that cannot open.
- Hide the native marker (`list-none [&::-webkit-details-marker]:hidden`) and draw a chevron or plus icon that turns with `group-open:rotate-180` (or `group-open:rotate-45` for a plus).
- Give items of one group the same `name` so opening one closes the others; leave `name` out when several may stay open.
- Put vertical padding on the summary and the content wrapper, not on `<details>`, so the animated height starts and ends cleanly.
- Show one item open (`open`) only when the design calls for it, such as the first FAQ; the canvas renders the state as written.
- Style the open state with `group-open:` (heading color, background of the item), with a `transition-colors`.

## Working components

Designs carry no scripts (`on*` attributes are dropped), but the preview and share pages run a small runtime driven by the `data-` attributes below. Write the default state in the HTML: the canvas shows it as written, and the runtime takes over in the browser. Never invent other `data-` hooks: only these work.

### Carousels and sliders

```html
<div data-carousel class="relative">
	<ul data-carousel-track class="flex snap-x snap-mandatory gap-4 overflow-x-auto [scrollbar-width:none]">
		<li class="w-[85%] shrink-0 snap-start md:w-[calc((100%-2rem)/3)]">…</li>
	</ul>
	<button data-carousel-prev aria-label="Previous" class="…">…</button>
	<button data-carousel-next aria-label="Next" class="…">…</button>
	<div class="flex gap-2">
		<button
			data-carousel-dot
			aria-current="true"
			aria-label="Slide 1"
			class="size-2 rounded-full bg-border transition-colors aria-[current=true]:bg-primary"
		></button>
		<button data-carousel-dot aria-label="Slide 2" class="…"></button>
	</div>
</div>
```

- The track's direct children are the slides; it scrolls natively (swipe on touch) and snaps.
- Prev and next move one slide and wrap around at the ends; dots jump to their slide. The runtime keeps `aria-current="true"` on the active dot, so style it with `aria-[current=true]:`. Write it on the first dot.
- On phones, let the next slide peek (`w-[85%]`) so the carousel reads as swipeable.

### Tabs and segmented controls

```html
<div data-tabs>
	<div role="tablist" class="flex gap-1">
		<button data-tab role="tab" aria-selected="true" class="transition-colors aria-selected:bg-background aria-selected:text-foreground …">Monthly</button>
		<button data-tab role="tab" aria-selected="false" class="…">Yearly</button>
	</div>
	<div data-tab-panel role="tabpanel">…</div>
	<div data-tab-panel role="tabpanel" hidden>…</div>
</div>
```

Tabs and panels pair by order. The runtime sets `aria-selected` on tabs and `hidden` on panels; style the active tab with `aria-selected:`.

### Dropdown menus, popovers and the mobile navigation

```html
<div data-menu class="relative">
	<button data-menu-trigger aria-expanded="false" class="…">
		Account
		<svg class="size-4 transition-transform duration-200 group-data-open:rotate-180">…</svg>
	</button>
	<div
		data-menu-content
		hidden
		class="absolute right-0 top-full mt-2 origin-top-right transition-[opacity,scale,display] transition-discrete duration-150 ease-out starting:scale-95 starting:opacity-0 …"
	>
		…
	</div>
</div>
```

- The trigger toggles `hidden` on the content, `data-open` on the wrapper and `aria-expanded` on the trigger. Clicking outside, pressing Escape or picking an item closes it; opening a menu closes the others.
- Add `group` on the wrapper to style the trigger with `group-data-open:` (turn the chevron, swap the hamburger icon for a close icon).
- The mobile navigation is the same pattern: a hamburger `data-menu-trigger` visible below `md:`, and a `data-menu-content` panel with the links.
- Animate the opening with `transition-discrete` and `starting:` as above, never with a keyframe animation.

### Modals, drawers and sheets

```html
<button data-dialog-open="signup" class="…">Sign up</button>
<dialog data-dialog="signup" class="m-auto w-full max-w-md rounded-2xl p-6 backdrop:bg-black/50 …">
	…
	<button data-dialog-close class="…">Close</button>
</dialog>
```

- Clicking the backdrop or a `data-dialog-close` element closes it; Escape closes it natively.
- A closed `<dialog>` is invisible on the canvas. To show the open state, build it as its own screen, or add `open` only on a copy meant to show the modal.

### Toggles and forms

- Switches, checkboxes and radios are real `<input>` elements (a `sr-only peer` input with a styled sibling using `peer-checked:`), so they work with no runtime.
- Forms never submit in the prototype. Use real `<label>`, input types and `required`.
