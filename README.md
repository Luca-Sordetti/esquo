# Esquo

A desktop AI design canvas for macOS (Apple Silicon) and Windows. An agent running on your own CLI (Claude Code, Codex, opencode or Gemini through Antigravity) builds and edits real HTML and Tailwind designs on an infinite canvas. Projects stay on your machine, and no account or API key is required.

## Install

Download the latest `.dmg` (macOS) or `-setup.exe` (Windows) from [Releases](https://github.com/Luca-Sordetti/esquo/releases). The app updates itself when a new version is published. Windows builds are not signed yet, so SmartScreen warns on the first install.

Esquo runs the agent through a CLI you already use, so install and sign in to at least one:

- [Claude Code](https://docs.claude.com/en/docs/claude-code): `claude`
- [Codex](https://github.com/openai/codex): `codex`
- [opencode](https://opencode.ai): `opencode`
- [Antigravity CLI](https://antigravity.google) for Gemini: `agy`

The app finds them on your login shell `PATH`. Settings › Providers shows which ones are installed and signed in, and lets you disable one or point to a custom binary. Settings › MCP servers lists the MCP servers already set up in Claude Code, Codex and opencode, plus ones you add (a command or a URL); every server you switch on is given to the design agent.

## Features

### Agent

- Chat with the agent next to the canvas. It reads and edits the design through its own tools, and its edits stream onto the canvas as it writes them.
- Pick the model and thinking effort per chat. The last choice is remembered.
- Rename chats, see the agent's elapsed time while it works and the total after each turn, and the project folder's Git branch under the chat input, with a switcher.
- Send messages while the agent works: they wait in an editable queue and send when the turn ends, or Steer them into the running turn (Claude and Codex).
- Run several agents at once: a lead agent does the research once and hands each worker its own brief, either to split the screens between them or to explore clearly different versions.
- Follow an agent: each running agent has a cursor on the frame it is reading or editing, and the canvas can follow it.
- Attach images, PDFs, text files, PowerPoint decks (`.pptx`, converted in the app, slides rendered as images) and videos (sent as stills). Your logos and photos can go straight into designs.
- Mention layers, saved references and files inline in the prompt with chips, and type `/` to pick a skill the agent must follow.
- Dictate prompts on macOS: click the mic button or hold ⌥Space.
- Generated images through Codex or an OpenAI API key, rendered in the background while the agent keeps working.
- Web search and page reading for reference material.
- Checkpoints before every turn: restore the whole project or a single frame, or compare a frame with an earlier version side by side.
- Bundled skills for landing pages, web apps, mobile apps, dashboards, design systems, slides, whiteboards, states, interactions, localization, store screenshots, polish and web interface guidelines, plus skills installed from [skills.sh](https://skills.sh) or edited by you.

### Canvas

- Infinite canvas with pages, frames, multi-selection, copy and paste between pages and projects, Tidy up, undo and redo.
- Web screens are responsive: each one shows a 390 px mobile companion next to the desktop frame.
- Screens, sections, slides (1920x1080) and components as frame kinds, with light and dark mode per frame.
- Components with instances, per-instance overrides and typed props (variants, text, booleans).
- Design tokens (colors, fonts, spacing) as Tailwind theme variables, with dark values, Google Fonts and an editable Design panel.
- Layers panel with search by layer name or text, Inspect panel with computed styles, and an icon picker backed by Iconify.
- Edit linear gradients (stops, colors, angle) and inner shadows in the Inspect panel; design token values accept arithmetic such as `120*2` or `16px+8`.
- Redlines: hold ⌥ and hover to measure distances and sizes between elements.
- Layout grids on any frame (⌃G): 12 columns on desktop, 4 on mobile.
- Ask the agent for a dark theme in one click: dark token values, raw colors replaced by tokens, every screen checked in dark mode.
- Animated shader fills on any layer (mesh and grain gradients, noise, waves, god rays and more) with presets and live controls in the Inspect panel.
- Image actions on a selected image: remove the background, generate variations, extend it to a new aspect ratio or vectorize it into editable SVG paths (offline).
- Command palette (⌘K): every action, skill, frame, page and project in one search. ⌘⇧T reopens the last closed project tab.
- Interface in English or French, following the system language, with an override in Settings › General.
- Vision simulation: view the canvas with protanopia, deuteranopia, tritanopia, achromatopsia, blurred vision or low contrast.
- Comment threads pinned to elements: send them to the agent, which replies, resolves them or asks you questions on a layer.
- Projects start as a full-width chat to plan or research; the canvas slides in with the first frame.
- Prototype links between screens, drawn as arrows on the canvas.
- Accessibility check (contrast, alt text, labels, headings, tap targets, overflowing text) and consistency check (off-scale values, raw colors, duplicated shells), each with a Fix with agent button.
- Paste images or SVG (including Figma's Copy as SVG) and get editable layers.

### Learn design

- Save references (images or canvas frames) that the agent looks at when they fit the request.
- Like or dislike frames, and let the agent turn reactions and stated preferences into taste memories you approve, globally or per project.
- Save a project's tokens and components as a design system and start new projects from it.

### Import

- Figma `.fig` files, read in the app without a Figma account or API.
- A live web page from its URL, captured at desktop and mobile widths with hover states.
- A brand kit (colors, fonts, logo) from a website or a logo file.
- An existing codebase: the agent maps routes, tokens and shared components and rebuilds them as screens.
- A screenshot to recreate.

### Export and share

- Copy or export as PNG, JPG, SVG (editable layers in Figma), PDF, or code (React, Vue or HTML with Tailwind, with components and assets).
- Video of a linked flow or selected screens, as MP4 or GIF, encoded in the app.
- App Store and Google Play screenshots designed by the agent around your real screens, exported at the exact store sizes.
- Translate screens into other languages, with right-to-left support and a pseudo-locale to test long text.
- Preview a screen in your browser with live reload, or on your phone through a QR code.
- Share a public link with an overview of every frame and a clickable prototype, optionally updated live.
- Real-time collaboration: invite others to edit the same project with an invite code.

### Connect your coding agent

Claude Code or Codex in your own repositories can read designs from the running app through an MCP server (`esquo --mcp`): list projects, read a frame's HTML and Tailwind classes, take screenshots, read computed styles and copy assets. Settings › Connect agents shows the exact `claude mcp add` and `codex mcp add` commands.

## Projects

A project is a `.esquo` package saved in `~/Documents/Esquo` by default, or anywhere you choose. Finder shows it as a single file.

## Development

Requires Rust, Node and Yarn.

```sh
yarn install
yarn tauri dev
```

`yarn dev` alone runs the webview without the Rust core, so every IPC call fails.

Architecture notes: [docs/architecture.md](docs/architecture.md).

## Releasing

Bump `version` in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, then push a `v<version>` tag. The Release workflow builds, signs and notarizes the Apple Silicon app, builds the Windows installer and publishes the release with the updater manifest once both builds succeed.

## License

[MIT](LICENSE). Bundled skills keep their own licenses (`skills/*/LICENSE.txt`).
