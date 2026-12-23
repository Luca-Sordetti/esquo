pub mod agent;
mod brand;
pub mod catalog;
pub mod codebase;
pub mod collab;
pub mod doc;
pub mod fig;
mod git;
pub mod image;
pub mod link;
pub mod mcp;
pub mod memory;
pub mod pptx;
pub mod preview;
pub mod share;
pub mod skills;
pub mod systems;
mod thumb;
mod voice;
pub mod web;
pub mod window;

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::ipc::{Channel, Response};
use tauri::{AppHandle, Manager, State};

use agent::{Agent, AgentEvent, Provider, TurnRequest};
use doc::store::{ProjectMeta, Projects};
use memory::{Memory, Reference, Scope, Signal, Verdict};

type CommandResult<T> = Result<T, String>;

pub struct Paths {
    pub data: PathBuf,
    pub bundled: PathBuf,
}

impl Paths {
    pub fn taste(&self) -> PathBuf {
        self.data.join("taste")
    }

    pub fn user_skills(&self) -> PathBuf {
        self.data.join("skills")
    }
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub provider: Provider,
    pub claude_model: Option<String>,
    pub codex_model: Option<String>,
    pub claude_effort: Option<String>,
    pub codex_effort: Option<String>,
    pub opencode_model: Option<String>,
    pub agy_model: Option<String>,
    pub disabled_skills: Vec<String>,
    pub image_provider: image::ImageProvider,
    pub name: String,
    pub providers: std::collections::HashMap<Provider, ProviderConfig>,
    pub language: Option<String>,
    pub mcp_servers: Vec<agent::servers::Server>,
    pub mcp_enabled: Vec<String>,
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ProviderConfig {
    pub enabled: Option<bool>,
    pub added: bool,
    pub path: Option<String>,
}

impl Settings {
    pub fn binary(&self, provider: Provider) -> Option<PathBuf> {
        let custom = self
            .providers
            .get(&provider)
            .and_then(|config| config.path.as_deref());
        agent::binary(provider, custom)
    }

    pub fn enabled(&self, provider: Provider) -> Option<PathBuf> {
        let enabled = self
            .providers
            .get(&provider)
            .and_then(|config| config.enabled);
        if enabled == Some(false) {
            return None;
        }
        self.binary(provider)
    }
}

pub type SettingsState = Mutex<Settings>;

type PendingOpen = Mutex<Option<ProjectMeta>>;

pub fn read_json<T: DeserializeOwned>(path: &Path) -> Option<T> {
    serde_json::from_slice(&std::fs::read(path).ok()?).ok()
}

pub fn write_json(path: &Path, value: &impl Serialize) -> anyhow::Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let temp = path.with_extension("tmp");
    std::fs::write(&temp, serde_json::to_vec_pretty(value)?)?;
    std::fs::rename(temp, path)?;
    Ok(())
}

pub fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|elapsed| elapsed.as_secs())
        .unwrap_or_default()
}

pub const IDENTIFIER: &str = "com.lucasordetti.esquo";
const OLD_IDENTIFIER: &str = "com.lucasordetti.uidesigner";
const KEYRING: &str = "esquo";
const OLD_KEYRING: &str = "ui-designer";

pub fn data_base() -> PathBuf {
    let home = std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_default();
    match std::env::consts::OS {
        "macos" => home.join("Library/Application Support"),
        "windows" => std::env::var_os("APPDATA")
            .map(PathBuf::from)
            .unwrap_or_default(),
        _ => std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".local/share")),
    }
}

pub fn log_crash(entry: &str) {
    use std::io::Write;
    let dir = data_base().join(IDENTIFIER);
    let path = dir.join("crash.log");
    if std::fs::metadata(&path).is_ok_and(|meta| meta.len() > 1_000_000) {
        let _ = std::fs::rename(&path, dir.join("crash.old.log"));
    }
    let _ = std::fs::create_dir_all(&dir);
    if let Ok(mut file) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
    {
        let _ = writeln!(
            file,
            "[{}] v{} {}\n{}\n",
            now(),
            env!("CARGO_PKG_VERSION"),
            std::env::consts::OS,
            entry.trim_end()
        );
    }
}

fn migrate_identifier() {
    let home = std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_default();
    let mut bases = vec![data_base()];
    match std::env::consts::OS {
        "macos" => bases.push(home.join("Library/WebKit")),
        "windows" => bases.extend(std::env::var_os("LOCALAPPDATA").map(PathBuf::from)),
        _ => {}
    }
    for base in bases {
        let (old, new) = (base.join(OLD_IDENTIFIER), base.join(IDENTIFIER));
        if old.is_dir() && !new.exists() {
            let _ = std::fs::rename(&old, &new);
        }
    }
}

pub fn secret(name: &str) -> anyhow::Result<Option<String>> {
    let entry = keyring::Entry::new(KEYRING, name)?;
    match entry.get_password() {
        Ok(value) => return Ok(Some(value)),
        Err(keyring::Error::NoEntry) => {}
        Err(error) => return Err(error.into()),
    }
    let old = keyring::Entry::new(OLD_KEYRING, name)?;
    match old.get_password() {
        Ok(value) => {
            entry.set_password(&value)?;
            let _ = old.delete_credential();
            Ok(Some(value))
        }
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(error.into()),
    }
}

fn fail(error: impl std::fmt::Display) -> String {
    format!("{error:#}")
}

fn allow_assets(app: &AppHandle, meta: &ProjectMeta) {
    let _ = app.asset_protocol_scope().allow_directory(&meta.path, true);
}

#[tauri::command]
async fn image_data(
    paths: State<'_, Paths>,
    project_id: String,
    src: String,
) -> CommandResult<String> {
    use base64::Engine;
    let (bytes, mime) = if src.starts_with("http://") || src.starts_with("https://") {
        let response = reqwest::get(&src)
            .await
            .and_then(reqwest::Response::error_for_status)
            .map_err(fail)?;
        let mime = response
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .filter(|value| value.starts_with("image/"))
            .unwrap_or("image/png")
            .to_string();
        (response.bytes().await.map_err(fail)?.to_vec(), mime)
    } else {
        let dir = Projects::dir(&paths.data, &project_id)
            .and_then(|dir| Ok(dir.canonicalize()?))
            .map_err(fail)?;
        let path = PathBuf::from(&src).canonicalize().map_err(fail)?;
        if !path.starts_with(&dir) {
            return Err("Images must be inside the project".to_string());
        }
        let mime = match agent::extension(&path).as_str() {
            "jpg" | "jpeg" => "image/jpeg",
            "gif" => "image/gif",
            "webp" => "image/webp",
            "svg" => "image/svg+xml",
            "avif" => "image/avif",
            _ => "image/png",
        };
        (std::fs::read(&path).map_err(fail)?, mime.to_string())
    };
    Ok(format!(
        "data:{mime};base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    ))
}

#[tauri::command(async)]
fn list_projects(app: AppHandle, paths: State<Paths>) -> Vec<ProjectMeta> {
    let projects = Projects::list(&paths.data);
    projects.iter().for_each(|meta| allow_assets(&app, meta));
    projects
}

#[tauri::command(async)]
fn default_location(app: AppHandle) -> CommandResult<PathBuf> {
    app.path()
        .document_dir()
        .map(|dir| dir.join("Esquo"))
        .map_err(fail)
}

#[tauri::command(async)]
fn create_project(
    app: AppHandle,
    paths: State<Paths>,
    name: String,
    location: PathBuf,
) -> CommandResult<ProjectMeta> {
    let meta = Projects::create(&paths.data, &name, &location).map_err(fail)?;
    allow_assets(&app, &meta);
    Ok(meta)
}

#[tauri::command(async)]
fn import_project(
    app: AppHandle,
    paths: State<Paths>,
    path: PathBuf,
) -> CommandResult<ProjectMeta> {
    let meta = Projects::import(&paths.data, &path).map_err(fail)?;
    allow_assets(&app, &meta);
    Ok(meta)
}

#[tauri::command(async)]
fn report_height(
    paths: State<Paths>,
    projects: State<Projects>,
    project_id: String,
    id: String,
    height: f64,
) {
    if let Ok(project) = projects.get(&paths.data, &project_id) {
        project.document.set_height(&id, height);
        project.reflow(&id);
    }
}

#[tauri::command(async)]
fn write_export(path: PathBuf, data: String) -> CommandResult<()> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data)
        .map_err(fail)?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(fail)?;
    }
    std::fs::write(path, bytes).map_err(fail)
}

