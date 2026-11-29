use std::path::PathBuf;

use anyhow::{Result, anyhow, bail};
use serde::{Deserialize, Serialize};

use crate::Paths;
use crate::skills::{check_name, frontmatter};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Scope {
    #[default]
    Global,
    Project,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    Preference,
    Avoid,
    Reference,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Status {
    Active,
    Pending,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Front {
    pub name: String,
    pub description: String,
    pub kind: Kind,
    pub status: Status,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub created: u64,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Memory {
    pub id: String,
    pub scope: Scope,
    #[serde(flatten)]
    pub front: Front,
    pub body: String,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Reference {
    pub id: String,
    #[serde(default)]
    pub files: Vec<String>,
    #[serde(default, skip_serializing)]
    file: Option<String>,
    #[serde(default)]
    pub scope: Scope,
    #[serde(default)]
    pub project: Option<String>,
    pub note: String,
    pub created: u64,
    pub analyzed: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Verdict {
    Like,
    Dislike,
    Edit,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Signal {
    pub id: String,
    pub project: String,
    pub node: String,
    pub verdict: Verdict,
    pub reason: String,
    pub html: String,
    pub created: u64,
    pub distilled: bool,
}

fn dir(paths: &Paths, scope: Scope, project: Option<&str>) -> Result<PathBuf> {
    match (scope, project) {
        (Scope::Global, _) => Ok(paths.taste().join("memories")),
        (Scope::Project, Some(project)) => {
            Ok(crate::doc::store::Projects::dir(&paths.data, project)?.join("memory"))
        }
        (Scope::Project, None) => bail!("Project memories need an open project"),
    }
}

fn load(paths: &Paths, scope: Scope, project: Option<&str>) -> Vec<Memory> {
    let Ok(dir) = dir(paths, scope, project) else {
        return Vec::new();
    };
    let mut memories: Vec<Memory> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| {
            let id = entry.file_name().to_str()?.strip_suffix(".md")?.to_string();
            let (front, body) =
                frontmatter::<Front>(&std::fs::read_to_string(entry.path()).ok()?).ok()?;
            Some(Memory {
                id,
                scope,
                front,
                body,
            })
        })
        .collect();
    memories.sort_by(|a, b| b.front.created.cmp(&a.front.created));
    memories
}

pub fn list(paths: &Paths, project: Option<&str>) -> Vec<Memory> {
    let mut memories = load(paths, Scope::Global, None);
    memories.extend(load(paths, Scope::Project, project));
    memories
}

pub fn save(paths: &Paths, project: Option<&str>, memory: &Memory) -> Result<()> {
    check_name(&memory.id)?;
    let dir = dir(paths, memory.scope, project)?;
    std::fs::create_dir_all(&dir)?;
    let yaml = serde_yaml_ng::to_string(&memory.front)?;
    std::fs::write(
        dir.join(format!("{}.md", memory.id)),
        format!("---\n{yaml}---\n\n{}\n", memory.body.trim()),
    )?;
    Ok(())
}

pub fn create(
    paths: &Paths,
    project: Option<&str>,
    scope: Scope,
    front: Front,
    body: String,
) -> Result<Memory> {
    let slug: String = front
        .name
        .to_ascii_lowercase()
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("-");
    if slug.is_empty() {
        bail!("Give the memory a name");
    }
    let existing = list(paths, project);
    let id = (1..)
        .map(|n| match n {
            1 => slug.clone(),
            n => format!("{slug}-{n}"),
        })
        .find(|id| {
            !existing
                .iter()
                .any(|memory| &memory.id == id && memory.scope == scope)
        })
        .unwrap_or(slug);
    let memory = Memory {
        id,
        scope,
        front: Front {
            created: crate::now(),
            ..front
        },
        body,
    };
    save(paths, project, &memory)?;
    Ok(memory)
}

pub fn remove(paths: &Paths, project: Option<&str>, scope: Scope, id: &str) -> Result<()> {
    check_name(id)?;
    Ok(std::fs::remove_file(
        dir(paths, scope, project)?.join(format!("{id}.md")),
    )?)
}

pub fn read(paths: &Paths, project: Option<&str>, id: &str) -> Result<String> {
    let memory = list(paths, project)
        .into_iter()
        .find(|memory| memory.id == id && memory.front.status == Status::Active)
        .ok_or_else(|| anyhow!("No active memory `{id}`"))?;
    Ok(format!("{}\n\n{}", memory.front.description, memory.body))
}

pub fn index(paths: &Paths, project: Option<&str>) -> String {
    let linked: Vec<String> = references(paths)
        .iter()
        .map(|reference| format!("reference:{}", reference.id))
        .collect();
    list(paths, project)
        .into_iter()
        .filter(|memory| {
            memory.front.status == Status::Active && !linked.contains(&memory.front.source)
        })
        .map(|memory| {
            let scope = match memory.scope {
                Scope::Global => "global",
                Scope::Project => "project",
            };
            let kind = match memory.front.kind {
                Kind::Preference => "likes",
                Kind::Avoid => "avoid",
                Kind::Reference => "reference",
            };
            format!(
                "- {} [{scope}, {kind}] — {}",
                memory.id, memory.front.description
            )
        })
        .collect::<Vec<_>>()
        .join("\n")
}

pub fn references(paths: &Paths) -> Vec<Reference> {
    let all: Vec<Reference> =
        crate::read_json(&paths.taste().join("references.json")).unwrap_or_default();
    all.into_iter()
        .map(|reference| Reference {
            files: reference
                .file
                .clone()
                .into_iter()
                .chain(reference.files)
                .collect(),
            file: None,
            ..reference
        })
        .collect()
}

fn save_references(paths: &Paths, references: &[Reference]) -> Result<()> {
    crate::write_json(&paths.taste().join("references.json"), &references)
}

pub fn add_reference(
    paths: &Paths,
    files: Vec<(String, Vec<u8>)>,
    note: String,
    scope: Scope,
    project: Option<String>,
) -> Result<Reference> {
    if files.is_empty() {
        bail!("Add at least one screen");
    }
    let id = uuid::Uuid::new_v4().simple().to_string()[..10].to_string();
    let dir = paths.taste().join("references");
    std::fs::create_dir_all(&dir)?;
    let mut stored = Vec::new();
    for (index, (name, bytes)) in files.into_iter().enumerate() {
        let extension = PathBuf::from(&name)
            .extension()
            .and_then(|ext| ext.to_str())
            .map(str::to_ascii_lowercase)
            .filter(|ext| ["png", "jpg", "jpeg", "webp", "gif", "html"].contains(&ext.as_str()))
            .ok_or_else(|| anyhow!("References must be PNG, JPEG, WebP, GIF or HTML"))?;
        let file = format!("{id}-{index}.{extension}");
        std::fs::write(dir.join(&file), bytes)?;
        stored.push(file);
    }
    let reference = Reference {
        id,
        files: stored,
        file: None,
        scope,
        project,
        note,
        created: crate::now(),
        analyzed: false,
    };
    let mut all = references(paths);
    all.insert(0, reference.clone());
    save_references(paths, &all)?;
    Ok(reference)
}

pub fn reference_index(paths: &Paths, project: Option<&str>) -> String {
    let memories = list(paths, project);
    references(paths)
        .into_iter()
        .filter(|reference| {
            reference.scope == Scope::Global || reference.project.as_deref() == project
        })
        .map(|reference| {
            let source = format!("reference:{}", reference.id);
            let lines: Vec<String> = memories
                .iter()
                .filter(|memory| {
                    memory.front.status == Status::Active && memory.front.source == source
                })
                .map(|memory| format!("  - {} — {}", memory.id, memory.front.description))
                .collect();
            let note = match reference.note.trim().is_empty() {
                true => "no note",
                false => reference.note.trim(),
            };
            let learned = match lines.is_empty() {
                true => "  (not analyzed yet: view_reference to see it)".to_string(),
                false => lines.join("\n"),
            };
            format!(
                "- {} \"{note}\" ({} screens)\n{learned}",
                reference.id,
                reference.files.len()
            )
        })
        .collect::<Vec<_>>()
        .join("\n")
}

pub fn remove_reference(paths: &Paths, id: &str) -> Result<()> {
    let mut all = references(paths);
    if let Some(reference) = all.iter().find(|reference| reference.id == id) {
        let source = format!("reference:{id}");
        for memory in list(paths, reference.project.as_deref()) {
            if memory.front.source == source {
                let _ = remove(
                    paths,
                    reference.project.as_deref(),
                    memory.scope,
                    &memory.id,
                );
            }
        }
    }
    for file in all
        .iter()
        .filter(|reference| reference.id == id)
        .flat_map(|reference| &reference.files)
    {
        let _ = std::fs::remove_file(paths.taste().join("references").join(file));
    }
    all.retain(|reference| reference.id != id);
    save_references(paths, &all)
}

pub fn mark_analyzed(paths: &Paths, id: &str) -> Result<()> {
    let mut all = references(paths);
    all.iter_mut()
        .filter(|reference| reference.id == id)
        .for_each(|reference| reference.analyzed = true);
    save_references(paths, &all)
}

pub fn signals(paths: &Paths) -> Vec<Signal> {
    crate::read_json(&paths.taste().join("signals.json")).unwrap_or_default()
}

pub fn add_signal(paths: &Paths, signal: Signal) -> Result<()> {
    let mut all = signals(paths);
    all.insert(0, signal);
    all.truncate(500);
    crate::write_json(&paths.taste().join("signals.json"), &all)
}

pub fn mark_distilled(paths: &Paths, ids: &[String]) -> Result<()> {
    let mut all = signals(paths);
    all.iter_mut()
        .filter(|signal| ids.contains(&signal.id))
        .for_each(|signal| signal.distilled = true);
    crate::write_json(&paths.taste().join("signals.json"), &all)
}
