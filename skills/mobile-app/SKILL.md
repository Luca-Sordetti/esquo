---
name: mobile-app
description: Native-feeling iOS and Android app screens at 390x844 (safe areas, status bar, tab bars, navigation bars, lists, sheets, forms, onboarding). Read before designing any phone app screen; use landing-page for mobile versions of websites.
---

# Mobile app screens

Design for a thumb on a 390pt-wide phone. Fewer elements, bigger targets, one primary task per screen.

## Canvas setup

- Each screen is a `screen` root with frame width 390, height 844 (iPhone 15/16). The canvas places each new screen to the right of the previous one; use `beside` to keep a flow in order and `below` to start a new flow row. Name by flow: `Onboarding / 1 Welcome`, `Home`, `Workout / Detail`.
- Screen root classes: `relative flex h-dvh flex-col overflow-hidden bg-white text-neutral-900` (the canvas pins `h-dvh` to the frame height). Never `h-full` or `min-h-full`: the frame has no sized parent, so the screen collapses to its content and leaves an empty band under the tab bar or bottom button.
- Every screen is a fixed shell of direct children, top to bottom:
    1. Status bar instance, `shrink-0`, on every screen (also full-bleed, map and sheet screens).
    2. Navigation bar or large title, `shrink-0`.
    3. `<main class="flex-1 min-h-0 overflow-y-auto">` with the content. It takes all remaining height, so short content leaves background, never a gap below the chrome.
    4. Bottom chrome, `shrink-0`, last child: the tab bar or the pinned action bar, both built from the same bottom bar shell (see Bottom bars). Screens without bottom chrome end with a `h-[34px] shrink-0` home indicator area.
- The tab bar and bottom action bar are always the last child of the root, never inside `main` or after a content block that does not fill the height; their bottom edge is the screen's bottom edge.
- Full-bleed screens (map, camera, photo, video): the media is `absolute inset-0` behind everything; status bar, controls and sheets sit on top (`absolute inset-x-0 bottom-0` for a sheet, above the tab bar when there is one). Never stack a map as a flex child after the content.
- Build status bar, tab bar, nav bar, list row, primary button and sheet handle as `component` roots first and instance them on every screen.

## Safe areas and fixed chrome

- Status bar: 47px tall (`h-[47px]` or `pt-[47px]` on the root). Render time "9:41" `text-[15px] font-semibold` left at `px-8`, signal/wifi/battery glyphs right. Keep it simple; use small inline SVG or `size-4` shapes, not images.
- Home indicator: 34px bottom inset. Draw it as a `w-[134px] h-[5px] rounded-full bg-black` centered 8px from the bottom.
- Navigation bar: 44px (`h-11`) below the status bar, centered title `text-[17px] font-semibold`, back chevron left. Large-title screens: `text-[34px] font-bold tracking-tight` title at `px-4 pt-2 pb-2` below a 44px bar.
- Side padding: `px-4` (16px) for iOS, `px-4` to `px-5` for Android. Never under 16px.

## Bottom bars

Every bottom bar in the app (tab bar, action bar, checkout or composer bar) uses one shell, so the bar zone has the same height and the home indicator sits at the same place on every screen.

- Shell: `relative shrink-0 border-t border-neutral-200 bg-white pb-[34px]` holding one content row `flex h-16 items-center gap-3 px-4` (64px) = 98px in total. Never vary the row height, padding or inset per screen or per bar type.
- Home indicator: inside the 34px inset, `absolute bottom-2 left-1/2 -translate-x-1/2`, identical on every screen.
- Everything in the row is vertically centered with equal space above and below; nothing touches or crosses the top border. Size items to leave at least 8px: buttons and icon buttons `h-12`/`size-12`, tab items `size-6` icon over `text-[10px] font-medium` label with `gap-1`.
- Tab bar: 3-5 items, each `flex-1 flex-col items-center justify-center`. Active item in accent, others `text-neutral-500`. A central create button is `size-12 rounded-full` inside the row, centered like the other items, not raised over the border and not larger than the row allows.
- Action bar: primary button `h-12 flex-1 rounded-xl`, optional secondary icon button `size-12 rounded-xl` on the left, same row and padding as the tab bar.
- Build the shell once as a component and instance it for every bottom bar.

## Type sizes (iOS defaults; Android similar with Roboto)

- Large title 34 bold, title 1 28, title 2 22, title 3 20 semibold, headline 17 semibold, body 17 regular, callout 16, subhead 15, footnote 13, caption 12, tab label 10.
- Body text is 16-17px. Never under 12px for anything readable.
- Font: system stack (`font-sans`, maps to SF on Apple) unless the brand specifies one. Two weights.