#[derive(Default)]
pub struct Captures(
    pub  Mutex<
        std::collections::HashMap<String, tokio::sync::oneshot::Sender<Result<String, String>>>,
    >,
);

#[tauri::command(async)]
fn capture_done(
    captures: State<Captures>,
    request: String,
    data: Option<String>,
    error: Option<String>,
) {
    let sender = captures
        .0
        .lock()
        .expect("captures poisoned")
        .remove(&request);
    if let Some(sender) = sender {
        let _ = sender
            .send(data.ok_or_else(|| error.unwrap_or_else(|| "The capture failed".to_string())));
    }
}

#[tauri::command(async)]
fn pending_open(pending: State<PendingOpen>) -> Option<ProjectMeta> {
    pending.lock().expect("pending poisoned").take()
}

#[tauri::command(async)]
fn reveal_project(paths: State<Paths>, id: String) -> CommandResult<()> {
    let dir = Projects::dir(&paths.data, &id).map_err(fail)?;
    #[cfg(target_os = "macos")]
    std::process::Command::new("open")
        .arg("-R")
        .arg(dir)
        .status()
        .map_err(fail)?;
    #[cfg(windows)]
    std::process::Command::new("explorer")
        .arg(format!("/select,{}", dir.display()))
        .status()
        .map_err(fail)?;
    Ok(())
}

#[derive(serde::Serialize)]
struct PhonePreview {
    url: String,
    qr: String,
}

#[tauri::command(async)]
fn phone_preview(app: AppHandle, project_id: String, root: String) -> CommandResult<PhonePreview> {
    let url = preview::lan_url(&app, &project_id, &root).map_err(fail)?;
    let qr = preview::qr_svg(&url).map_err(fail)?;
    Ok(PhonePreview { url, qr })
}

#[tauri::command(async)]
fn qr_code(text: String) -> CommandResult<String> {
    preview::qr_svg(&text).map_err(fail)
}

#[tauri::command(async)]
fn open_preview(project_id: String, root: String) -> CommandResult<String> {
    let url = preview::url(&project_id, &root);
    #[cfg(target_os = "macos")]
    std::process::Command::new("open")
        .arg(&url)
        .status()
        .map_err(fail)?;
    #[cfg(windows)]
    std::process::Command::new("explorer")
        .arg(&url)
        .status()
        .map_err(fail)?;
    Ok(url)
}

#[tauri::command]
async fn publish_share(
    paths: State<'_, Paths>,
    projects: State<'_, Projects>,
    project_id: String,
) -> CommandResult<String> {
    let project = projects.get(&paths.data, &project_id).map_err(fail)?;
    share::publish(&project).await.map_err(fail)
}

#[tauri::command]
async fn unpublish_share(
    paths: State<'_, Paths>,
    projects: State<'_, Projects>,
    project_id: String,
) -> CommandResult<()> {
    let project = projects.get(&paths.data, &project_id).map_err(fail)?;
    share::unpublish(&project).await.map_err(fail)
}

#[tauri::command(async)]
fn share_state(
    paths: State<Paths>,
    project_id: String,
) -> CommandResult<Option<share::ShareState>> {
    let dir = Projects::dir(&paths.data, &project_id).map_err(fail)?;
    Ok(share::state(&dir))
}

#[tauri::command(async)]
fn set_share_live(
    app: AppHandle,
    paths: State<Paths>,
    project_id: String,
    live: bool,
) -> CommandResult<()> {
    let dir = Projects::dir(&paths.data, &project_id).map_err(fail)?;
    share::set_live(&dir, live).map_err(fail)?;
    share::schedule(&app, &project_id);
    Ok(())
}

#[tauri::command(async)]
fn open_project(
    app: AppHandle,
    paths: State<Paths>,
    projects: State<Projects>,
    id: String,
    updates: Channel,
) -> CommandResult<Response> {
    let project = projects.get(&paths.data, &id).map_err(fail)?;
    let state = project.subscribe(updates);
    collab::ensure(&app, project, &id);
    Ok(Response::new(state))
}

#[tauri::command(async)]
fn collab_state(
    paths: State<Paths>,
    projects: State<Projects>,
    project_id: String,
) -> CommandResult<Option<collab::CollabState>> {
    let project = projects.get(&paths.data, &project_id).map_err(fail)?;
    Ok(collab::state(&project, &project_id))
}

#[tauri::command]
async fn start_collab(
    app: AppHandle,
    paths: State<'_, Paths>,
    projects: State<'_, Projects>,
    project_id: String,
) -> CommandResult<Option<collab::CollabState>> {
    let project = projects.get(&paths.data, &project_id).map_err(fail)?;
    collab::start(&app, project.clone(), &project_id)
        .await
        .map_err(fail)?;
    Ok(collab::state(&project, &project_id))
}

#[tauri::command(async)]
fn join_collab(app: AppHandle, invite: String, location: PathBuf) -> CommandResult<ProjectMeta> {
    let meta = collab::join(&app, &invite, &location).map_err(fail)?;
    allow_assets(&app, &meta);
    Ok(meta)
}

#[tauri::command]
async fn leave_collab(
    paths: State<'_, Paths>,
    projects: State<'_, Projects>,
    project_id: String,
) -> CommandResult<()> {
    let project = projects.get(&paths.data, &project_id).map_err(fail)?;
    collab::leave(&project, &project_id).await.map_err(fail)
}

#[tauri::command(async)]
fn collab_presence(project_id: String, state: Value) {
    collab::presence(&project_id, state);
}

#[tauri::command]
async fn agent_models(settings: State<'_, SettingsState>) -> CommandResult<Value> {
    let settings = settings.lock().expect("settings poisoned").clone();
    Ok(agent::models(&settings).await)
}

#[tauri::command]
async fn provider_status(
    settings: State<'_, SettingsState>,
) -> CommandResult<Vec<agent::ProviderStatus>> {
    let settings = settings.lock().expect("settings poisoned").clone();
    Ok(agent::status(&settings).await)
}

#[tauri::command(async)]
fn move_project(
    app: AppHandle,
    paths: State<Paths>,
    projects: State<Projects>,
    id: String,
    location: PathBuf,
) -> CommandResult<ProjectMeta> {
    let meta = projects
        .relocate(&paths.data, &id, &location)
        .map_err(fail)?;
    allow_assets(&app, &meta);
    Ok(meta)
}

fn chat_dir(paths: &Paths, project_id: &str, id: Option<&str>) -> Result<PathBuf, String> {
    if id.is_some_and(|id| {
        id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
    }) {
        return Err("Invalid chat id".to_string());
    }
    let dir = Projects::dir(&paths.data, project_id)
        .map_err(fail)?
        .join("chats");
    Ok(match id {
        Some(id) => dir.join(format!("{id}.json")),
        None => dir,
    })
}

#[tauri::command(async)]
fn list_chats(paths: State<Paths>, project_id: String) -> CommandResult<Vec<Value>> {
    let mut chats: Vec<Value> = std::fs::read_dir(chat_dir(&paths, &project_id, None)?)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| read_json::<Value>(&entry.path()))
        .map(|chat| json!({ "id": chat["id"], "title": chat["title"], "updated": chat["updated"] }))
        .collect();
    chats.sort_by_key(|chat| std::cmp::Reverse(chat["updated"].as_u64().unwrap_or_default()));
    Ok(chats)
}

