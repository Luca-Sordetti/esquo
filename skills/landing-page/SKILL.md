---
name: landing-page
description: Marketing and landing pages (product sites, launch pages, waitlists, pricing pages). Read before designing or restructuring any public-facing page meant to explain a product and convert visitors.
---

# Landing pages

A landing page has one job: make a specific visitor understand what this is, believe it, and take one action. Every section either explains, proves, or asks.

## Structure on the canvas

- Build the whole page as one `screen` root named after the page (`Home`, `Pricing`), 1440 wide; its height grows with the content. Each page section is a direct child `<section>` added as its own insert op. Never split one page across several roots (`About – Top`, `About – Bottom`, `Part 2`), however long it gets.
- Build the nav and footer as `component` roots first, always, and place them as instances (overrides mark the active nav link per page); buttons, feature items, pricing cards and testimonials become components when they repeat 3+ times. Existing plain headers or footers are converted with `make_component`. Read the `design-system` skill for the instance/override mechanics.
- Mobile version: the canvas renders the same screen at 390 px beside it, so build mobile-first (base classes for phones, `md:`/`lg:` for larger) and check both views; never add a separate mobile root.

## Section order (default, cut what the product does not need)

1. Nav: logo left, 3-5 links center or right, one primary CTA right. Height 64-72px. No mega menus.
2. Hero: headline, one-sentence subhead, primary + secondary CTA, product visual.
3. Social proof strip: 5-6 customer logos in grayscale at 60-70% opacity, or one metric line ("Used by 4,200 finance teams").
4. Problem or "how it works": 3 steps max.
5. Features: 3-6, grouped; the strongest gets a large visual block, the rest a grid.
6. Deep-dive blocks: alternating text/visual rows, 2-3 of them.
7. Testimonials: 1 large quote or 3 short ones with name, role, company, photo.
8. Pricing (if self-serve): 2-4 tiers.
9. FAQ: 5-8 questions, two columns or accordion-style list.
10. Final CTA: restate the promise in one line + the same primary CTA.
11. Footer.

## Layout numbers

- Content container: `max-w-6xl` (1152) or `max-w-7xl` (1280), `mx-auto px-6` (mobile `px-5`). Text-only blocks `max-w-2xl`; body paragraphs 60-75 characters (`max-w-prose` or `max-w-xl`).
- Section vertical padding: `py-24` desktop (96px), `py-32` for hero/final CTA, `py-16` on mobile. Keep one value per page; do not vary per section.
- Grid: 12 columns, `gap-6` to `gap-8`. Feature grids 3 columns desktop, 1 column at 390.
- Internal rhythm: eyebrow to headline `mt-3`, headline to body `mt-4` to `mt-6`, body to CTAs `mt-8` to `mt-10`, section header to content `mt-12` to `mt-16`.

## Type scale (desktop / mobile)

- Hero H1: `text-6xl` to `text-7xl` (60-72px) / `text-4xl` (36-40px). `font-semibold` or `font-bold`, `tracking-tight`, `leading-[1.05]`. Max 2-3 lines; set `max-w-3xl` or `max-w-4xl` so it breaks well.
- Section H2: `text-4xl` to `text-5xl` / `text-3xl`, `tracking-tight`.
- H3 (feature titles): `text-lg` to `text-xl`, `font-semibold`.
- Subhead: `text-lg` to `text-xl`, muted color (`text-neutral-600` on light), `leading-relaxed`.
- Body: `text-base` (16px), `leading-7`. Eyebrow: `text-sm font-medium` in accent or muted, sentence case (uppercase only with `tracking-wider text-xs`).
- Two weights per family at most on the page (e.g. 400 and 600).

## Hero patterns (pick one)

- Centered: headline + subhead + CTAs centered, product screenshot below at full container width with `rounded-xl border` and at most `shadow-sm`. Best for apps with a strong UI.
- Split: text left in 5-6 columns, visual right in 6-7. Best when the visual is a photo or illustration.
- Text-only: huge headline, no visual, strong type. Best for agencies, tools without UI, editorial brands.
- Product visual: build it from real HTML (a mini app screen) or `generate_image` mode ai. Never a gray placeholder box; never a fake browser chrome with three colored dots unless asked.

## Copy rules

- Write real, specific copy for this product. No lorem ipsum, no "Feature one", no "Lorem Corp". Invent plausible names, numbers and quotes consistent with the product.
- Headline states the outcome for a specific person in under 10 words: "Close your books in two days, not ten." Not "The future of finance".
- Subhead says what it is and how: one sentence, under 25 words.
- Banned: "revolutionize", "seamless", "unlock", "supercharge", "next-generation", "all-in-one platform", "elevate", exclamation marks.
- Feature copy: title is the benefit (3-6 words), body is the mechanism (1-2 sentences, a number when possible).
- Numbers beat adjectives: "Syncs 40 banks in real time" over "Powerful integrations".

## CTA hierarchy

- One primary action per page, repeated with identical wording (nav, hero, final CTA). Verb + object: "Start free trial", "Book a demo".
- Primary: filled accent, `h-11 px-5 text-sm font-medium` (hero may use `h-12 px-6 text-base`). Secondary: outline or ghost, neutral. Never two filled buttons side by side.
- Under the hero CTA, one reassurance line in `text-sm` muted: "No credit card. Cancel anytime."

## Social proof

- Logos: one row, equal optical height (24-32px), monochrome. Use text wordmarks in a fitting font if no logo assets exist; do not draw fake SVG logos.
- Testimonials: real-sounding, specific results ("Cut onboarding from 3 weeks to 4 days"), full name, role, company, avatar (`generate_image` or initials). No 5-star rows.

## Pricing

- 2-4 tiers in a row, equal widths, aligned feature rows. Highlight one tier with an accent border or a "Most popular" label, not by scaling it up.
- Each tier: name, one-line who-it's-for, price (`text-4xl font-semibold` + `/month` muted), CTA, 4-8 features with check icons. Monthly/annual toggle above if relevant.
- Prices realistic and consistent ($0, $29, $79; Enterprise "Contact sales").

## Footer

- 4-5 link columns (Product, Company, Resources, Legal) with `text-sm` links, logo + one-line description left, copyright row with a top border. Muted, `py-16`. No newsletter box unless asked.

## Build order

1. Read `get_style` (if no brand) and taste memories; decide palette, fonts, container width.
2. Create components that repeat (button, nav link, feature item).
3. Add the page root, then nav + hero in one batch. This is the first visible progress.
4. Each following section in its own batch, verifying after each.
5. Final pass: CTA wording identical everywhere, spacing equal between sections.

## Verification checklist (per section, via `get_document` with the section id)

- Container and padding match the other sections; nothing touches the frame edge.
- Headline breaks into 2-3 balanced lines; no single-word last line (`text-balance` helps).
- Body text contrast at least 4.5:1 (e.g. `text-neutral-600` on white, never `text-neutral-400` for paragraphs).
- Grids have equal-height items, aligned baselines and identical gaps.
- Only one accent color appears, used on CTAs and small highlights.
- Images have `object-cover` and fixed aspect (`aspect-video`, `aspect-[4/3]`).

## Common failures

- Every section in a bordered card with shadow. Use whitespace and a background tint change instead (`bg-neutral-50` alternating).
- Hero headline too small (under 48px desktop) or too long (over 12 words).
- Icon grids of 6-9 generic features with identical icons in tinted circles.
- Gradient text, gradient blobs, purple-to-blue backgrounds.
- Sections with mismatched widths or paddings because each was built ad hoc.
