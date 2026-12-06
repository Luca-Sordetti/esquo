---
name: store-screenshots
description: Design App Store and Google Play marketing screenshots from existing mobile screens - a headline, the real screen in a device frame and a branded background, at the exact store sizes. Read when the user asks for store screenshots, App Store or Play Store images, ASO visuals or app marketing frames.
---

# Store screenshots

Store screenshots sell the app in search results, where they show at about a fifth of their size next to competitors. Each frame makes one promise in a few words and proves it with the real screen.

## Inputs

The prompt lists the source screens and, in the same order, their captured screenshots (`assets/store/<screen id>.png`, the screen's first viewport at 3x) and the stores to target:

- App Store: `1320x2868` (iPhone 6.9″, Apple scales it down for every smaller iPhone).
- Google Play: `1080x1920`.

Use those images as they are; never rebuild the screen in HTML. If the user later edits a screen, the canvas menu's Refresh store screenshots re-captures it into the same path, so the frames update by themselves.

## Build

1. Use the canvas page named `Store` (create it with `add_page` if it does not exist). Every frame goes there.
2. For each source screen and each store, one root: `{op:"add_root", kind:"slide", name:"<Store> · 01 <Topic>", page:<Store page id>, frame:{width:1320,height:2868}, node}` (`1080x1920` for Google Play). Keep the exact sizes: the export reads them to sort frames into store folders. Place each store's frames in one row, in the order of the prompt.
3. Layout per frame (top to bottom): a headline of 2 to 5 words, an optional one-line subline, then the device. Headline in the project's display font at about 7% of the frame width (90-110 px on 1320, 72-84 px on 1080), weight 700+, tight leading; subline 40-50% of that size. Keep text and the device at least 6% away from every edge.
4. Device: the prompt gives each store's device frame, an iPhone for the App Store (`assets/store/iphone.svg`) and a Pixel for Google Play (`assets/store/pixel.svg`). Both are opaque bezels with a transparent screen, so the screenshot goes underneath and the frame hides its corners. Never draw a bezel in HTML and never use another brand's device in a store's frames. Size the device to about 78% of the frame width with exactly this markup, changing only the width and the screenshot path:
    - App Store: `<div class="relative w-[78%] aspect-[434/900] shrink-0 self-center drop-shadow-2xl"><img src="assets/store/<screen id>.png" alt="" class="absolute left-[3.687%] top-[1.444%] w-[92.63%] h-[97.11%] rounded-[13.68%/6.29%] max-w-none object-cover object-top"><img src="assets/store/iphone.svg" alt="" class="absolute inset-0 size-full max-w-none"></div>`
    - Google Play: `<div class="relative w-[78%] aspect-[439/948] shrink-0 self-center drop-shadow-2xl"><img src="assets/store/<screen id>.png" alt="" class="absolute left-[2.733%] top-[1.266%] w-[93.85%] h-[97.47%] rounded-[9.71%/4.33%] max-w-none object-cover object-top"><img src="assets/store/pixel.svg" alt="" class="absolute inset-0 size-full max-w-none"></div>`
    - The device may bleed off the bottom edge (it reads as larger), but the screen's key content must stay visible. Tilting or scaling the whole wrapper is fine; changing the inner percentages breaks the fit.
5. Background from the design tokens (primary, surface, accent): a solid color, a soft gradient or a large brand shape. Every frame of a set shares one system; vary only the accent or gradient angle. Contrast between headline and background stays 4.5:1 or more.

## Copy

- Write benefits, not features: "Plan meals in seconds", not "Meal planner screen". Derive them from what each screen does (read it with `get_document`).
- Frame 1 carries the app's main value and frame 2 its strongest proof; most people never swipe further.
- Same tense, tone and length across the set. No prices, rankings or claims you cannot back up (store review rejects them), and no device names other than the frame itself.
- Translate the copy when the source screens are in another language.

## Check

`view_frame` every frame. The headline must be readable at 20% scale, nothing important may touch the edges, the screenshot must fill the device screen without gaps or distortion, and the set must look like one family side by side.