#[tauri::command(async)]
fn load_chat(paths: State<Paths>, project_id: String, id: String) -> CommandResult<Value> {
    read_json(&chat_dir(&paths, &project_id, Some(&id))?)
        .ok_or_else(|| "Chat not found".to_string())
}

#[tauri::command(async)]
fn save_chat(paths: State<Paths>, project_id: String, chat: Value) -> CommandResult<()> {
    let id = chat["id"].as_str().unwrap_or_default().to_string();
    write_json(&chat_dir(&paths, &project_id, Some(&id))?, &chat).map_err(fail)
}

#[tauri::command(async)]
fn delete_chat(paths: State<Paths>, project_id: String, id: String) -> CommandResult<()> {
    std::fs::remove_file(chat_dir(&paths, &project_id, Some(&id))?).map_err(fail)
}

#[tauri::command(async)]
fn data_dir(paths: State<Paths>) -> PathBuf {
    paths.data.clone()
}

#[tauri::command(async)]
fn executable() -> CommandResult<PathBuf> {
    std::env::current_exe().map_err(fail)
}

#[tauri::command]
async fn connect_agent(
    settings: State<'_, SettingsState>,
    provider: Provider,
) -> CommandResult<()> {
    let binary = settings
        .lock()
        .expect("settings poisoned")
        .binary(provider)
        .ok_or("CLI not found. Install it or set its path in Providers.")?;
    let executable = std::env::current_exe().map_err(fail)?;
    agent::connect(provider, &binary, &executable)
        .await
        .map_err(fail)
}

#[tauri::command(async)]
fn rename_project(
    paths: State<Paths>,
    projects: State<Projects>,
    id: String,
    name: String,
) -> CommandResult<ProjectMeta> {
    let name = name.trim().to_string();
    if name.is_empty() {
        return Err("Name the project".to_string());
    }
    projects
        .update(&paths.data, &id, |meta| meta.name = name)
        .map_err(fail)
}

#[tauri::command(async)]
fn set_project_icon(
    paths: State<Paths>,
    projects: State<Projects>,
    id: String,
    path: Option<PathBuf>,
) -> CommandResult<ProjectMeta> {
    let dir = Projects::dir(&paths.data, &id).map_err(fail)?;
    let icon = match path {
        Some(path) => {
            let kind = agent::extension(&path);
            if !agent::IMAGE_TYPES.contains(&kind.as_str()) && kind != "svg" {
                return Err("Use a PNG, JPEG, WebP, GIF or SVG image".to_string());
            }
            let file = format!(
                "icon-{}.{kind}",
                &uuid::Uuid::new_v4().simple().to_string()[..8]
            );
            std::fs::copy(&path, dir.join(&file)).map_err(fail)?;
            Some(file)
        }
        None => None,
    };
    projects
        .update(&paths.data, &id, |meta| {
            if let Some(old) = meta.icon.take() {
                let _ = std::fs::remove_file(dir.join(old));
            }
            meta.icon = icon;
        })
        .map_err(fail)
}

#[tauri::command(async)]
fn delete_project(paths: State<Paths>, projects: State<Projects>, id: String) -> CommandResult<()> {
    projects.delete(&paths.data, &id).map_err(fail)
}

#[tauri::command(async)]
fn attach_path(paths: State<Paths>, project_id: String, path: PathBuf) -> CommandResult<Value> {
    let dir = Projects::dir(&paths.data, &project_id)
        .map_err(fail)?
        .join("attachments");
    let name = path
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or("Invalid file")?;
    let target = dir.join(format!(
        "{}-{name}",
        &uuid::Uuid::new_v4().simple().to_string()[..8]
    ));
    std::fs::create_dir_all(&dir).map_err(fail)?;
    std::fs::copy(&path, &target).map_err(fail)?;
    Ok(
        json!({ "path": target, "size": std::fs::metadata(&target).map(|meta| meta.len()).unwrap_or_default() }),
    )
}

#[tauri::command(async)]
fn attach_bytes(paths: State<Paths>, request: tauri::ipc::Request) -> CommandResult<Value> {
    let header = |key: &str| {
        request
            .headers()
            .get(key)
            .and_then(|value| value.to_str().ok())
            .unwrap_or_default()
            .to_string()
    };
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected raw bytes".to_string());
    };
    let kind = header("extension");
    if !agent::IMAGE_TYPES.contains(&kind.as_str()) && !agent::VIDEO_TYPES.contains(&kind.as_str())
    {
        return Err("Only images and videos can be pasted".to_string());
    }
    let dir = Projects::dir(&paths.data, &header("project"))
        .map_err(fail)?
        .join("attachments");
    let target = dir.join(format!(
        "{}-pasted.{kind}",
        &uuid::Uuid::new_v4().simple().to_string()[..8]
    ));
    std::fs::create_dir_all(&dir).map_err(fail)?;
    std::fs::write(&target, bytes).map_err(fail)?;
    Ok(json!({ "path": target, "size": bytes.len() }))
}

#[tauri::command(async)]
fn paste_asset(paths: State<Paths>, request: tauri::ipc::Request) -> CommandResult<String> {
    let header = |key: &str| {
        request
            .headers()
            .get(key)
            .and_then(|value| value.to_str().ok())
            .unwrap_or_default()
            .to_string()
    };
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected raw bytes".to_string());
    };
    let kind = header("extension");
    if !agent::IMAGE_TYPES.contains(&kind.as_str()) && kind != "svg" {
        return Err("Only images can be pasted on the canvas".to_string());
    }
    let name = header("name");
    let asset = match name.is_empty() {
        true => format!(
            "assets/uploads/pasted-{}.{kind}",
            &uuid::Uuid::new_v4().simple().to_string()[..8]
        ),
        false
            if name
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') =>
        {
            let folder = match header("folder").as_str() {
                "brand" => "brand",
                _ => "store",
            };
            format!("assets/{folder}/{name}.{kind}")
        }
        false => return Err(format!("Invalid asset name `{name}`")),
    };
    let dir = Projects::dir(&paths.data, &header("project")).map_err(fail)?;
    if let Some(parent) = std::path::Path::new(&asset).parent() {
        std::fs::create_dir_all(dir.join(parent)).map_err(fail)?;
    }
    std::fs::write(dir.join(&asset), bytes).map_err(fail)?;
    Ok(asset)
}

#[tauri::command(async)]
fn edit_image(
    app: AppHandle,
    paths: State<Paths>,
    project_id: String,
    source: String,
    action: String,
    aspect: String,
) -> CommandResult<Vec<String>> {
    let dir = Projects::dir(&paths.data, &project_id).map_err(fail)?;
    let assets = dir.join("assets").canonicalize().map_err(fail)?;
    let input = dir.join(&source).canonicalize().map_err(fail)?;
    if !source.starts_with("assets/") || !input.starts_with(&assets) {
        return Err("Only images saved in the project can be edited".to_string());
    }
    let ratio = aspect
        .split_once(':')
        .and_then(|(width, height)| {
            Some(width.trim().parse::<f64>().ok()? / height.trim().parse::<f64>().ok()?)
        })
        .filter(|ratio| ratio.is_finite() && *ratio > 0.0)
        .ok_or_else(|| format!("Invalid aspect ratio `{aspect}`"))?;
    let size = match ratio {
        ratio if ratio > 1.2 => "1536x1024",
        ratio if ratio < 0.83 => "1024x1536",
        _ => "1024x1024",
    };
    let prompts: Vec<(String, bool)> = match action.as_str() {
        "remove-background" => vec![(
            "Remove the background. Keep the subject exactly as it is (same pose, shape, colors, lighting, framing and scale) and output it as a PNG on a fully transparent background, with no backdrop, floor, frame or shadow.".to_string(),
            true,
        )],
        "variations" => (1..=3)
            .map(|index| {
                (
                    format!("Create variation {index} of 3 of this image: the same subject, style, color palette, lighting and kind of composition, but a clearly different take (pose, angle, arrangement or details) so it stands apart from the original and from the other variations."),
                    false,
                )
            })
            .collect(),
        "extend" => vec![(
            format!("Outpaint this image to a {aspect} frame. Keep the original content unchanged at the same scale in the center and continue the scene naturally into the new space on the sides that need it, with no seams, borders, blur or blank areas."),
            false,
        )],
        _ => return Err(format!("Unknown image action `{action}`")),
    };
    prompts
        .into_iter()
        .map(|(prompt, transparent)| {
            mcp::tools::render_image(
                &app,
                &project_id,
                dir.clone(),
                prompt,
                size.to_string(),
                Some(input.clone()),
                transparent,
            )
        })
        .collect::<anyhow::Result<_>>()
        .map_err(fail)
}

