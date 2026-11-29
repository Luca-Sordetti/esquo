use std::path::{Path, PathBuf};

use anyhow::{Result, anyhow, bail};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::Paths;

#[derive(Deserialize)]
struct Front {
    name: String,
    description: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Skill {
    pub name: String,
    pub description: String,
    pub builtin: bool,
    pub customized: bool,
    pub enabled: bool,
    pub guides: Vec<String>,
    #[serde(skip)]
    dir: PathBuf,
}

pub fn frontmatter<T: DeserializeOwned>(text: &str) -> Result<(T, String)> {
    let rest = text
        .trim_start()
        .strip_prefix("---")
        .ok_or_else(|| anyhow!("The file must start with YAML frontmatter between --- lines"))?;
    let (yaml, body) = rest
        .split_once("\n---")
        .ok_or_else(|| anyhow!("The frontmatter is not closed with ---"))?;
    Ok((
        serde_yaml_ng::from_str(yaml)?,
        body.trim_start_matches('-').trim().to_string(),
    ))
}

pub fn check_name(name: &str) -> Result<()> {
    if name.is_empty()
        || !name
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
    {
        bail!("Use lowercase letters, digits and - in names");
    }
    Ok(())
}

fn scan(dir: &Path, builtin: bool, disabled: &[String]) -> Vec<Skill> {
    std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| {
            let dir = entry.path();
            let (front, _) =
                frontmatter::<Front>(&std::fs::read_to_string(dir.join("SKILL.md")).ok()?).ok()?;
            let mut guides: Vec<String> = std::fs::read_dir(&dir)
                .into_iter()
                .flatten()
                .flatten()
                .filter_map(|file| {
                    file.file_name()
                        .to_str()?
                        .strip_suffix(".md")
                        .map(str::to_string)
                })
                .filter(|name| name != "SKILL")
                .collect();
            guides.sort();
            Some(Skill {
                enabled: !disabled.contains(&front.name),
                name: front.name,
                description: front.description,
                builtin,
                customized: !builtin,
                guides,
                dir,
            })
        })
        .collect()
}

pub fn list(paths: &Paths, disabled: &[String]) -> Vec<Skill> {
    let user = scan(&paths.user_skills(), false, disabled);
    let mut skills: Vec<Skill> = scan(&paths.bundled.join("skills"), true, disabled)
        .into_iter()
        .map(
            |builtin| match user.iter().find(|skill| skill.name == builtin.name) {
                Some(custom) => Skill {
                    builtin: true,
                    ..custom.clone()
                },
                None => builtin,
            },
        )
        .collect();
    let extra: Vec<Skill> = user
        .into_iter()
        .filter(|custom| !skills.iter().any(|skill| skill.name == custom.name))
        .collect();
    skills.extend(extra);
    skills.sort_by(|a, b| a.name.cmp(&b.name));
    skills
}

pub fn index(paths: &Paths, disabled: &[String]) -> String {
    list(paths, disabled)
        .into_iter()
        .filter(|skill| skill.enabled)
        .map(|skill| format!("- {} — {}", skill.name, skill.description))
        .collect::<Vec<_>>()
        .join("\n")
}

fn find(paths: &Paths, name: &str) -> Result<Skill> {
    list(paths, &[])
        .into_iter()
        .find(|skill| skill.name == name)
        .ok_or_else(|| anyhow!("No skill named `{name}`"))
}

pub fn read(paths: &Paths, disabled: &[String], name: &str, guide: Option<&str>) -> Result<String> {
    let skill = find(paths, name)?;
    if disabled.contains(&skill.name) {
        bail!("The user turned off the `{name}` skill");
    }
    if let Some(guide) = guide {
        if guide.split('/').any(|part| {
            part.is_empty()
                || part == ".."
                || !part
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
        }) {
            bail!("Invalid guide `{guide}`");
        }
        return Ok(std::fs::read_to_string(
            skill.dir.join(format!("{guide}.md")),
        )?);
    }
    let (_, body) = frontmatter::<Front>(&std::fs::read_to_string(skill.dir.join("SKILL.md"))?)?;
    match skill.guides.is_empty() {
        true => Ok(body),
        false => Ok(format!(
            "{body}\n\nSub-guides (read_skill with `guide`): {}",
            skill.guides.join(", ")
        )),
    }
}

