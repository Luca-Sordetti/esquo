---
name: states
description: Design the missing states of an existing screen or component - empty, loading, error, partial, success, disabled, validation, offline and permission. Read when the user asks for states, edge cases, empty or loading or error screens, skeletons, or "what does it look like when…".
---

# Designing states

A screen designed only with perfect demo data is a third of the work. This skill adds the states a developer will have to build anyway, as copies of the existing design, so they match it exactly.

## Scope

Work on the selected roots, or every screen on the page the user is viewing when nothing is selected. Do every state that applies in this turn and report at the end with the list of frames you added.

## 1. Pick the states that apply

Read the root with `get_document` and list what it renders from data or user input. Then keep only the states that exist for it:

| State                | Applies when the screen…                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------- |
| Empty                | shows a list, table, feed, inbox, cart, search results, dashboard widgets or any collection |
| Loading              | fetches its main content (almost every app screen, rarely a marketing page)                 |
| Error                | loads data or submits something that can fail                                               |
| Partial              | shows a collection: one item, and a list with some optional fields missing                  |
| Validation           | has a form: invalid fields with their messages after a submit attempt                       |
| Submitting / success | has a form or a primary action with a visible result                                        |
| Disabled / locked    | has actions gated by plan, role or a precondition                                           |
| Offline              | is a mobile app screen that needs the network                                               |
| Permission           | needs camera, location, notifications, contacts or another OS permission                    |

A static landing page usually needs none of them; say so instead of inventing states. Never add a state the product would not have.

## 2. Build each state as a copy

1. `duplicate` the root once per state. Put the first copy `below` the original and each next copy `beside` the previous one, so the states form one row under the screen.
2. Name each copy `<screen name> / <State>` (`Orders / Empty`, `Orders / Loading`).
3. Change only the region the state affects. The shell (header, sidebar, tab bar, page title, filters) stays identical and keeps its component instances, because in the real app only the content area changes.

## 3. What each state must contain

- **Empty**: an illustration or icon in the design's own style, a one-line title saying what is missing, one sentence on what the user gets once there is content, and the primary action that creates the first item. For empty search results, show the query, suggest a fix and offer to clear filters. First-use empty and "all done" empty (inbox zero) read differently: pick the right one.
- **Loading**: a skeleton with the exact structure and size of the loaded content (same rows, same card heights, same avatar circles, text lines at the real line height and about 60 to 80% of the text width), in a muted surface color with `animate-pulse`. Never a lone centered spinner for a whole screen, and nothing that would shift once data arrives. Buttons that are loading keep their width and show a small spinner with the label.
- **Error**: say what failed in plain words, what the user can do, and a Retry action. Keep the shell and any content that did load; show the error where the failed content would be. Never show error codes alone or blame the user.
- **Partial**: one item in the list (layout must not look broken with a single row), and items with missing avatar, missing description, a very long name and a large number.
- **Validation**: invalid fields show a red border, an icon and a specific message under the field ("Enter an email like name@example.com", not "Invalid input"); the first invalid field is the one that would get focus; a summary at the top only for long forms. Valid fields stay normal.
- **Submitting / success**: the submit button in its loading state, then the result: a confirmation in place (toast, inline success panel or the next screen), with the next useful action.
- **Disabled / locked**: the gated control stays visible, looks disabled with enough contrast to read (3:1), and says why or how to unlock it (upgrade badge, tooltip text shown as a caption).
- **Offline**: a slim banner under the header, cached content still shown, actions that need the network disabled with a reason.
- **Permission**: a pre-permission screen or sheet explaining the benefit in one sentence before the system prompt, with Allow and Not now, plus the denied state with a way to open Settings.

Write real, specific copy for every message, in the product's voice. Use the design's tokens, components and icon style; never introduce a new color or font for a state, except the error and success colors from the tokens (or the closest existing ones).

## 4. Check

`view_frame` every copy. Compare it with the original: the shell must be pixel-identical and only the content area may differ. Fix what does not match before finishing.