#[tauri::command(async)]
fn vectorize_image(
    paths: State<Paths>,
    project_id: String,
    source: String,
) -> CommandResult<String> {
    let dir = Projects::dir(&paths.data, &project_id).map_err(fail)?;
    let assets = dir.join("assets").canonicalize().map_err(fail)?;
    let input = dir.join(&source).canonicalize().map_err(fail)?;
    if !source.starts_with("assets/") || !input.starts_with(&assets) {
        return Err("Only images saved in the project can be vectorized".to_string());
    }
    let decoded = ::image::open(&input).map_err(fail)?;
    let scaled = match decoded.width().max(decoded.height()) > 1024 {
        true => decoded.resize(1024, 1024, ::image::imageops::FilterType::Triangle),
        false => decoded,
    }
    .to_rgba8();
    let (width, height) = scaled.dimensions();
    let pixels = vtracer::ColorImage {
        pixels: scaled.into_raw(),
        width: width as usize,
        height: height as usize,
    };
    let mut config = vtracer::Config::default();
    config.simplify = Some(1.5);
    let svg = config
        .build()
        .map_err(fail)?
        .to_svg(&pixels)
        .map_err(fail)?;
    let body = svg
        .split_once("<svg")
        .and_then(|(_, rest)| rest.split_once('>'))
        .map(|(_, body)| body)
        .unwrap_or_default();
    if body.matches("<path").count() > 3000 {
        return Err("This image is too detailed to vectorize. It works best on logos, icons and flat illustrations.".to_string());
    }
    Ok(format!(
        "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 {width} {height}\">{body}"
    ))
}

#[derive(serde::Serialize)]
struct FigmaImport {
    pages: usize,
    frames: usize,
    failed: Vec<String>,
}

#[tauri::command]
async fn import_figma(
    app: AppHandle,
    paths: State<'_, Paths>,
    projects: State<'_, Projects>,
    project_id: String,
    path: String,
) -> CommandResult<FigmaImport> {
    let project = projects.get(&paths.data, &project_id).map_err(fail)?;
    let dir = project.dir.clone();
    let source = PathBuf::from(&path);
    let imported = tokio::task::spawn_blocking(move || fig::read(&source, &dir))
        .await
        .map_err(fail)?
        .map_err(fail)?;
    let google = catalog::fonts(&paths.data).await.unwrap_or_default();
    let tokens: serde_json::Map<String, Value> = imported
        .fonts
        .iter()
        .filter_map(|family| {
            google
                .iter()
                .find(|font| font.family.eq_ignore_ascii_case(family))
        })
        .map(|font| (format!("google:{}", font.family), json!(font.spec)))
        .collect();
    let previous: Vec<String> = {
        use yrs::Transact;
        let txn = project.document.doc.transact();
        project
            .document
            .pages(&txn)
            .into_iter()
            .map(|(id, _)| id)
            .collect()
    };
    let replace = project.document.roots().is_empty();
    let mut failed = Vec::new();
    if !tokens.is_empty() {
        project.edit(
            vec![json!({ "op": "set_tokens", "tokens": tokens })],
            doc::LOCAL,
        );
    }
    let pages = project.edit(
        imported
            .pages
            .iter()
            .map(|page| json!({ "op": "add_page", "name": page.name }))
            .collect(),
        doc::LOCAL,
    );
    let mut frames = 0;
    for (index, page) in imported.pages.iter().enumerate() {
        let Some(page_id) = pages
            .applied
            .iter()
            .find(|applied| applied.index == index)
            .and_then(|applied| applied.ids.first())
        else {
            continue;
        };
        let left = page
            .roots
            .iter()
            .map(|root| root.x)
            .fold(f64::INFINITY, f64::min);
        let top = page
            .roots
            .iter()
            .map(|root| root.y)
            .fold(f64::INFINITY, f64::min);
        let mut ops = Vec::new();
        for root in &page.roots {
            let frame = json!({ "x": root.x - left, "y": root.y - top, "width": root.width, "height": root.height });
            ops.push(json!({ "op": "add_root", "kind": root.kind, "name": root.name, "page": page_id, "frame": frame, "node": root.node }));
            ops.push(json!({ "op": "update", "id": root.node["id"], "frame": frame }));
        }
        let report = project.edit(ops, doc::LOCAL);
        frames += report
            .applied
            .iter()
            .filter(|applied| applied.index % 2 == 0)
            .count();
        for error in report.failed.iter().filter(|failed| failed.index % 2 == 0) {
            failed.push(format!(
                "{}: {}",
                page.roots[error.index / 2].name,
                error.error
            ));
        }
    }
    if replace && frames > 0 {
        project.edit(
            previous
                .iter()
                .map(|id| json!({ "op": "delete_page", "id": id }))
                .collect(),
            doc::LOCAL,
        );
    }
    share::schedule(&app, &project_id);
    Ok(FigmaImport {
        pages: imported.pages.len(),
        frames,
        failed,
    })
}

#[tauri::command]
async fn native_edit(app: AppHandle, action: String) -> CommandResult<()> {
    #[cfg(target_os = "macos")]
    app.run_on_main_thread(move || {
        let Some(main) = objc2::MainThreadMarker::new() else {
            return;
        };
        let selector = match action.as_str() {
            "cut" => objc2::sel!(cut:),
            "paste" => objc2::sel!(paste:),
            _ => objc2::sel!(copy:),
        };
        let application = objc2_app_kit::NSApplication::sharedApplication(main);
        unsafe { application.sendAction_to_from(selector, None, None) };
    })
    .map_err(fail)?;
    #[cfg(not(target_os = "macos"))]
    let _ = (app, action);
    Ok(())
}

#[tauri::command(async)]
fn log_error(message: String) {
    log_crash(&message);
}

#[tauri::command(async)]
fn reveal_crash_log() -> CommandResult<()> {
    let dir = data_base().join(IDENTIFIER);
    let path = dir.join("crash.log");
    #[cfg(target_os = "macos")]
    std::process::Command::new("open")
        .arg("-R")
        .arg(&path)
        .status()
        .map_err(fail)?;
    #[cfg(windows)]
    std::process::Command::new("explorer")
        .arg(format!("/select,{}", path.display()))
        .status()
        .map_err(fail)?;
    #[cfg(target_os = "linux")]
    std::process::Command::new("xdg-open")
        .arg(&dir)
        .status()
        .map_err(fail)?;
    let _ = (dir, path);
    Ok(())
}

#[tauri::command]
async fn set_app_icon(app: AppHandle, dark: bool) -> CommandResult<()> {
    let bytes: &'static [u8] = if dark {
        include_bytes!("../icons/icon.png")
    } else {
        include_bytes!("../icons/icon-light.png")
    };
    #[cfg(target_os = "macos")]
    app.run_on_main_thread(move || {
        let Some(main) = objc2::MainThreadMarker::new() else {
            return;
        };
        let data = objc2_foundation::NSData::with_bytes(bytes);
        let image = objc2_app_kit::NSImage::initWithData(
            <objc2_app_kit::NSImage as objc2::AllocAnyThread>::alloc(),
            &data,
        );
        let application = objc2_app_kit::NSApplication::sharedApplication(main);
        unsafe { application.setApplicationIconImage(image.as_deref()) };
    })
    .map_err(fail)?;
    #[cfg(not(target_os = "macos"))]
    if let Some(window) = app.get_webview_window("main") {
        window
            .set_icon(tauri::image::Image::from_bytes(bytes).map_err(fail)?)
            .map_err(fail)?;
    }
    Ok(())
}

