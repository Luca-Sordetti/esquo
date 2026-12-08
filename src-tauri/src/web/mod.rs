use std::collections::HashMap;
use std::hash::{Hash, Hasher};
use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;

use anyhow::{Result, anyhow, bail};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::plugin::{Builder, TauriPlugin};
use tauri::webview::PageLoadEvent;
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Webview, WebviewBuilder, WebviewUrl,
};
use tokio::sync::oneshot;

use crate::doc::store::Projects;
use crate::{Paths, catalog, doc, share};

const SCRIPT: &str = include_str!("capture.js");
const MAX_IMAGES: usize = 300;

#[derive(Default)]
pub struct Browser(Mutex<Option<Session>>);

struct Session {
    label: String,
    project: String,
    page: Option<String>,
    bounds: Bounds,
    step: Option<oneshot::Sender<Result<(), String>>>,
    done: Option<oneshot::Sender<Result<String, String>>>,
}

#[derive(Clone, Copy, Deserialize)]
pub struct Bounds {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

#[derive(Clone, Serialize)]
struct PageEvent {
    url: String,
    loading: bool,
}

#[derive(Deserialize)]
struct Payload {
    title: String,
    url: String,
    width: f64,
    node: Value,
    images: Vec<String>,
    fonts: Vec<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Imported {
    project: String,
    root: String,
    name: String,
}

pub fn plugin() -> TauriPlugin<tauri::DynRuntime> {
    Builder::new("url-import")
        .invoke_handler(tauri::generate_handler![step, capture])
        .build()
}

pub fn parse(url: &str) -> Result<tauri::Url> {
    let url = url.trim();
    let url: tauri::Url = match url.contains("://") {
        true => url.parse()?,
        false => format!("https://{url}").parse()?,
    };
    if !matches!(url.scheme(), "http" | "https") {
        bail!("Only http and https pages can be imported");
    }
    Ok(url)
}

fn webview(app: &AppHandle) -> Result<Webview> {
    let label = app
        .state::<Browser>()
        .0
        .lock()
        .expect("browser poisoned")
        .as_ref()
        .map(|session| session.label.clone());
    label
        .and_then(|label| app.get_webview(&label))
        .ok_or_else(|| anyhow!("The import browser is closed"))
}

fn place(webview: &Webview, bounds: Bounds) -> Result<()> {
    webview.set_bounds(tauri::Rect {
        position: LogicalPosition::new(bounds.x, bounds.y).into(),
        size: LogicalSize::new(bounds.width, bounds.height).into(),
    })?;
    Ok(())
}

pub fn open(
    app: &AppHandle,
    project: String,
    page: Option<String>,
    url: &str,
    bounds: Bounds,
) -> Result<()> {
    let url = parse(url)?;
    close(app);
    let window = app
        .get_window("main")
        .ok_or_else(|| anyhow!("The main window is missing"))?;
    let label = format!(
        "import-{}",
        &uuid::Uuid::new_v4().simple().to_string()[..12]
    );
    let handle = app.clone();
    let builder = WebviewBuilder::new(&label, WebviewUrl::External(url))
        .initialization_script(SCRIPT)
        .on_page_load(move |_, payload| {
            let _ = handle.emit_to(
                "main",
                "browser-page",
                PageEvent {
                    url: payload.url().to_string(),
                    loading: matches!(payload.event(), PageLoadEvent::Started),
                },
            );
        });
    window.add_child(
        builder
            .position(LogicalPosition::new(bounds.x, bounds.y))
            .size(LogicalSize::new(bounds.width, bounds.height)),
    )?;
    *app.state::<Browser>().0.lock().expect("browser poisoned") = Some(Session {
        label,
        project,
        page,
        bounds,
        step: None,
        done: None,
    });
    Ok(())
}

pub fn close(app: &AppHandle) {
    let session = app
        .state::<Browser>()
        .0
        .lock()
        .expect("browser poisoned")
        .take();
    if let Some(webview) = session.and_then(|session| app.get_webview(&session.label)) {
        let _ = webview.close();
    }
}

pub fn resize(app: &AppHandle, bounds: Bounds) -> Result<()> {
    let webview = webview(app)?;
    if let Some(session) = app
        .state::<Browser>()
        .0
        .lock()
        .expect("browser poisoned")
        .as_mut()
    {
        session.bounds = bounds;
        if session.step.is_some() || session.done.is_some() {
            return Ok(());
        }
    }
    place(&webview, bounds)
}

pub fn navigate(app: &AppHandle, action: &str, url: Option<&str>) -> Result<()> {
    let webview = webview(app)?;
    match (action, url) {
        ("go", Some(url)) => webview.navigate(parse(url)?)?,
        ("back", _) => webview.eval("history.back()")?,
        ("forward", _) => webview.eval("history.forward()")?,
        _ => webview.reload()?,
    }
    Ok(())
}

async fn phase(
    app: &AppHandle,
    webview: &Webview,
    bounds: Bounds,
    label: &str,
    seconds: u64,
) -> Result<()> {
    let (sender, receiver) = oneshot::channel();
    if let Some(session) = app
        .state::<Browser>()
        .0
        .lock()
        .expect("browser poisoned")
        .as_mut()
    {
        session.step = Some(sender);
    }
    place(webview, bounds)?;
    webview.eval(format!(
        "window.__esquo ? window.__esquo.measure({label:?}) : window.__TAURI_INTERNALS__.invoke(\"plugin:url-import|step\", {{ error: \"The page is still loading\" }})"
    ))?;
    match tokio::time::timeout(Duration::from_secs(seconds), receiver).await {
        Ok(Ok(Ok(()))) => Ok(()),
        Ok(Ok(Err(error))) => bail!(error),
        _ => bail!("The page did not respond"),
    }
}

pub async fn import(app: &AppHandle) -> Result<String> {
    let webview = webview(app)?;
    let bounds = {
        let browser = app.state::<Browser>();
        let session = browser.0.lock().expect("browser poisoned");
        let session = session
            .as_ref()
            .ok_or_else(|| anyhow!("The import browser is closed"))?;
        if session.step.is_some() || session.done.is_some() {
            bail!("An import is already running");
        }
        session.bounds
    };
    let right = bounds.x + bounds.width;
    let viewport = |width: f64, height: f64| Bounds {
        x: right - width,
        y: bounds.y,
        width,
        height,
    };
    let result = async {
        phase(app, &webview, viewport(1440.0, 900.0), "desktop", 120).await?;
        phase(app, &webview, viewport(390.0, 844.0), "mobile", 60).await?;
        let (sender, receiver) = oneshot::channel();
        if let Some(session) = app
            .state::<Browser>()
            .0
            .lock()
            .expect("browser poisoned")
            .as_mut()
        {
            session.done = Some(sender);
        }
        place(&webview, bounds)?;
        webview.eval("window.__esquo.finish()")?;
        match tokio::time::timeout(Duration::from_secs(120), receiver).await {
            Ok(Ok(Ok(name))) => Ok(name),
            Ok(Ok(Err(error))) => bail!(error),
            _ => bail!("The page did not respond"),
        }
    }
    .await;
    if let Some(session) = app
        .state::<Browser>()
        .0
        .lock()
        .expect("browser poisoned")
        .as_mut()
    {
        session.step = None;
        session.done = None;
        let _ = place(&webview, session.bounds);
    }
    result
}

async fn download(urls: Vec<String>, dir: &Path, folder: &str) -> HashMap<String, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .user_agent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15")
        .build()
        .unwrap_or_default();
    let _ = std::fs::create_dir_all(dir.join(folder));
    let mut saved = HashMap::new();
    for chunk in urls.chunks(8) {
        let mut tasks = tokio::task::JoinSet::new();
        for url in chunk.iter().cloned() {
            let client = client.clone();
            tasks.spawn(async move {
                if let Some(data) = url.strip_prefix("data:image/png;base64,") {
                    use base64::Engine;
                    let bytes = base64::engine::general_purpose::STANDARD
                        .decode(data)
                        .ok()?;
                    return Some((url, "png", bytes.into()));
                }
                let response = client
                    .get(&url)
                    .send()
                    .await
                    .ok()?
                    .error_for_status()
                    .ok()?;
                let kind = response
                    .headers()
                    .get(reqwest::header::CONTENT_TYPE)
                    .and_then(|value| value.to_str().ok())
                    .unwrap_or_default()
                    .to_ascii_lowercase();
                let extension = match kind.split(';').next().unwrap_or_default().trim() {
                    "image/png" => "png",
                    "image/jpeg" | "image/jpg" => "jpg",
                    "image/gif" => "gif",
                    "image/webp" => "webp",
                    "image/avif" => "avif",
                    "image/svg+xml" => "svg",
                    _ => return None,
                };
                let bytes = response.bytes().await.ok()?;
                Some((url, extension, bytes))
            });
        }
        while let Some(Ok(Some((url, extension, bytes)))) = tasks.join_next().await {
            let mut hasher = std::collections::hash_map::DefaultHasher::new();
            url.hash(&mut hasher);
            let path = format!("{folder}/{:016x}.{extension}", hasher.finish());
            if std::fs::write(dir.join(&path), bytes).is_ok() {
                saved.insert(url, path);
            }
        }
    }
    saved
}

fn relink(node: &mut Value, saved: &HashMap<String, String>) {
    if let Some(attrs) = node.get_mut("attrs").and_then(Value::as_object_mut) {
        for key in ["src", "poster"] {
            if let Some(local) = attrs
                .get(key)
                .and_then(Value::as_str)
                .and_then(|url| saved.get(url))
            {
                attrs.insert(key.to_string(), json!(local));
            }
        }
    }
    if let Some(background) = node
        .get_mut("style")
        .and_then(|style| style.get_mut("background-image"))
        && let Some(value) = background.as_str()
    {
        let mut value = value.to_string();
        for (url, local) in saved {
            value = value.replace(&format!("url(\"{url}\")"), &format!("url(\"{local}\")"));
        }
        *background = json!(value);
    }
    if let Some(children) = node.get_mut("children").and_then(Value::as_array_mut) {
        for child in children {
            relink(child, saved);
        }
    }
}

#[tauri::command]
fn step(app: AppHandle, webview: Webview, error: Option<String>) {
    if let Some(session) = app
        .state::<Browser>()
        .0
        .lock()
        .expect("browser poisoned")
        .as_mut()
        && session.label == webview.label()
        && let Some(sender) = session.step.take()
    {
        let _ = sender.send(error.map_or(Ok(()), Err));
    }
}

#[tauri::command]
async fn capture(app: AppHandle, webview: Webview, payload: Payload) -> Result<(), String> {
    let result = save(&app, webview.label(), payload).await;
    if let Some(session) = app
        .state::<Browser>()
        .0
        .lock()
        .expect("browser poisoned")
        .as_mut()
        && session.label == webview.label()
        && let Some(sender) = session.done.take()
    {
        let _ = sender.send(result.clone());
    }
    result.map(|_| ())
}

async fn save(app: &AppHandle, label: &str, payload: Payload) -> Result<String, String> {
    let (project_id, page) = {
        let browser = app.state::<Browser>();
        let session = browser.0.lock().expect("browser poisoned");
        let session = session
            .as_ref()
            .filter(|session| session.label == label && session.done.is_some())
            .ok_or("This page is not importing into a project")?;
        (session.project.clone(), session.page.clone())
    };
    let paths = app.state::<Paths>();
    let project = app
        .state::<Projects>()
        .get(&paths.data, &project_id)
        .map_err(|error| error.to_string())?;
    let host = tauri::Url::parse(&payload.url)
        .ok()
        .and_then(|url| url.host_str().map(str::to_string))
        .unwrap_or_else(|| "page".to_string());
    let folder = format!(
        "assets/web-{}",
        host.trim_start_matches("www.")
            .chars()
            .map(|char| match char.is_ascii_alphanumeric() {
                true => char.to_ascii_lowercase(),
                false => '-',
            })
            .collect::<String>()
    );
    let mut images = payload.images;
    images.truncate(MAX_IMAGES);
    let saved = download(images, &project.dir, &folder).await;
    let mut node = payload.node;
    relink(&mut node, &saved);

    let google = catalog::fonts(&paths.data).await.unwrap_or_default();
    let tokens: serde_json::Map<String, Value> = payload
        .fonts
        .iter()
        .filter_map(|family| {
            google
                .iter()
                .find(|font| font.family.eq_ignore_ascii_case(family))
        })
        .map(|font| (format!("google:{}", font.family), json!(font.spec)))
        .collect();
    let mut ops = Vec::new();
    if !tokens.is_empty() {
        ops.push(json!({ "op": "set_tokens", "tokens": tokens }));
    }
    let name = match payload.title.trim() {
        "" => host.clone(),
        title => title.chars().take(80).collect(),
    };
    ops.push(json!({
        "op": "add_root",
        "kind": "screen",
        "name": name,
        "page": page,
        "frame": { "x": 0, "y": 0, "width": payload.width.round().max(320.0), "height": 900 },
        "node": node,
    }));
    let report = project.edit(ops, doc::LOCAL);
    if let Some(error) = report.failed.first() {
        return Err(error.error.clone());
    }
    let root = report
        .applied
        .last()
        .and_then(|applied| applied.ids.first())
        .cloned()
        .unwrap_or_default();
    share::schedule(app, &project_id);
    let _ = app.emit_to(
        "main",
        "url-imported",
        Imported {
            project: project_id,
            root,
            name: name.clone(),
        },
    );
    Ok(name)
}
