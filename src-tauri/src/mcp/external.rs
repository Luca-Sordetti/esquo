use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

use anyhow::{Result, anyhow, bail};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager};

use super::tools::{self, text};
use crate::Paths;
use crate::agent::TurnContext;
use crate::doc::store::Projects;

pub const SESSION: &str = "external";
const SHARED: [&str; 2] = ["get_document", "edit_document"];

static TOKEN: OnceLock<String> = OnceLock::new();

#[derive(Serialize, Deserialize)]
pub struct Connection {
    pub address: String,
    pub token: String,
}

pub fn file(data: &Path) -> PathBuf {
    data.join("mcp.json")
}

pub fn publish(data: &Path, address: &str) -> Result<()> {
    let token = crate::read_json::<Connection>(&file(data))
        .map(|connection| connection.token)
        .filter(|token| token.len() >= 32)
        .unwrap_or_else(|| {
            uuid::Uuid::new_v4().simple().to_string() + &uuid::Uuid::new_v4().simple().to_string()
        });
    let _ = TOKEN.set(token.clone());
    crate::write_json(
        &file(data),
        &Connection {
            address: address.to_string(),
            token,
        },
    )
}

pub fn connection() -> std::io::Result<(String, String, String)> {
    let home = std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_default();
    let data = match std::env::consts::OS {
        "macos" => home.join("Library/Application Support"),
        "windows" => std::env::var_os("APPDATA")
            .map(PathBuf::from)
            .unwrap_or_default(),
        _ => std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".local/share")),
    };
    let connection: Connection = crate::read_json(&file(&data.join("com.lucasordetti.uidesigner")))
        .ok_or_else(|| {
            std::io::Error::other("UI Designer has not been opened yet; start the app first")
        })?;
    Ok((connection.address, SESSION.to_string(), connection.token))
}

pub fn authorize(token: &str) -> Result<()> {
    match TOKEN.get() {
        Some(expected) if expected == token => Ok(()),
        _ => bail!("Invalid UI Designer token; restart the MCP client"),
    }
}

pub fn definitions() -> Value {
    let project = json!({ "type": "string", "description": "Project id from list_projects" });
    let mut list = vec![
        json!({
            "name": "list_projects",
            "description": "List the UI Designer projects (id, name, package path). Then call get_document with a project id for its pages, frames and design tokens.",
            "inputSchema": { "type": "object", "properties": {} },
            "annotations": { "readOnlyHint": true }
        }),
        json!({
            "name": "get_screenshot",
            "description": "PNG of a frame or any element by data-id, rendered exactly as the canvas shows it. `mobile` renders a web screen at its 390 px mobile width. Use it as the visual target when reproducing a design.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "project": project,
                    "id": { "type": "string" },
                    "scale": { "type": "number", "enum": [1, 2], "description": "Pixel ratio, default 2" },
                    "mobile": { "type": "boolean" }
                },
                "required": ["project", "id"]
            },
            "annotations": { "readOnlyHint": true }
        }),
        json!({
            "name": "get_computed",
            "description": "Measured values of an element and everything inside it, from the rendered design: one line per element with its data-id, tag, box (x, y, width, height relative to the element), font family, weight, size/line height, colors as hex, padding, margin, gap, border, radius, shadow and its own text. Use it with get_document's HTML to reproduce the design pixel-perfect.",
            "inputSchema": {
                "type": "object",
                "properties": { "project": project, "id": { "type": "string" }, "mobile": { "type": "boolean" } },
                "required": ["project", "id"]
            },
            "annotations": { "readOnlyHint": true }
        }),
        json!({
            "name": "get_assets",
            "description": "Copy the image files an element uses (its `assets/...` paths) into a folder, keeping their relative paths, and return the list.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "project": project,
                    "id": { "type": "string", "description": "A frame or element; omit for every asset of the project" },
                    "destination": { "type": "string", "description": "Absolute folder path" }
                },
                "required": ["project", "destination"]
            }
        }),
    ];
    for tool in tools::definitions().as_array().into_iter().flatten() {
        if !SHARED.contains(&tool["name"].as_str().unwrap_or_default()) {
            continue;
        }
        let mut tool = tool.clone();
        tool["inputSchema"]["properties"]["project"] = project.clone();
        let mut required = tool["inputSchema"]["required"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        required.insert(0, json!("project"));
        tool["inputSchema"]["required"] = Value::Array(required);
        list.push(tool);
    }
    Value::Array(list)
}