#[tauri::command]
async fn brand_extract(app: AppHandle, url: String) -> CommandResult<Value> {
    brand::extract(&app, &url).await.map_err(fail)
}

#[tauri::command]
async fn browser_open(
    app: AppHandle,
    project_id: String,
    page: Option<String>,
    url: String,
    bounds: web::Bounds,
) -> CommandResult<()> {
    web::open(&app, project_id, page, &url, bounds).map_err(fail)
}

#[tauri::command]
async fn browser_bounds(app: AppHandle, bounds: web::Bounds) -> CommandResult<()> {
    web::resize(&app, bounds).map_err(fail)
}

#[tauri::command]
async fn browser_navigate(
    app: AppHandle,
    action: String,
    url: Option<String>,
) -> CommandResult<()> {
    web::navigate(&app, &action, url.as_deref()).map_err(fail)
}

#[tauri::command]
async fn browser_close(app: AppHandle) -> CommandResult<()> {
    web::close(&app);
    Ok(())
}

#[tauri::command]
async fn browser_import(app: AppHandle) -> CommandResult<String> {
    web::import(&app).await.map_err(fail)
}

#[tauri::command]
async fn search_icons(query: String, set: Option<String>) -> CommandResult<Vec<String>> {
    catalog::search_icons(&query, set.as_deref())
        .await
        .map_err(fail)
}

#[tauri::command]
async fn icon_svg(name: String) -> CommandResult<String> {
    catalog::icon_svg(&name).await.map_err(fail)
}

#[tauri::command]
async fn google_fonts(paths: State<'_, Paths>) -> CommandResult<Vec<catalog::Font>> {
    catalog::fonts(&paths.data).await.map_err(fail)
}

#[tauri::command(async)]
fn preview_url(project_id: String, root: String, checkpoint: Option<String>) -> String {
    match checkpoint {
        Some(checkpoint) => preview::url(&project_id, &format!("{root}@{checkpoint}")),
        None => preview::url(&project_id, &root),
    }
}

#[tauri::command]
async fn search_skills(query: String) -> CommandResult<Value> {
    let url = reqwest::Url::parse_with_params("https://skills.sh/api/search", [("q", query)])
        .map_err(fail)?;
    let response: Value = reqwest::get(url)
        .await
        .and_then(|response| response.error_for_status())
        .map_err(fail)?
        .json()
        .await
        .map_err(fail)?;
    Ok(response["skills"].clone())
}

#[tauri::command]
async fn install_skill(
    paths: State<'_, Paths>,
    source: String,
    skill: String,
) -> CommandResult<String> {
    skills::install(&paths, &source, &skill).await.map_err(fail)
}

#[tauri::command(async)]
fn list_design_systems(paths: State<Paths>) -> Vec<systems::DesignSystem> {
    systems::list(&paths.data)
}

#[tauri::command(async)]
fn save_design_system(
    paths: State<Paths>,
    projects: State<Projects>,
    project_id: String,
    name: String,
) -> CommandResult<systems::DesignSystem> {
    let project = projects.get(&paths.data, &project_id).map_err(fail)?;
    systems::save(&paths.data, &project, &project_id, &name).map_err(fail)
}

#[tauri::command(async)]
fn apply_design_system(
    paths: State<Paths>,
    projects: State<Projects>,
    project_id: String,
    id: String,
) -> CommandResult<doc::EditReport> {
    let project = projects.get(&paths.data, &project_id).map_err(fail)?;
    systems::apply(&paths.data, &project, &id).map_err(fail)
}

#[tauri::command(async)]
fn preview_design_system(paths: State<Paths>, id: String) -> CommandResult<String> {
    systems::preview(&paths.data, &id).map_err(fail)
}

#[tauri::command(async)]
fn delete_design_system(paths: State<Paths>, id: String) -> CommandResult<()> {
    systems::remove(&paths.data, &id).map_err(fail)
}

#[tauri::command(async)]
fn list_mcp_servers(settings: State<SettingsState>) -> Vec<agent::servers::Listed> {
    agent::servers::list(&settings.lock().expect("settings poisoned"))
}

#[tauri::command(async)]
fn add_mcp_server(
    paths: State<Paths>,
    settings: State<SettingsState>,
    name: String,
    target: String,
    values: String,
) -> CommandResult<Settings> {
    let name = name.trim().to_string();
    if !agent::servers::valid_name(&name) {
        return Err(fail(anyhow::anyhow!(
            "Use letters, numbers, - and _ for the name, other than canvas or esquo"
        )));
    }
    let mut next = settings.lock().expect("settings poisoned").clone();
    if agent::servers::list(&next)
        .iter()
        .any(|listed| listed.name == name)
    {
        return Err(fail(anyhow::anyhow!(
            "A server named {name} already exists"
        )));
    }
    let target = target.trim();
    let pairs: std::collections::BTreeMap<String, String> = values
        .lines()
        .filter_map(|line| line.split_once('=').or_else(|| line.split_once(':')))
        .map(|(key, value)| (key.trim().to_string(), value.trim().to_string()))
        .filter(|(key, _)| !key.is_empty())
        .collect();
    let server = match target.starts_with("http://") || target.starts_with("https://") {
        true => agent::servers::Server {
            name: name.clone(),
            url: Some(target.to_string()),
            headers: pairs,
            ..Default::default()
        },
        false => {
            let mut words = shlex::split(target)
                .filter(|words| !words.is_empty())
                .ok_or_else(|| fail(anyhow::anyhow!("Enter a command or an http(s) URL")))?
                .into_iter();
            agent::servers::Server {
                name: name.clone(),
                command: words.next(),
                args: words.collect(),
                env: pairs,
                ..Default::default()
            }
        }
    };
    next.mcp_servers.push(server);
    next.mcp_enabled.push(name);
    write_json(&paths.data.join("settings.json"), &next).map_err(fail)?;
    *settings.lock().expect("settings poisoned") = next.clone();
    Ok(next)
}

#[tauri::command(async)]
fn remove_mcp_server(
    paths: State<Paths>,
    settings: State<SettingsState>,
    name: String,
) -> CommandResult<Settings> {
    let mut next = settings.lock().expect("settings poisoned").clone();
    next.mcp_servers.retain(|server| server.name != name);
    next.mcp_enabled.retain(|enabled| *enabled != name);
    write_json(&paths.data.join("settings.json"), &next).map_err(fail)?;
    *settings.lock().expect("settings poisoned") = next.clone();
    Ok(next)
}

