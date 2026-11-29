use std::path::{Path, PathBuf};

use anyhow::{Result, anyhow, bail};

const IGNORED: &[&str] = &[
    ".git",
    "node_modules",
    "vendor",
    "dist",
    "build",
    "out",
    ".next",
    ".nuxt",
    ".output",
    ".svelte-kit",
    "target",
    "coverage",
    ".turbo",
    ".cache",
    ".idea",
    ".vscode",
    "Pods",
    "DerivedData",
    ".expo",
    "android",
    "ios",
    "storage",
    "bootstrap/cache",
];
const MAX_LINES: usize = 900;
const CHUNK: usize = 60_000;

fn resolve(root: &Path, relative: &str) -> Result<PathBuf> {
    let path = root.join(relative.trim_start_matches('/')).canonicalize()?;
    match path.starts_with(root) {
        true => Ok(path),
        false => bail!("`{relative}` is outside the attached codebase"),
    }
}

pub fn tree(root: &Path, relative: &str, depth: usize) -> Result<String> {
    let start = resolve(root, relative)?;
    let mut lines = Vec::new();
    let mut stack = vec![(start.clone(), 0usize)];
    while let Some((dir, level)) = stack.pop() {
        let mut entries: Vec<_> = std::fs::read_dir(&dir)?.flatten().collect();
        entries.sort_by_key(|entry| entry.file_name());
        for entry in entries.into_iter().rev() {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            let shown = path
                .strip_prefix(root)
                .unwrap_or(&path)
                .display()
                .to_string();
            if IGNORED
                .iter()
                .any(|ignored| shown == *ignored || shown.ends_with(&format!("/{ignored}")))
                || name == ".DS_Store"
            {
                continue;
            }
            if path.is_dir() {
                if level + 1 < depth {
                    stack.push((path.clone(), level + 1));
                }
                lines.push(format!("{shown}/"));
            } else {
                let size = entry.metadata().map(|meta| meta.len()).unwrap_or(0);
                lines.push(format!("{shown} ({} KB)", size.div_ceil(1024)));
            }
        }
    }
    lines.sort();
    let total = lines.len();
    lines.truncate(MAX_LINES);
    if total > MAX_LINES {
        lines.push(format!(
            "… {} more entries; list a subfolder with `path`",
            total - MAX_LINES
        ));
    }
    Ok(lines.join("\n"))
}

pub fn read(root: &Path, relative: &str, offset: usize) -> Result<String> {
    let path = resolve(root, relative)?;
    let bytes = std::fs::read(&path)?;
    let text = String::from_utf8(bytes).map_err(|_| anyhow!("`{relative}` is not a text file"))?;
    let start = text
        .char_indices()
        .map(|(index, _)| index)
        .find(|index| *index >= offset)
        .unwrap_or(text.len());
    let end = text
        .char_indices()
        .map(|(index, _)| index)
        .find(|index| *index >= start + CHUNK)
        .unwrap_or(text.len());
    let mut chunk = text[start..end].to_string();
    if end < text.len() {
        chunk.push_str(&format!(
            "\n\n[truncated: call read_code again with offset {end} for the rest]"
        ));
    }
    Ok(chunk)
}
