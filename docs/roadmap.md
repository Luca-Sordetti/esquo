# Roadmap

Features we decided to build, and ideas we rejected for now. Move an item to Done when it ships, and to Rejected (with the reason) when we drop it.

## Planned

## Done

- **Command palette**: ⌘K searches actions (export, translate, states...), skills, frames, pages and open projects in one list.
- **Layout grid overlay**: toggle a 12- or 4-column grid on a frame to check alignment.
- **Dark theme**: one click asks the agent (dark-mode skill) for dark token values, rewrites raw colors in frames to tokens and checks every screen in dark.
- **Image actions**: on a selected image, remove the background, generate variations or extend it to a new aspect ratio through `generate_image`.
- **Dev mode redlines**: hold ⌥ and hover to see distances between elements and the hovered element's size; Inspect shows its position.
- **Vision filters**: color-blindness and low-vision simulation on the canvas view.
- **Skill slash commands**: typing `/` in the prompt opens a skill picker and inserts a skill chip the agent must follow.
- **Voice prompting**: click the mic or hold ⌥Space to dictate with macOS speech recognition, no extra install.
- **Brand kit**: read colors, fonts and the logo from a website or a logo file, review them, then set them as tokens and `assets/brand/` files, from Home for a new project or from the project menu.
- **More agent CLIs**: opencode and Gemini through Antigravity (`agy`) next to Claude and Codex, plus a Providers settings tab that detects installed CLIs, shows version and sign-in state, and enables, disables or adds them with a custom path.
- **View on phone**: a QR code opens a screen on a phone over the same Wi-Fi (live reload) or through the share link anywhere.
- **Store screenshots**: the agent designs App Store and Google Play frames (headline, real screen in a device, branded background) on a Store page; refresh re-captures the screens and export writes the exact store sizes.
- **Flow to video**: Export as › Video… renders a linked flow (or selected screens) to MP4 or GIF with fades, slides and scrolling long pages, encoded inside the app.
- **Localization pass**: Translate… on the canvas menu adds a copy per language (RTL for Arabic and Hebrew, a pseudo-locale for expansion tests), and the audit flags overflowing text.
- **Component variants and props**: typed props on component roots (variants as `data-<name>` attributes styled with `data-[...]:`, text and boolean props), values per instance, editable in the inspector.
- **Import from URL**: a drawer with an embedded browser; Import this page captures the page at 1440 and 390 px (merged mobile-first with `lg:`) and its hover states into one editable screen.

## Rejected for now

- **Review agent changes per frame**: Keep/Revert per touched frame after a turn.
- **Comments on shared links**: viewers pin comments on the share page that sync back to canvas comments.
- **Simulated usability test**: an agent walks a prototype flow as a persona and reports friction.
- **Sketch to UI**: a pen tool on the canvas whose rough drawing the agent turns into a screen.
- **Tablet breakpoint companion**: a 768 px companion frame next to the mobile one.
- **Real data binding**: fill lists and tables from a CSV, JSON file or API response.
- **Critic step in versions mode**: the lead scores each version and recommends one.
- **Push to codebase**: write a selected frame into the user's repo as a real component.
- **Native code export**: React Native (NativeWind) and SwiftUI export.
- **Compare with the real app**: overlay a live URL capture on a frame to spot drift.
- **Free width handle**: drag a screen's edge to test any width.
- **Usage per turn**: tokens, time and model on each turn.
- **Spec to flow**: generate linked screens from a PRD or ticket.
- **View transitions in previews**: animated transitions between linked screens.
- **Presenter view for slides**: speaker notes, timer and next slide.
- **Token export for other platforms**: W3C tokens.json, Tailwind config, Swift and Compose.
- **Attention heatmap**: predicted saliency map on a screen.
- **Design branches**: checkpoints and duplicates shown as a tree of directions.
- **Queue messages while running**: a message sent during a turn waits and sends itself when the turn ends (or steers the running agent).
- **Background exploration queue**: several prepared prompts run one after another unattended, each on its own page.
- **Inline quick edit**: a prompt popover on the selected element; canvas comments already cover it.
- **Focus order and screen-reader overlay**: Tab order numbers and accessible names drawn on a screen.
- **Drag spacing on the canvas**: padding and gap handles on the selected element.
- **Select matching layers**: select every element with the same classes or component part.
- **Find and replace text**: across every screen of a page or project.
- **Rewrite copy**: replace placeholder text with on-brand copy in a chosen tone.
- **Share link password and expiry**: protect shared links and count views.
- **Starter templates on Home**: example projects to open and remix.