#[tauri::command(async)]
fn paste_frames(
    app: AppHandle,
    paths: State<Paths>,
    projects: State<Projects>,
    source_id: String,
    ids: Vec<String>,
    project_id: String,
    page: String,
    at: Option<(f64, f64)>,
) -> CommandResult<Vec<String>> {
    let source = projects.get(&paths.data, &source_id).map_err(fail)?;
    let project = projects.get(&paths.data, &project_id).map_err(fail)?;
    let mut ops: Vec<Value> = Vec::new();
    if source_id != project_id {
        let missing: Vec<String> = source
            .document
            .components_used(&ids)
            .into_iter()
            .filter(|id| !project.document.has_node(id))
            .collect();
        ops.extend(source.document.copy_ops(&missing, false));
    }
    let components = ops.len();
    ops.extend(source.document.copy_ops(&ids, true));
    if ops.len() == components {
        return Err("Select frames to copy first".to_string());
    }
    let mut previous: Option<String> = None;
    for (index, op) in ops.iter_mut().enumerate() {
        op["page"] = Value::String(page.clone());
        if let Some(previous) = previous.filter(|_| index != components) {
            op["beside"] = Value::String(previous);
        }
        previous = op["node"]["id"].as_str().map(str::to_string);
    }
    let roots: Vec<Option<String>> = ops
        .iter()
        .map(|op| op["node"]["id"].as_str().map(str::to_string))
        .collect();
    if let Some((x, y)) = at {
        let frames: Vec<(String, Value)> = ops[components..]
            .iter()
            .filter_map(|op| Some((op["node"]["id"].as_str()?.to_string(), op["frame"].clone())))
            .filter(|(_, frame)| frame.is_object())
            .collect();
        let edge = |key: &str, size: &str, end: bool| {
            frames
                .iter()
                .map(|(_, frame)| {
                    let start = frame[key].as_f64().unwrap_or_default();
                    match end {
                        true => start + frame[size].as_f64().unwrap_or_default(),
                        false => start,
                    }
                })
                .fold(if end { f64::MIN } else { f64::MAX }, |a, b| {
                    if end { a.max(b) } else { a.min(b) }
                })
        };
        let (left, top) = (edge("x", "width", false), edge("y", "height", false));
        let (right, bottom) = (edge("x", "width", true), edge("y", "height", true));
        for (id, frame) in frames {
            let mut moved = frame.clone();
            moved["x"] = json!(
                (x - (right - left) / 2.0 + frame["x"].as_f64().unwrap_or_default() - left).round()
            );
            moved["y"] = json!(
                (y - (bottom - top) / 2.0 + frame["y"].as_f64().unwrap_or_default() - top).round()
            );
            ops.push(json!({ "op": "update", "id": id, "frame": moved }));
        }
    }
    let report = project.edit(ops, doc::LOCAL);
    let pasted: Vec<String> = report
        .applied
        .iter()
        .filter(|applied| applied.index >= components)
        .filter_map(|applied| roots.get(applied.index).cloned().flatten())
        .collect();
    if let (true, Some(failed)) = (pasted.is_empty(), report.failed.first()) {
        return Err(failed.error.clone());
    }
    share::schedule(&app, &project_id);
    Ok(pasted)
}

#[tauri::command(async)]
fn apply_ops(
    app: AppHandle,
    paths: State<Paths>,
    projects: State<Projects>,
    project_id: String,
    ops: Vec<Value>,
) -> CommandResult<doc::EditReport> {
    let project = projects.get(&paths.data, &project_id).map_err(fail)?;
    let edits: Vec<(usize, String, String)> = ops
        .iter()
        .enumerate()
        .filter(|(_, op)| op["op"] == "update")
        .filter_map(|(index, op)| {
            Some((
                index,
                op["id"].as_str()?.to_string(),
                op["class"].as_str()?.to_string(),
            ))
        })
        .filter_map(|(index, id, class)| {
            Some((index, project.document.class(&id)?, class))
                .filter(|(_, before, after)| before != after)
                .map(|(index, before, _)| (index, id, before))
        })
        .collect();
    let report = project.edit(ops, doc::LOCAL);
    share::schedule(&app, &project_id);
    for (index, id, before) in edits {
        if !report.applied.iter().any(|applied| applied.index == index) {
            continue;
        }
        let after = project.document.class(&id).unwrap_or_default();
        let signal = Signal {
            id: uuid::Uuid::new_v4().to_string(),
            project: project_id.clone(),
            node: id.clone(),
            verdict: Verdict::Edit,
            reason: format!("The user changed the classes from `{before}` to `{after}`"),
            html: project.document.html(&id, false).unwrap_or_default(),
            created: now(),
            distilled: false,
        };
        memory::add_signal(&paths, signal).map_err(fail)?;
    }
    Ok(report)
}

#[tauri::command(async)]
fn undo(
    app: AppHandle,
    paths: State<Paths>,
    projects: State<Projects>,
    project_id: String,
    redo: bool,
) -> CommandResult<bool> {
    let changed = projects
        .get(&paths.data, &project_id)
        .map_err(fail)?
        .undo(redo);
    share::schedule(&app, &project_id);
    Ok(changed)
}

#[tauri::command(async)]
fn export_code(
    paths: State<Paths>,
    projects: State<Projects>,
    project_id: String,
    root: String,
    format: doc::code::Format,
    folder: Option<PathBuf>,
) -> CommandResult<Value> {
    let project = projects.get(&paths.data, &project_id).map_err(fail)?;
    let files = project
        .document
        .code(&root, format, folder.is_some())
        .map_err(fail)?;
    let Some(folder) = folder else {
        return Ok(json!({ "dir": null, "files": files }));
    };
    let name = files[0]
        .path
        .rsplit_once('.')
        .map_or(files[0].path.as_str(), |(stem, _)| stem);
    let dir = (1..)
        .map(|n| match n {
            1 => folder.join(name),
            n => folder.join(format!("{name} {n}")),
        })
        .find(|dir| !dir.exists())
        .ok_or("No free folder name")?;
    std::fs::create_dir_all(&dir).map_err(fail)?;
    for file in &files {
        std::fs::write(dir.join(&file.path), &file.content).map_err(fail)?;
    }
    let markup: String = files.iter().map(|file| file.content.as_str()).collect();
    for asset in preview::assets(&markup) {
        if asset.contains("..") {
            continue;
        }
        let target = dir.join(&asset);
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent).map_err(fail)?;
        }
        let _ = std::fs::copy(project.dir.join(&asset), target);
    }
    Ok(json!({ "dir": dir, "files": files }))
}

#[tauri::command(async)]
fn link_status(
    paths: State<Paths>,
    projects: State<Projects>,
    project_id: String,
) -> CommandResult<Option<Value>> {
    let project = projects.get(&paths.data, &project_id).map_err(fail)?;
    Ok(link::status(&project.dir, &project.document))
}

#[tauri::command(async)]
fn link_codebase(
    paths: State<Paths>,
    project_id: String,
    path: Option<PathBuf>,
) -> CommandResult<()> {
    let dir = Projects::dir(&paths.data, &project_id).map_err(fail)?;
    match path {
        Some(path) => link::connect(&dir, path.canonicalize().map_err(fail)?).map_err(fail),
        None => link::disconnect(&dir).map_err(fail),
    }
}

#[tauri::command(async)]
fn link_diff(
    paths: State<Paths>,
    project_id: String,
    root: String,
    path: String,
) -> CommandResult<Value> {
    let dir = Projects::dir(&paths.data, &project_id).map_err(fail)?;
    link::diff(&dir, &root, &path).map_err(fail)
}

#[tauri::command(async)]
fn link_mark(
    paths: State<Paths>,
    projects: State<Projects>,
    project_id: String,
    roots: Vec<String>,
) -> CommandResult<()> {
    let project = projects.get(&paths.data, &project_id).map_err(fail)?;
    link::mark(&project.dir, &project.document, &roots).map_err(fail)
}

#[tauri::command(async)]
fn list_comments(paths: State<Paths>, project_id: String) -> CommandResult<Value> {
    let dir = Projects::dir(&paths.data, &project_id).map_err(fail)?;
    Ok(read_json(&dir.join("comments.json")).unwrap_or_else(|| json!([])))
}

#[tauri::command(async)]
fn save_comments(paths: State<Paths>, project_id: String, comments: Value) -> CommandResult<()> {
    let dir = Projects::dir(&paths.data, &project_id).map_err(fail)?;
    write_json(&dir.join("comments.json"), &comments).map_err(fail)
}

#[tauri::command(async)]
fn create_checkpoint(
    paths: State<Paths>,
    projects: State<Projects>,
    project_id: String,
    id: String,
    label: String,
) -> CommandResult<()> {
    projects
        .get(&paths.data, &project_id)
        .and_then(|project| project.checkpoint(&id, &label))
        .map_err(fail)
}

#[tauri::command(async)]
fn list_checkpoints(
    paths: State<Paths>,
    projects: State<Projects>,
    project_id: String,
) -> CommandResult<Vec<doc::store::Checkpoint>> {
    Ok(projects
        .get(&paths.data, &project_id)
        .map_err(fail)?
        .checkpoints())
}

