use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use anyhow::{Result, bail};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::doc::{Document, RootKind};

static WRITE: Mutex<()> = Mutex::new(());

#[derive(Serialize, Deserialize)]
pub struct Link {
    pub path: PathBuf,
    #[serde(default)]
    pub screens: BTreeMap<String, Screen>,
}

#[derive(Serialize, Deserialize)]
pub struct Screen {
    pub files: BTreeMap<String, Option<String>>,
    pub design: String,
    #[serde(default)]
    pub nodes: BTreeMap<String, String>,
}

fn hash(bytes: &[u8]) -> String {
    let value = bytes.iter().fold(0xcbf29ce484222325u64, |hash, byte| {
        (hash ^ *byte as u64).wrapping_mul(0x100000001b3)
    });
    format!("{value:016x}")
}

fn design(document: &Document, root: &str) -> Option<String> {
    document
        .render(root)
        .map(|rendered| hash(rendered.html.as_bytes()))
}

fn file(codebase: &Path, relative: &str) -> Option<String> {
    std::fs::read(codebase.join(relative))
        .ok()
        .map(|bytes| hash(&bytes))
}

fn nodes(document: &Document, root: &str) -> BTreeMap<String, String> {
    document
        .state()
        .signatures(root)
        .into_iter()
        .map(|(id, node)| (id, hash(node.as_bytes())))
        .collect()
}

fn snapshot(dir: &Path, codebase: &Path, relative: &str) -> Option<String> {
    let bytes = std::fs::read(codebase.join(relative)).ok()?;
    let digest = hash(&bytes);
    let target = dir.join("link").join(&digest);
    if !target.exists() {
        let _ = std::fs::create_dir_all(dir.join("link"));
        let _ = std::fs::write(&target, &bytes);
    }
    Some(digest)
}

pub fn diff(dir: &Path, root: &str, relative: &str) -> Result<Value> {
    let Some(link) = load(dir) else {
        bail!("This project is not linked to a codebase");
    };
    let Some(stored) = link
        .screens
        .get(root)
        .and_then(|screen| screen.files.get(relative))
    else {
        bail!("`{relative}` is not a source of `{root}`");
    };
    let before = stored
        .as_ref()
        .and_then(|digest| std::fs::read_to_string(dir.join("link").join(digest)).ok());
    let after = std::fs::read_to_string(link.path.join(relative)).ok();
    Ok(json!({ "before": before, "after": after, "saved": stored.is_none() || before.is_some() }))
}

pub fn load(dir: &Path) -> Option<Link> {
    crate::read_json(&dir.join("link.json"))
}

fn update(dir: &Path, change: impl FnOnce(&mut Link) -> Result<()>) -> Result<()> {
    let _guard = WRITE.lock().expect("link poisoned");
    let Some(mut link) = load(dir) else {
        bail!("This project is not linked to a codebase");
    };
    change(&mut link)?;
    crate::write_json(&dir.join("link.json"), &link)
}

pub fn connect(dir: &Path, path: PathBuf) -> Result<()> {
    let _guard = WRITE.lock().expect("link poisoned");
    let screens = load(dir)
        .filter(|link| link.path == path || !link.path.is_dir())
        .map(|link| link.screens)
        .unwrap_or_default();
    crate::write_json(&dir.join("link.json"), &Link { path, screens })
}

pub fn disconnect(dir: &Path) -> Result<()> {
    let _guard = WRITE.lock().expect("link poisoned");
    match std::fs::remove_file(dir.join("link.json")) {
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(error.into()),
        _ => Ok(()),
    }
}

pub fn record(
    dir: &Path,
    codebase: &Path,
    document: &Document,
    root: &str,
    files: &[String],
) -> Result<()> {
    let Some(design) = design(document, root) else {
        bail!("`{root}` is not a root");
    };
    if files.is_empty() {
        bail!("List the source files this screen comes from");
    }
    let mut hashes = BTreeMap::new();
    for relative in files {
        let path = crate::codebase::resolve(codebase, relative)?;
        let relative = path
            .strip_prefix(codebase)?
            .to_string_lossy()
            .replace('\\', "/");
        hashes.insert(relative.clone(), snapshot(dir, codebase, &relative));
    }
    let nodes = nodes(document, root);
    update(dir, |link| {
        if link.path != codebase {
            bail!("This chat's codebase is not the one linked to the project");
        }
        link.screens.retain(|id, _| document.render(id).is_some());
        link.screens.insert(
            root.to_string(),
            Screen {
                files: hashes,
                design,
                nodes,
            },
        );
        Ok(())
    })
}

pub fn mark(dir: &Path, document: &Document, roots: &[String]) -> Result<()> {
    update(dir, |link| {
        let codebase = link.path.clone();
        for root in roots {
            let Some(screen) = link.screens.get_mut(root) else {
                continue;
            };
            if let Some(design) = design(document, root) {
                screen.design = design;
                screen.nodes = nodes(document, root);
            }
            for (relative, stored) in screen.files.iter_mut() {
                *stored = snapshot(dir, &codebase, relative);
            }
        }
        Ok(())
    })
}

pub fn status(dir: &Path, document: &Document) -> Option<Value> {
    let link = load(dir)?;
    let exists = link.path.is_dir();
    let mut drifted = Vec::new();
    for (root, screen) in link.screens.iter().filter(|_| exists) {
        let Some(current) = design(document, root) else {
            continue;
        };
        let files: Vec<Value> = screen
            .files
            .iter()
            .filter_map(|(relative, stored)| {
                let now = file(&link.path, relative);
                if &now == stored {
                    return None;
                }
                let state = match (stored, &now) {
                    (_, None) => "deleted",
                    (None, Some(_)) => "added",
                    _ => "modified",
                };
                Some(json!({ "path": relative, "state": state }))
            })
            .collect();
        let design = current != screen.design;
        if !design && files.is_empty() {
            continue;
        }
        let now = if design {
            nodes(document, root)
        } else {
            BTreeMap::new()
        };
        let changed: Vec<&String> = now
            .iter()
            .filter(|(id, digest)| {
                screen
                    .nodes
                    .get(*id)
                    .is_some_and(|stored| stored != *digest)
            })
            .map(|(id, _)| id)
            .collect();
        let added: Vec<&String> = now
            .keys()
            .filter(|id| !screen.nodes.contains_key(*id))
            .collect();
        let removed = screen
            .nodes
            .keys()
            .filter(|id| !now.contains_key(*id))
            .count();
        drifted.push(json!({
            "root": root,
            "design": design,
            "nodes": (design && !screen.nodes.is_empty()).then(|| json!({ "changed": changed, "added": added, "removed": removed })),
            "files": files,
            "sources": screen.files.keys().collect::<Vec<_>>(),
        }));
    }
    let linked = link
        .screens
        .keys()
        .filter(|root| document.render(root).is_some())
        .count();
    let unlinked: Vec<String> = document
        .roots()
        .into_iter()
        .filter(|(id, _, kind)| *kind == RootKind::Screen && !link.screens.contains_key(id))
        .map(|(id, _, _)| id)
        .collect();
    let empty = std::fs::read_dir(&link.path).map_or(true, |entries| {
        !entries
            .flatten()
            .any(|entry| !entry.file_name().to_string_lossy().starts_with('.'))
    });
    Some(json!({
        "path": link.path,
        "exists": exists,
        "empty": empty,
        "linked": linked,
        "drifted": drifted,
        "unlinked": unlinked,
    }))
}