pub async fn call(app: &AppHandle, name: &str, args: Value) -> Value {
    let project_id = args["project"].as_str().unwrap_or_default().to_string();
    let known = Projects::dir(&app.state::<Paths>().data, &project_id).is_ok();
    if SHARED.contains(&name) && known {
        let turn = TurnContext {
            project_id,
            learn: None,
            codebase: None,
            page: None,
            lead: None,
            placed: Arc::new(Mutex::new(HashMap::new())),
            stream: None,
            events: Channel::new(|_| Ok(())),
        };
        let result = tools::call(app, &turn, name, args).await;
        if name == "edit_document" {
            crate::share::schedule(app, &turn.project_id);
        }
        return result;
    }
    match run(app, name, args).await {
        Ok(content) => json!({ "content": content }),
        Err(error) => json!({ "content": [text(format!("{error:#}"))], "isError": true }),
    }
}

async fn run(app: &AppHandle, name: &str, args: Value) -> Result<Vec<Value>> {
    let data = app.state::<Paths>().data.clone();
    if name == "list_projects" {
        let projects: Vec<Value> = Projects::list(&data)
            .into_iter()
            .map(|meta| json!({ "id": meta.id, "name": meta.name, "path": meta.path }))
            .collect();
        return Ok(vec![text(serde_json::to_string_pretty(&projects)?)]);
    }
    let project_id = args["project"]
        .as_str()
        .filter(|id| !id.is_empty())
        .ok_or_else(|| anyhow!("`project` is required; call list_projects first"))?
        .to_string();
    let project = app.state::<Projects>().get(&data, &project_id)?;
    let id = args["id"].as_str().filter(|id| !id.is_empty());
    match name {
        "get_screenshot" | "get_computed" => {
            let id = id.ok_or_else(|| anyhow!("`id` is required"))?;
            project.document.html(id, false)?;
            let mobile = args["mobile"].as_bool().unwrap_or(false);
            if name == "get_computed" {
                let lines = tools::capture(app, &project_id, id, mobile, "measure", 1.0).await?;
                return Ok(vec![text(lines)]);
            }
            let scale = args["scale"].as_f64().unwrap_or(2.0).clamp(1.0, 2.0);
            let data = tools::capture(app, &project_id, id, mobile, "image", scale).await?;
            Ok(vec![
                json!({ "type": "image", "data": data, "mimeType": "image/png" }),
            ])
        }
        "get_assets" => {
            let destination = PathBuf::from(
                args["destination"]
                    .as_str()
                    .ok_or_else(|| anyhow!("`destination` is required"))?,
            );
            if !destination.is_absolute() {
                bail!("`destination` must be an absolute path");
            }
            let roots: Vec<String> = match id {
                Some(id) => vec![id.to_string()],
                None => project
                    .document
                    .roots()
                    .into_iter()
                    .map(|(root, _, _)| root)
                    .collect(),
            };
            let mut paths: Vec<String> = Vec::new();
            for root in roots {
                for path in crate::preview::assets(&project.document.html(&root, false)?) {
                    if !paths.contains(&path) {
                        paths.push(path);
                    }
                }
            }
            let assets = project.dir.join("assets").canonicalize()?;
            let mut copied = Vec::new();
            for path in paths {
                let Ok(source) = project.dir.join(&path).canonicalize() else {
                    continue;
                };
                if !source.starts_with(&assets) || !source.is_file() {
                    continue;
                }
                let target = destination.join(&path);
                if let Some(parent) = target.parent() {
                    std::fs::create_dir_all(parent)?;
                }
                std::fs::copy(&source, &target)?;
                copied.push(target.display().to_string());
            }
            match copied.is_empty() {
                true => Ok(vec![text("No assets to copy")]),
                false => Ok(vec![text(format!(
                    "Copied {} files:\n{}",
                    copied.len(),
                    copied.join("\n")
                ))]),
            }
        }
        name => bail!("Unknown tool `{name}`"),
    }
}