#[tauri::command(async)]
fn frame_versions(
    paths: State<Paths>,
    projects: State<Projects>,
    project_id: String,
    root: String,
) -> CommandResult<Vec<doc::store::Checkpoint>> {
    Ok(projects
        .get(&paths.data, &project_id)
        .map_err(fail)?
        .versions(&root))
}

#[tauri::command(async)]
fn restore_checkpoint(
    app: AppHandle,
    paths: State<Paths>,
    projects: State<Projects>,
    project_id: String,
    id: String,
    root: Option<String>,
) -> CommandResult<Vec<String>> {
    let restored = projects
        .get(&paths.data, &project_id)
        .and_then(|project| project.restore(&id, root.as_deref()))
        .map_err(fail)?;
    share::schedule(&app, &project_id);
    Ok(restored)
}

#[tauri::command]
async fn agent_send(
    app: AppHandle,
    request: TurnRequest,
    events: Channel<AgentEvent>,
) -> CommandResult<()> {
    app.state::<Agent>()
        .send(&app, request, events)
        .await
        .map_err(fail)
}

#[tauri::command(async)]
fn agent_cancel(agent: State<Agent>, session_id: String) {
    agent.cancel(&session_id);
}

#[tauri::command(async)]
fn agent_steer(agent: State<Agent>, session_id: String, text: String) -> CommandResult<()> {
    agent.steer(&session_id, text).map_err(fail)
}

#[tauri::command(async)]
fn list_skills(paths: State<Paths>, settings: State<SettingsState>) -> Vec<skills::Skill> {
    skills::list(
        &paths,
        &settings.lock().expect("settings poisoned").disabled_skills,
    )
}

#[tauri::command(async)]
fn skill_source(paths: State<Paths>, name: String) -> CommandResult<String> {
    skills::source(&paths, &name).map_err(fail)
}

#[tauri::command(async)]
fn save_skill(paths: State<Paths>, name: String, content: String) -> CommandResult<()> {
    skills::save(&paths, &name, &content).map_err(fail)
}

#[tauri::command(async)]
fn remove_skill(paths: State<Paths>, name: String) -> CommandResult<()> {
    skills::remove(&paths, &name).map_err(fail)
}

#[tauri::command(async)]
fn set_skill_enabled(
    paths: State<Paths>,
    settings: State<SettingsState>,
    name: String,
    enabled: bool,
) -> CommandResult<()> {
    let mut settings = settings.lock().expect("settings poisoned");
    settings.disabled_skills.retain(|skill| skill != &name);
    if !enabled {
        settings.disabled_skills.push(name);
    }
    write_json(&paths.data.join("settings.json"), &*settings).map_err(fail)
}

#[tauri::command(async)]
fn list_memories(paths: State<Paths>, project_id: Option<String>) -> Vec<Memory> {
    memory::list(&paths, project_id.as_deref())
}

#[tauri::command(async)]
fn save_memory(
    paths: State<Paths>,
    project_id: Option<String>,
    memory: Memory,
) -> CommandResult<Memory> {
    match memory.id.is_empty() {
        true => memory::create(
            &paths,
            project_id.as_deref(),
            memory.scope,
            memory.front,
            memory.body,
        )
        .map_err(fail),
        false => memory::save(&paths, project_id.as_deref(), &memory)
            .map(|_| memory)
            .map_err(fail),
    }
}

#[tauri::command(async)]
fn remove_memory(
    paths: State<Paths>,
    project_id: Option<String>,
    scope: Scope,
    id: String,
) -> CommandResult<()> {
    memory::remove(&paths, project_id.as_deref(), scope, &id).map_err(fail)
}

#[tauri::command(async)]
fn list_references(paths: State<Paths>) -> Vec<Reference> {
    memory::references(&paths)
}

#[tauri::command(async)]
fn allow_preview(app: AppHandle, paths: Vec<PathBuf>) {
    for path in paths
        .iter()
        .filter(|path| agent::IMAGE_TYPES.contains(&agent::extension(path).as_str()))
    {
        let _ = app.asset_protocol_scope().allow_file(path);
    }
}

#[tauri::command(async)]
fn add_reference_files(
    paths: State<Paths>,
    files: Vec<PathBuf>,
    note: String,
    scope: Scope,
    project_id: Option<String>,
) -> CommandResult<Reference> {
    let mut loaded = Vec::new();
    for path in files {
        let name = path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or_default()
            .to_string();
        loaded.push((name, std::fs::read(&path).map_err(fail)?));
    }
    memory::add_reference(
        &paths,
        loaded,
        note,
        scope,
        project_id.filter(|_| scope == Scope::Project),
    )
    .map_err(fail)
}

#[tauri::command(async)]
fn add_reference_node(
    paths: State<Paths>,
    projects: State<Projects>,
    project_id: String,
    node_id: String,
    note: String,
) -> CommandResult<Reference> {
    let html = projects
        .get(&paths.data, &project_id)
        .and_then(|project| project.document.html(&node_id, false))
        .map_err(fail)?;
    memory::add_reference(
        &paths,
        vec![("canvas.html".to_string(), html.into_bytes())],
        note,
        Scope::Project,
        Some(project_id),
    )
    .map_err(fail)
}

#[tauri::command(async)]
fn remove_reference(paths: State<Paths>, id: String) -> CommandResult<()> {
    memory::remove_reference(&paths, &id).map_err(fail)
}

#[tauri::command(async)]
fn add_signal(
    paths: State<Paths>,
    projects: State<Projects>,
    project_id: String,
    node_id: String,
    verdict: Verdict,
    reason: String,
) -> CommandResult<()> {
    let html = projects
        .get(&paths.data, &project_id)
        .and_then(|project| project.document.html(&node_id, false))
        .map_err(fail)?;
    let signal = Signal {
        id: uuid::Uuid::new_v4().to_string(),
        project: project_id,
        node: node_id,
        verdict,
        reason,
        html,
        created: now(),
        distilled: false,
    };
    memory::add_signal(&paths, signal).map_err(fail)
}

#[tauri::command(async)]
fn list_signals(paths: State<Paths>) -> Vec<Signal> {
    memory::signals(&paths)
}

#[tauri::command(async)]
fn get_settings(settings: State<SettingsState>) -> Settings {
    settings.lock().expect("settings poisoned").clone()
}

#[tauri::command(async)]
fn save_settings(
    paths: State<Paths>,
    settings: State<SettingsState>,
    next: Settings,
) -> CommandResult<()> {
    write_json(&paths.data.join("settings.json"), &next).map_err(fail)?;
    *settings.lock().expect("settings poisoned") = next;
    Ok(())
}

#[tauri::command(async)]
fn set_secret(name: String, value: String) -> CommandResult<()> {
    let entry = keyring::Entry::new(KEYRING, &name).map_err(fail)?;
    if let Ok(old) = keyring::Entry::new(OLD_KEYRING, &name) {
        let _ = old.delete_credential();
    }
    match value.trim().is_empty() {
        true => entry.delete_credential().or_else(|error| match error {
            keyring::Error::NoEntry => Ok(()),
            error => Err(error),
        }),
        false => entry.set_password(value.trim()),
    }
    .map_err(fail)
}

