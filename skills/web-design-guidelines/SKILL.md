---
name: web-design-guidelines
description: Semantic HTML structure and Vercel's Web Interface Guidelines (accessibility, forms, typography, content handling, images, interactive states, copy) applied to canvas designs. Read before building or restructuring any screen, section or component, and when checking your work with view_frame.
---

# Web interface guidelines on the canvas

Designs on this canvas are real HTML that developers will ship, so the markup must be as good as the visuals. Build every root with the structure below, then apply the rules in the sub-guide `rules` (`read_skill` with `guide: "rules"`), Vercel's Web Interface Guidelines, pinned to commit `434b7f9` of vercel-labs/web-interface-guidelines (MIT, see `LICENSE.txt`).

## Document structure

- A screen is a page: `<header>` (logo, primary `<nav>`), one `<main>`, `<footer>` when the page has one. App screens: `<aside>` or `<nav>` for the sidebar, `<header>` for the top bar, `<main>` for the content.
- Inside `<main>`, each block is a `<section>` with its own heading; self-contained items (cards in a feed, posts, products) are `<article>`.
- Exactly one `<h1>` per screen, then `<h2>` per section and `<h3>` inside, never skipping a level. Pick the heading level for the outline and size it with classes, never the reverse.
- Lists of things are `<ul>`/`<ol>` with `<li>`; navigation links are `<ul>` inside `<nav>`; key/value pairs are `<dl>`; tabular data is `<table>` with `<thead>`, `<th scope>` and `<tbody>`.
- Actions are `<button type="button">`, navigation is `<a href>`; never a clickable `<div>`.
- Every input has a `<label>` (or `aria-label`), the right `type`, `name` and `autocomplete`; group related fields in `<fieldset>` with `<legend>`; forms are `<form>`.
- Images have `alt` (empty for decorative ones) plus `width` and `height`; decorative icons get `aria-hidden="true"`; icon-only buttons get `aria-label`.
- Use `<figure>`/`<figcaption>` for charts and media with captions, `<time datetime>` for dates, `<small>` for fine print.
- A section or component root is the element itself (`<section>`, `<article>`, `<button>`), not a `<div>` wrapper around it.

## Applying the rules here

The rules were written for reviewing app code. On the canvas, the ones that apply are: Accessibility, Focus States (add `focus-visible:` styles to interactive elements), Forms, Typography, Content Handling, Images, Hover & Interactive States, Content & Copy, and the anti-patterns about markup. Skip what needs JavaScript or a framework (hydration, URL state, virtualization, preload links).

The user's taste memories win over these rules where they conflict; for example, a memory asking for sentence case beats the "Title Case" copy rule.