pub fn source(paths: &Paths, name: &str) -> Result<String> {
    Ok(std::fs::read_to_string(
        find(paths, name)?.dir.join("SKILL.md"),
    )?)
}

pub fn save(paths: &Paths, name: &str, content: &str) -> Result<()> {
    check_name(name)?;
    let (front, _) = frontmatter::<Front>(content)?;
    if front.name != name {
        bail!("The frontmatter name must stay `{name}`");
    }
    let dir = paths.user_skills().join(name);
    if !dir.exists()
        && let Ok(builtin) = find(paths, name)
    {
        copy_dir(&builtin.dir, &dir)?;
    }
    std::fs::create_dir_all(&dir)?;
    std::fs::write(dir.join("SKILL.md"), content)?;
    Ok(())
}

fn copy_dir(from: &Path, to: &Path) -> Result<()> {
    std::fs::create_dir_all(to)?;
    for entry in std::fs::read_dir(from)?.flatten() {
        std::fs::copy(entry.path(), to.join(entry.file_name()))?;
    }
    Ok(())
}

pub fn remove(paths: &Paths, name: &str) -> Result<()> {
    check_name(name)?;
    Ok(std::fs::remove_dir_all(paths.user_skills().join(name))?)
}

pub fn styles(paths: &Paths) -> String {
    let mut lines: Vec<String> = std::fs::read_dir(paths.bundled.join("styles"))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| {
            let (front, _) =
                frontmatter::<Front>(&std::fs::read_to_string(entry.path()).ok()?).ok()?;
            Some(format!("- {} — {}", front.name, front.description))
        })
        .collect();
    lines.sort();
    format!(
        "Visual archetypes (get_style with `name` for the full spec):\n{}",
        lines.join("\n")
    )
}

pub fn style(paths: &Paths, name: &str) -> Result<String> {
    check_name(name)?;
    let text = std::fs::read_to_string(paths.bundled.join("styles").join(format!("{name}.md")))
        .map_err(|_| anyhow!("No style named `{name}`"))?;
    Ok(frontmatter::<Front>(&text)?.1)
}

pub async fn install(paths: &Paths, source: &str, skill: &str) -> Result<String> {
    let safe = |part: &str| {
        !part.is_empty()
            && part
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
    };
    let (owner, repo) = source
        .split_once('/')
        .filter(|(owner, repo)| safe(owner) && safe(repo))
        .ok_or_else(|| anyhow!("Invalid source `{source}`"))?;
    if !safe(skill) {
        bail!("Invalid skill `{skill}`");
    }
    let response: Value = reqwest::get(format!(
        "https://skills.sh/api/download/{owner}/{repo}/{skill}"
    ))
    .await?
    .error_for_status()?
    .json()
    .await?;
    let files: Vec<(&str, &str)> = response["files"]
        .as_array()
        .ok_or_else(|| anyhow!("skills.sh returned no files"))?
        .iter()
        .filter_map(|file| Some((file["path"].as_str()?, file["contents"].as_str()?)))
        .collect();
    let (_, manifest) = files
        .iter()
        .find(|(path, _)| *path == "SKILL.md")
        .ok_or_else(|| anyhow!("This skill has no SKILL.md"))?;
    let (front, _) = frontmatter::<Front>(manifest)?;
    check_name(&front.name)?;
    let dir = paths.user_skills().join(&front.name);
    if dir.exists() {
        std::fs::remove_dir_all(&dir)?;
    }
    for (path, contents) in files {
        if path.starts_with('/') || path.split('/').any(|part| part == "..") {
            bail!("Unsafe path `{path}` in the skill");
        }
        let target = dir.join(path);
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(target, contents)?;
    }
    Ok(front.name)
}
