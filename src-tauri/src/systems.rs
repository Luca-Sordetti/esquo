use std::path::{Path, PathBuf};

use anyhow::{Context, Result, bail};
use serde::{Deserialize, Serialize};
use serde_json::{Map as JsonMap, Value};

use crate::doc::EditReport;
use crate::doc::store::Project;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Component {
    pub name: String,
    pub width: f64,
    pub node: Value,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesignSystem {
    pub id: String,
    pub name: String,
    pub project: String,
    pub created: u64,
    pub tokens: JsonMap<String, Value>,
    pub components: Vec<Component>,
}

fn dir(data: &Path) -> PathBuf {
    data.join("design-systems")
}

fn file(data: &Path, id: &str) -> Result<PathBuf> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        bail!("Invalid design system id");
    }
    Ok(dir(data).join(format!("{id}.json")))
}

pub fn list(data: &Path) -> Vec<DesignSystem> {
    let mut systems: Vec<DesignSystem> = std::fs::read_dir(dir(data))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| crate::read_json(&entry.path()))
        .collect();
    systems.sort_by(|a, b| b.created.cmp(&a.created));
    systems
}

pub fn save(data: &Path, project: &Project, project_id: &str, name: &str) -> Result<DesignSystem> {
    let name = name.trim();
    if name.is_empty() {
        bail!("Name the design system");
    }
    let exported: DesignSystemExport = serde_json::from_value(project.document.design_system())?;
    if exported.tokens.is_empty() && exported.components.is_empty() {
        bail!("This project has no tokens or components yet; generate its design system first");
    }
    let existing = list(data)
        .into_iter()
        .find(|system| system.project == project_id);
    let system = DesignSystem {
        id: existing
            .map(|system| system.id)
            .unwrap_or_else(|| uuid::Uuid::new_v4().to_string()),
        name: name.to_string(),
        project: project_id.to_string(),
        created: crate::now(),
        tokens: exported.tokens,
        components: exported.components,
    };
    crate::write_json(&file(data, &system.id)?, &system)?;
    Ok(system)
}

#[derive(Deserialize)]
struct DesignSystemExport {
    tokens: JsonMap<String, Value>,
    components: Vec<Component>,
}

pub fn remove(data: &Path, id: &str) -> Result<()> {
    std::fs::remove_file(file(data, id)?).context("Could not delete the design system")
}

pub fn apply(data: &Path, project: &Project, id: &str) -> Result<EditReport> {
    let system: DesignSystem =
        crate::read_json(&file(data, id)?).context("This design system no longer exists")?;
    let page = match project.document.page_named("Design system") {
        Some(page) => page,
        None => project
            .edit(
                vec![serde_json::json!({ "op": "add_page", "name": "Design system" })],
                crate::doc::LOCAL,
            )
            .applied
            .first()
            .and_then(|applied| applied.ids.first().cloned())
            .context("Could not create the design system page")?,
    };
    let mut ops = vec![serde_json::json!({ "op": "set_tokens", "tokens": system.tokens })];
    let mut row_start: Option<String> = None;
    let mut previous: Option<String> = None;
    for (index, component) in system.components.iter().enumerate() {
        let id = component.node["id"].as_str().map(str::to_string);
        let mut op = serde_json::json!({
            "op": "add_root",
            "kind": "component",
            "name": component.name,
            "page": page,
            "frame": { "width": component.width, "height": 0 },
            "node": component.node,
        });
        let anchor = match index % 4 {
            0 => row_start.clone().map(|start| ("below", start)),
            _ => previous.clone().map(|prev| ("beside", prev)),
        };
        if let Some((side, root)) = anchor {
            op[side] = Value::String(root);
        }
        if index % 4 == 0 {
            row_start = id.clone();
        }
        previous = id;
        ops.push(op);
    }
    Ok(project.edit(ops, crate::doc::LOCAL))
}
