# Architecture

```
React webview (renderer/editor)          Rust core (Tauri)                         Agent CLI
  Y.Doc mirror  ◄── update channel ───  Project { yrs Doc, UndoManager }  ◄── MCP ──  claude / codex / opencode / agy
  apply_ops ─────── invoke ──────────►  Document::apply (validation)                   (separate process)
  agent_send ────── invoke ──────────►  Agent router ── spawns ─────────────────────►  stdout stream-json
  AgentEvent ◄───── channel ──────────  claude.rs / codex.rs / opencode.rs / agy.rs parse events
                                        mcp/server.rs (loopback TCP) ◄── relay ── `ui-designer --mcp-stdio`
```

## Document

- yrs root types: `nodes` (Map id → node Map), `root` (Array of top-level ids), `pages` (Map id → {name, order}) and `tokens` (Tailwind theme variables, `dark:` keys and `google:` fonts).
- Node fields: `tag`, `class` (Tailwind), `text`, `attrs`, `style`, `children` (Y.Array of ids), `parent`. Instances use tag `instance`, with `component`, `overrides` ({descendantId: {text, class, attrs}}) and `props`. Roots add `kind` (screen | section | slide | component), `name`, `frame`, `page` and optionally `mode` (dark); component roots may define `props`.
- Ops (`edit_document` and `apply_ops`): `add_root`, `insert`, `update`, `move`, `delete`, `duplicate`, `make_component`, `set_tokens` and the page ops (`add_page`, `rename_page`, `delete_page`). One batch is one transaction and one undo step. Each op is validated before it mutates anything, so a failed op changes nothing and the rest still apply.
- Invariants enforced in the core: only `add_root` creates roots, no blocked tags (script, iframe…), no cycles, a component cannot contain itself, and a component with instances cannot be deleted.

## Persistence and sync

- A project is a `.uidesign` package (`~/Documents/UI Designer` by default); `<app data>/projects.json` maps project ids to package paths. It holds `project.json`, `snapshot.bin` (full yrs state), `updates.log` (length-prefixed v1 updates appended by `observe_update_v1`), `assets/`, `attachments/`, `chats/`, `checkpoints/`, `memory/`, `comments.json`, and `share.json` / `collab.json` when shared.
- After 300 log entries the log is compacted into the snapshot. A truncated tail is cut on open.
- Collaboration (`collab.rs`) subscribes to the same update stream: local updates go to a Durable Object room in the share Worker, remote updates are applied with the `REMOTE` origin (not tracked by the UndoManager), and state vectors are synced on connect, so offline edits merge. The webview only consumes updates either way.

## Agent

- One process per turn. Claude: `-p --output-format stream-json --tools "WebFetch,WebSearch" --strict-mcp-config --setting-sources "" --system-prompt …`, resumed with `--resume`. Codex: `exec --json` with the shell tool off, live web search and `default_tools_approval_mode="approve"` for the canvas server. opencode: `run --standalone --format json` with a generated config that only allows the canvas tools and web access. Antigravity (`agy`): stream-json over stdin, run in a per-session folder that holds its MCP config.
- The CLIs are found on the login shell `PATH` and use the user's own CLI login.
- Each turn gets a random token. The relay passes `session` + `token`, and the core rejects calls for finished turns.

## Learn design

The agent learns what the user likes from reactions and conversations; saved references stay images. Only approved memories reach its prompt.

| Source       | How it is captured                                                                           | Result                                                                                                                             |
| ------------ | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| References   | Image picked in Learn design, or a canvas frame saved with the bookmark button               | No memories: the prompt lists each reference with its note, and the agent looks at the images with `view_reference` when designing |
| Reactions    | Like or dislike on a frame or node (optional reason), plus class edits made in the inspector | Stored in `taste/signals.json` with an HTML snapshot. **Distill** runs `Learn::Distill`, which proposes **pending** memories       |
| Conversation | The agent calls `remember` when the user states a lasting preference                         | **Pending** memory in the inbox                                                                                                    |

- Memories are Markdown files with frontmatter (`name`, `description`, `kind` preference | avoid | reference, `status`, `source`, `created`). Global ones live in `taste/memories/`; project ones in `projects/<id>/memory/`.
- The system prompt holds one line per active memory (`id [scope, kind] — description`). The agent reads the details with `read_memory`, the same thin-index pattern as skills.
- Learning turns cannot call `edit_document`.