#[tauri::command(async)]
fn has_secret(name: String) -> CommandResult<bool> {
    secret(&name).map(|value| value.is_some()).map_err(fail)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    migrate_identifier();
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        log_crash(&format!(
            "panic: {info}\n{}",
            std::backtrace::Backtrace::force_capture()
        ));
        default_hook(info);
    }));
    let builder = tauri::Builder::default().runtime(tauri_runtime_cef::Cef::default());
    #[cfg(any(windows, target_os = "linux"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
    }));
    builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(web::plugin())
        .plugin(brand::plugin())
        .manage(brand::Brand::default())
        .manage(Projects::default())
        .manage(Agent::default())
        .manage(PendingOpen::default())
        .manage(Captures::default())
        .manage(web::Browser::default())
        .manage(window::Saved::default())
        .register_asynchronous_uri_scheme_protocol("thumb", |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            tauri::async_runtime::spawn(async move {
                responder.respond(thumb::respond(app, request).await)
            });
        })
        .on_window_event(|window, event| {
            if matches!(
                event,
                tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_)
            ) {
                window::track(window);
            }
        })
        .setup(|app| {
            window::restore(app.handle());
            #[cfg(all(debug_assertions, windows))]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                app.deep_link().register_all()?;
            }
            #[cfg(target_os = "macos")]
            {
                use tauri::menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder};
                let handle = app.handle();
                let french =
                    read_json::<Settings>(&app.path().app_data_dir()?.join("settings.json"))
                        .and_then(|settings| settings.language)
                        .or_else(sys_locale::get_locale)
                        .is_some_and(|language| language.starts_with("fr"));
                let label = |english: &'static str, translated: &'static str| match french {
                    true => translated,
                    false => english,
                };
                let undo = MenuItemBuilder::with_id("undo", label("Undo", "Annuler"))
                    .accelerator("CmdOrCtrl+Z")
                    .build(handle)?;
                let redo = MenuItemBuilder::with_id("redo", label("Redo", "Rétablir"))
                    .accelerator("CmdOrCtrl+Shift+Z")
                    .build(handle)?;
                let about = SubmenuBuilder::new(handle, "Esquo")
                    .about_with_text(label("About Esquo", "À propos d’Esquo"), None)
                    .separator()
                    .services_with_text(label("Services", "Services"))
                    .separator()
                    .hide_with_text(label("Hide Esquo", "Masquer Esquo"))
                    .hide_others_with_text(label("Hide Others", "Masquer les autres"))
                    .show_all_with_text(label("Show All", "Tout afficher"))
                    .separator()
                    .quit_with_text(label("Quit Esquo", "Quitter Esquo"))
                    .build()?;
                let cut = MenuItemBuilder::with_id("cut", label("Cut", "Couper"))
                    .accelerator("CmdOrCtrl+X")
                    .build(handle)?;
                let copy = MenuItemBuilder::with_id("copy", label("Copy", "Copier"))
                    .accelerator("CmdOrCtrl+C")
                    .build(handle)?;
                let paste = MenuItemBuilder::with_id("paste", label("Paste", "Coller"))
                    .accelerator("CmdOrCtrl+V")
                    .build(handle)?;
                let edit = SubmenuBuilder::new(handle, label("Edit", "Édition"))
                    .item(&undo)
                    .item(&redo)
                    .separator()
                    .item(&cut)
                    .item(&copy)
                    .item(&paste)
                    .select_all_with_text(label("Select All", "Tout sélectionner"))
                    .build()?;
                let view = SubmenuBuilder::new(handle, label("View", "Présentation"))
                    .fullscreen_with_text(label("Enter Full Screen", "Passer en plein écran"))
                    .build()?;
                let close =
                    MenuItemBuilder::with_id("close", label("Close Tab", "Fermer l’onglet"))
                        .accelerator("CmdOrCtrl+W")
                        .build(handle)?;
                let window = SubmenuBuilder::new(handle, label("Window", "Fenêtre"))
                    .minimize_with_text(label("Minimize", "Placer dans le Dock"))
                    .maximize_with_text(label("Zoom", "Réduire/agrandir"))
                    .separator()
                    .item(&close)
                    .build()?;
                app.set_menu(
                    MenuBuilder::new(handle)
                        .items(&[&about, &edit, &view, &window])
                        .build()?,
                )?;
                app.on_menu_event(|app, event| match event.id().as_ref() {
                    "undo" => {
                        let _ = tauri::Emitter::emit(app, "menu-undo", false);
                    }
                    "redo" => {
                        let _ = tauri::Emitter::emit(app, "menu-undo", true);
                    }
                    "close" => {
                        let _ = tauri::Emitter::emit(app, "menu-close", ());
                    }
                    action @ ("cut" | "copy" | "paste") => {
                        let _ = tauri::Emitter::emit(app, "menu-edit", action);
                    }
                    _ => {}
                });
            }
            let data = app.path().app_data_dir()?;
            let bundled = match cfg!(debug_assertions) {
                true => PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(".."),
                false => app.path().resource_dir()?,
            };
            let mut settings: Settings = read_json(&data.join("settings.json")).unwrap_or_default();
            if settings.name.trim().is_empty() {
                const ADJECTIVES: [&str; 12] = [
                    "Swift", "Calm", "Bright", "Brave", "Clever", "Quiet", "Lucky", "Sunny",
                    "Bold", "Gentle", "Witty", "Merry",
                ];
                const ANIMALS: [&str; 12] = [
                    "Otter", "Falcon", "Panda", "Fox", "Heron", "Lynx", "Koala", "Badger",
                    "Dolphin", "Owl", "Tiger", "Puffin",
                ];
                let bytes = uuid::Uuid::new_v4().into_bytes();
                settings.name = format!(
                    "{} {}",
                    ADJECTIVES[bytes[0] as usize % 12],
                    ANIMALS[bytes[1] as usize % 12]
                );
                let _ = write_json(&data.join("settings.json"), &settings);
            }
            app.manage(Paths { data, bundled });
            app.manage(Mutex::new(settings));
            let listener = mcp::server::bind()?;
            mcp::external::publish(&app.state::<Paths>().data, mcp::server::address())?;
            tauri::async_runtime::spawn(mcp::server::listen(app.handle().clone(), listener));
            let previews = preview::bind()?;
            tauri::async_runtime::spawn(preview::listen(app.handle().clone(), previews));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            collab_state,
            start_collab,
            join_collab,
            leave_collab,
            collab_presence,
            list_design_systems,
            save_design_system,
            apply_design_system,
            delete_design_system,
            list_mcp_servers,
            add_mcp_server,
            remove_mcp_server,
            preview_design_system,
            capture_done,
            executable,
            git::git_branches,
            git::git_switch,
            connect_agent,
            report_height,
            paste_frames,
            write_export,
            list_projects,
            default_location,
            create_project,
            import_project,
            pending_open,
            reveal_project,
            open_preview,
            publish_share,
            unpublish_share,
            share_state,
            set_share_live,
            open_project,
            data_dir,
            rename_project,
            move_project,
            agent_models,
            list_chats,
            load_chat,
            save_chat,
            delete_chat,
            set_project_icon,
            delete_project,
            attach_path,
            attach_bytes,
            paste_asset,
            edit_image,
            vectorize_image,
            search_icons,
            import_figma,
            browser_open,
            browser_bounds,
            browser_navigate,
            browser_close,
            browser_import,
            icon_svg,
            google_fonts,
            preview_url,
            phone_preview,
            qr_code,
            image_data,
            thumb::thumb_atlas,
            search_skills,
            install_skill,
            apply_ops,
            undo,
            export_code,
            list_comments,
            link_status,
            link_diff,
            link_codebase,
            link_mark,
            save_comments,
            create_checkpoint,
            list_checkpoints,
            frame_versions,
            restore_checkpoint,
            agent_send,
            agent_cancel,
            agent_steer,
            provider_status,
            brand_extract,
            native_edit,
            set_app_icon,
            log_error,
            reveal_crash_log,
            voice::voice_available,
            voice::voice_start,
            voice::voice_stop,
            list_skills,
            skill_source,
            save_skill,
            remove_skill,
            set_skill_enabled,
            list_memories,
            save_memory,
            remove_memory,
            list_references,
            add_reference_files,
            allow_preview,
            add_reference_node,
            remove_reference,
            add_signal,
            list_signals,
            get_settings,
            save_settings,
            set_secret,
            has_secret,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                window::save(app);
            }
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = event {
                use tauri::Emitter;
                let data = app.state::<Paths>().data.clone();
                for url in urls {
                    let Ok(path) = url.to_file_path() else {
                        continue;
                    };
                    let Ok(meta) = Projects::import(&data, &path) else {
                        continue;
                    };
                    allow_assets(app, &meta);
                    *app.state::<PendingOpen>().lock().expect("pending poisoned") =
                        Some(meta.clone());
                    let _ = app.emit("open-project", meta);
                }
            }
        });
}