## Touch targets and spacing

- Every tappable element at least 44x44 (`min-h-11`); primary buttons `h-12` to `h-14`, full width `w-full rounded-xl` (12-14px), `text-[17px] font-semibold`.
- Primary action at the bottom inside the thumb zone: an action bar (see Bottom bars) as the root's last child. Totals or summaries that belong to the action go in `main`, scrolled above it.
- Spacing scale: 4, 8, 12, 16, 24, 32. Section gaps 24-32, row internals 12.
- Gap between adjacent targets at least 8px.

## Lists

- Row: `min-h-11` (44) single line, 60-72 with subtitle. `px-4`, leading icon or avatar `size-10` (40), title `text-[17px]`, subtitle `text-[15px] text-neutral-500`, trailing value or chevron `text-neutral-400`.
- Separators inset to the text start (`ml-16` when there is a leading avatar), `border-neutral-200`, not full width.
- Grouped lists (settings): sections on `bg-neutral-100` with white `rounded-xl` groups inset `mx-4`, section header `text-[13px] uppercase text-neutral-500 px-8 pb-1.5`.
- Fill with 6-10 realistic entries; lists must look long enough to scroll (cut the last row at the bottom edge).

## Sheets and overlays

- Bottom sheet: full width, `rounded-t-[20px]` (or `rounded-t-2xl`), white, grabber `w-9 h-[5px] rounded-full bg-neutral-300 mx-auto mt-1.5`, content sized to fit, bottom padding 34px. Backdrop `bg-black/40` over the dimmed screen.
- Action menus and confirmations use a bottom sheet, not a centered dialog. Centered alerts only for single-button notices (`w-[270px] rounded-2xl`).
- Build each sheet state as its own screen: copy of the underlying screen + backdrop + sheet, positioned `absolute inset-x-0 bottom-0`.

## Common screen patterns

- Home/feed: large title, optional segmented control (`h-8 rounded-lg bg-neutral-100 p-0.5`), list or cards, tab bar.
- Detail: hero image `aspect-[4/3]` or header block, title 28, metadata row, body, pinned primary action.
- Onboarding: illustration or photo top 55%, title 28 bold, 1-2 lines body, page dots, primary button + text button.
- Forms: grouped inputs `h-12 rounded-xl bg-neutral-100 px-4 text-[17px]` or plain rows with separators; keyboard-aware: assume the keyboard covers the bottom 336px when designing a typing state.

## Platform notes

- iOS: centered nav titles, chevron back, tab bar, SF symbols style icons (outline, 1.5-2px stroke).
- Android (Material 3): left-aligned top app bar 64px, `text-[22px]` title, bottom navigation 80px with pill-shaped active indicator `w-16 h-8 rounded-full`, FAB `size-14 rounded-2xl` bottom-right 16px from edges. Only design Android when asked.

## Build order

1. Components: status bar, bottom bar shell, tab bar, action bar, nav bar, list row, button.
2. First screen with chrome only (status bar, nav, empty `main`, tab bar or action bar). `view_frame` it: the bottom chrome must touch the bottom edge before any content goes in.
3. Content top to bottom in one or two batches.
4. Remaining screens of the flow, reusing instances; then sheet and empty states.

## Verification checklist

- `view_frame` every screen: status bar at the top, tab bar or action bar flush with the bottom edge, home indicator 8px above it, no empty or differently colored band anywhere.

- Nothing sits under the status bar or home indicator except backgrounds.
- All tappable elements 44px+; primary button reachable at the bottom.
- Text at least 12px, body 16-17px; no line longer than the screen minus 32px.
- Tab bar identical on every tab screen, correct item active.
- Every bottom bar is 98px with a 64px row, items centered with equal space above and below, home indicator at the same position on every screen (compare a tab screen and an action bar screen side by side).
- Content does not overflow horizontally; long text uses `truncate` or `line-clamp-2`.

## Common failures

- Desktop density squeezed into 390px: 14px body, 32px rows, tiny icons.
- Floating cards with shadows for every list item. Use plain rows with separators.
- Missing status bar and home indicator, so the screen reads as a web page.
- Root with `h-full`: the screen shrinks to its content, the tab bar or button floats mid-screen and a blank band fills the rest of the frame.
- A map or hero placed after the content in the flex column instead of `absolute inset-0` behind it.
- Tab bars with 6+ items or icons without labels.
- Bottom bars of different heights across screens, or content stuck to the top border with a large gap below (a raised or oversized center button, `pt-3` on one bar and centered items on another).
- Hamburger menus where a tab bar fits.
