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
    #[serde(default)]
    pub height: f64,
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
    #[serde(default)]
    pub sections: Vec<Component>,
    #[serde(default)]
    pub builtin: bool,
}

const GRID_COLUMNS: usize = 3;
const GRID_GAP: f64 = 120.0;

const BUILTIN: [&str; 3] = [
    include_str!("../../systems/esquo.json"),
    include_str!("../../systems/shadcn.json"),
    include_str!("../../systems/material.json"),
];

fn builtin() -> Vec<DesignSystem> {
    BUILTIN
        .iter()
        .filter_map(|source| serde_json::from_str::<DesignSystem>(source).ok())
        .map(|system| DesignSystem {
            builtin: true,
            ..system
        })
        .collect()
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
    systems.retain(|system| !system.builtin);
    systems.sort_by(|a, b| b.created.cmp(&a.created));
    systems.extend(builtin());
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
        sections: Vec::new(),
        builtin: false,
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
    if builtin().iter().any(|system| system.id == id) {
        bail!("Built-in design systems can't be deleted");
    }
    std::fs::remove_file(file(data, id)?).context("Could not delete the design system")
}

pub fn apply(data: &Path, project: &Project, id: &str) -> Result<EditReport> {
    let system = match builtin().into_iter().find(|system| system.id == id) {
        Some(system) => system,
        None => {
            crate::read_json(&file(data, id)?).context("This design system no longer exists")?
        }
    };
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
    for component in &system.components {
        ops.push(serde_json::json!({
            "op": "add_root",
            "kind": "component",
            "name": component.name,
            "page": page,
            "frame": { "width": component.width, "height": component.height },
            "node": component.node,
        }));
    }
    for section in &system.sections {
        ops.push(serde_json::json!({
            "op": "add_root",
            "kind": "section",
            "name": section.name,
            "page": page,
            "frame": { "width": section.width, "height": 0 },
            "node": section.node,
        }));
    }
    let report = project.edit(ops, crate::doc::LOCAL);
    let added: Vec<&str> = report
        .applied
        .iter()
        .flat_map(|applied| applied.ids.iter().map(String::as_str))
        .collect();
    let Some(first) = system
        .components
        .first()
        .and_then(|component| component.node["id"].as_str())
        .filter(|id| added.contains(id))
    else {
        return Ok(report);
    };
    let layout = project.document.layout();
    let Some(origin) = layout
        .as_array()
        .into_iter()
        .flatten()
        .flat_map(|page| page["frames"].as_array().into_iter().flatten())
        .find(|frame| frame["id"] == first)
    else {
        return Ok(report);
    };
    let (x, y) = (
        origin["x"].as_f64().unwrap_or(0.0),
        origin["y"].as_f64().unwrap_or(0.0),
    );
    let mut moves = Vec::new();
    let mut left = x;
    for section in &system.sections {
        let Some(id) = section.node["id"].as_str().filter(|id| added.contains(id)) else {
            continue;
        };
        moves.push(serde_json::json!({ "op": "update", "id": id, "frame": { "x": left, "y": y, "width": section.width, "height": 0 } }));
        left += section.width + GRID_GAP;
    }
    let mut columns = vec![(y, 0.0_f64, Vec::new()); GRID_COLUMNS];
    for component in &system.components {
        let Some(id) = component.node["id"]
            .as_str()
            .filter(|id| added.contains(id))
        else {
            continue;
        };
        if component.height > 0.0 {
            project.document.set_height(id, component.height);
        }
        let column = columns
            .iter_mut()
            .min_by(|a, b| a.0.total_cmp(&b.0))
            .expect("grid has columns");
        column
            .2
            .push((id, column.0, component.width, component.height));
        column.0 += match component.height {
            0.0 => 400.0,
            height => height,
        } + GRID_GAP;
        column.1 = column.1.max(component.width);
    }
    for (_, width, items) in &columns {
        for (id, top, item_width, item_height) in items {
            moves.push(serde_json::json!({ "op": "update", "id": id, "frame": { "x": left, "y": top, "width": item_width, "height": item_height } }));
        }
        left += width + GRID_GAP;
    }
    let moved = project.edit(moves, crate::doc::LOCAL);
    Ok(EditReport {
        applied: report.applied,
        failed: report.failed.into_iter().chain(moved.failed).collect(),
    })
}

pub fn preview(data: &Path, id: &str) -> Result<String> {
    let system = match builtin().into_iter().find(|system| system.id == id) {
        Some(system) => system,
        None => {
            crate::read_json(&file(data, id)?).context("This design system no longer exists")?
        }
    };
    let document = crate::doc::Document::new();
    let mut ops = vec![serde_json::json!({ "op": "set_tokens", "tokens": system.tokens })];
    for component in &system.components {
        ops.push(serde_json::json!({
            "op": "add_root",
            "kind": "component",
            "name": component.name,
            "frame": { "width": component.width, "height": 0 },
            "node": component.node,
        }));
    }
    let gallery = (system.sections.is_empty()).then(|| {
        let items: Vec<Value> = system
            .components
            .iter()
            .filter_map(|component| {
                let id = component.node["id"].as_str()?;
                Some(serde_json::json!({
                    "tag": "div",
                    "class": "flex min-w-0 flex-col items-start gap-3",
                    "children": [
                        { "tag": "span", "class": "text-xs font-medium text-neutral-500", "text": component.name },
                        { "tag": "instance", "component": id },
                    ],
                }))
            })
            .collect();
        Component {
            name: system.name.clone(),
            width: 1440.0,
            height: 0.0,
            node: serde_json::json!({
                "id": "preview-gallery",
                "tag": "section",
                "class": "flex w-[1440px] flex-col gap-12 bg-white p-16 font-sans text-neutral-900",
                "children": [
                    { "tag": "h1", "class": "text-4xl font-semibold tracking-tight", "text": system.name },
                    { "tag": "div", "class": "grid grid-cols-3 items-start gap-x-10 gap-y-12", "children": items },
                ],
            }),
        }
    });
    let sections: Vec<&Component> = system.sections.iter().chain(gallery.as_ref()).collect();
    for section in &sections {
        ops.push(serde_json::json!({
            "op": "add_root",
            "kind": "section",
            "name": section.name,
            "frame": { "width": section.width, "height": 0 },
            "node": section.node,
        }));
    }
    {
        let mut txn = yrs::Transact::transact_mut(&document.doc);
        document.apply(&mut txn, ops);
    }
    let root = sections
        .first()
        .and_then(|section| section.node["id"].as_str())
        .context("This design system has nothing to preview")?;
    let rendered = document
        .render(root)
        .context("Could not render the design system")?;
    Ok(format!(
        "<!doctype html><html{}><head><meta charset=\"utf-8\" /><script>{}</script><style type=\"text/tailwindcss\">{}</style><style>body{{margin:0}}</style></head><body>{}</body></html>",
        match rendered.class.is_empty() {
            true => String::new(),
            false => format!(" class=\"{}\"", rendered.class),
        },
        crate::preview::TAILWIND,
        rendered.theme,
        rendered.html,
    ))
}
