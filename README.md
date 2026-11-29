# UI Designer

A desktop AI design canvas for macOS (Apple Silicon) and Windows. An agent (your own Claude Code or Codex CLI) builds and edits real HTML and Tailwind designs on an infinite canvas. Projects stay on your machine.

## Install

Download the latest `.dmg` (macOS) or `-setup.exe` (Windows) from [Releases](https://github.com/Luca-Sordetti/ui-designer/releases). The app updates itself when a new version is published.

UI Designer runs the agent through a CLI you already use, so install and sign in to at least one:

- [Claude Code](https://docs.claude.com/en/docs/claude-code): `claude`
- [Codex](https://github.com/openai/codex): `codex`

The app finds them on your login shell `PATH`.

## Development

Requires Rust, Node and Yarn.

```sh
yarn install
yarn tauri dev
```

Architecture notes: [docs/architecture.md](docs/architecture.md).

## Releasing

Bump `version` in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, then push a `v<version>` tag. The Release workflow builds, signs and notarizes the Apple Silicon app, builds the Windows installer and creates a draft release with the updater manifest; publish the draft to ship the update.

## License

[MIT](LICENSE). Bundled skills keep their own licenses (`skills/*/LICENSE.txt`).
