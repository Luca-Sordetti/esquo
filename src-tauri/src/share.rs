use std::collections::HashMap;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::Path;
use std::sync::{LazyLock, Mutex};
use std::time::Duration;

use anyhow::{Result, anyhow, bail};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Manager};

use crate::Paths;
use crate::agent::Agent;
use crate::doc::store::{Project, Projects};
use crate::preview;

#[derive(Serialize, Deserialize)]
struct Share {
    id: String,
    secret: String,
    #[serde(default)]
    url: String,
    #[serde(default)]
    live: bool,
    #[serde(default)]
    uploaded: HashMap<String, String>,
}

#[derive(Serialize)]
pub struct ShareState {
    url: String,
    live: bool,
}

static PUBLISHING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
static SCHEDULED: LazyLock<Mutex<HashMap<String, u64>>> = LazyLock::new(Default::default);

pub fn service() -> String {
    std::env::var("ESQUO_SHARE_URL")
        .ok()
        .filter(|url| !url.is_empty())
        .unwrap_or_else(|| "https://share.esquo.app".to_string())
        .trim_end_matches('/')
        .to_string()
}

pub fn state(dir: &Path) -> Option<ShareState> {
    crate::read_json::<Share>(&dir.join("share.json"))
        .filter(|share| !share.url.is_empty())
        .map(|share| ShareState {
            url: match share.url.find("/s/") {
                Some(start) => format!("{}{}", service(), &share.url[start..]),
                None => share.url,
            },
            live: share.live,
        })
}

pub fn set_live(dir: &Path, live: bool) -> Result<()> {
    let mut share: Share = crate::read_json(&dir.join("share.json"))
        .ok_or_else(|| anyhow!("Publish the project first"))?;
    share.live = live;
    crate::write_json(&dir.join("share.json"), &share)
}

pub fn schedule(app: &AppHandle, project_id: &str) {
    let data = app.state::<Paths>().data.clone();
    let Ok(dir) = Projects::dir(&data, project_id) else {
        return;
    };
    if !crate::read_json::<Share>(&dir.join("share.json")).is_some_and(|share| share.live) {
        return;
    }
    let generation = {
        let mut scheduled = SCHEDULED.lock().expect("schedule poisoned");
        let generation = scheduled.entry(project_id.to_string()).or_default();
        *generation += 1;
        *generation
    };
    let (app, project_id) = (app.clone(), project_id.to_string());
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(3)).await;
        let latest = SCHEDULED
            .lock()
            .expect("schedule poisoned")
            .get(&project_id)
            .copied();
        if latest != Some(generation) || app.state::<Agent>().busy(&project_id) {
            return;
        }
        let Ok(project) = app.state::<Projects>().get(&data, &project_id) else {
            return;
        };
        let result = publish(&project).await;
        let _ = app.emit(
            "share-synced",
            json!({ "project": project_id, "error": result.err().map(|error| format!("{error:#}")) }),
        );
    });
}

pub async fn check(response: reqwest::Response) -> Result<reqwest::Response> {
    if response.status().is_success() {
        return Ok(response);
    }
    let status = response.status();
    let body: Value = response.json().await.unwrap_or_default();
    match body["error"].as_str() {
        Some(message) => bail!("{message}"),
        None => bail!("The share service answered {status}"),
    }
}

async fn create(client: &reqwest::Client, base: &str, dir: &Path) -> Result<Share> {
    let share: Share = check(client.post(format!("{base}/api/shares")).send().await?)
        .await?
        .json()
        .await?;
    crate::write_json(&dir.join("share.json"), &share)?;
    Ok(share)
}

pub fn encode_path(path: &str) -> String {
    path.split('/')
        .map(|segment| {
            segment
                .bytes()
                .map(|byte| match byte {
                    b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                        (byte as char).to_string()
                    }
                    _ => format!("%{byte:02X}"),
                })
                .collect::<String>()
        })
        .collect::<Vec<_>>()
        .join("/")
}

pub async fn publish(project: &Project) -> Result<String> {
    let _publishing = PUBLISHING.lock().await;
    let base = service();
    let pages: Vec<(String, String, u64)> = project
        .document
        .roots()
        .into_iter()
        .filter_map(|(id, _, _)| {
            preview::page(project, &id, false).map(|(html, version)| (id, html, version))
        })
        .collect();
    if pages.is_empty() {
        bail!("Nothing to share yet: add a frame first");
    }
    let assets_dir = project.dir.join("assets").canonicalize()?;
    let mut assets: Vec<String> = Vec::new();
    for (_, html, _) in &pages {
        for path in preview::assets(html) {
            let inside = project
                .dir
                .join(&path)
                .canonicalize()
                .is_ok_and(|file| file.starts_with(&assets_dir) && file.is_file());
            if inside && !assets.contains(&path) {
                assets.push(path);
            }
        }
    }
    let (overview, overview_version) = preview::overview(project);
    let mut versions: HashMap<&str, String> = pages
        .iter()
        .map(|(id, _, version)| (id.as_str(), version.to_string()))
        .collect();
    versions.insert("index", overview_version.to_string());
    let versions = serde_json::to_vec(&versions)?;
    let mut files = vec![
        (
            "tailwind.js".to_string(),
            "text/javascript",
            preview::TAILWIND.as_bytes().to_vec(),
        ),
        (
            "shaders.js".to_string(),
            "text/javascript",
            preview::SHADERS.as_bytes().to_vec(),
        ),
    ];
    for (id, html, _) in &pages {
        files.push((id.clone(), "text/html", html.clone().into_bytes()));
    }
    files.push(("index".to_string(), "text/html", overview.into_bytes()));
    for path in &assets {
        files.push((
            path.clone(),
            preview::mime(Path::new(path)),
            std::fs::read(project.dir.join(path))?,
        ));
    }
    files.push(("versions.json".to_string(), "application/json", versions));

    let client = reqwest::Client::new();
    let mut share = match crate::read_json::<Share>(&project.dir.join("share.json")) {
        Some(share) => share,
        None => create(&client, &base, &project.dir).await?,
    };
    let mut recreated = false;
    for attempt in 0..2 {
        let mut index = 0;
        while let Some((path, mime, bytes)) = files.get(index) {
            let mut hasher = DefaultHasher::new();
            bytes.hash(&mut hasher);
            let hash = hasher.finish().to_string();
            if share.uploaded.get(path) == Some(&hash) {
                index += 1;
                continue;
            }
            let response = client
                .put(format!(
                    "{base}/api/shares/{}/files/{}",
                    share.id,
                    encode_path(path)
                ))
                .bearer_auth(&share.secret)
                .header(reqwest::header::CONTENT_TYPE, *mime)
                .body(bytes.clone())
                .send()
                .await?;
            if response.status() == reqwest::StatusCode::NOT_FOUND && !recreated {
                recreated = true;
                share = Share {
                    live: share.live,
                    ..create(&client, &base, &project.dir).await?
                };
                index = 0;
                continue;
            }
            check(response).await?;
            share.uploaded.insert(path.clone(), hash);
            index += 1;
        }
        let committed = client
            .post(format!("{base}/api/shares/{}/commit", share.id))
            .bearer_auth(&share.secret)
            .json(&json!({ "files": files.iter().map(|(path, _, _)| path).collect::<Vec<_>>(), "start": "index" }))
            .send()
            .await?;
        if committed.status() == reqwest::StatusCode::BAD_REQUEST && attempt == 0 {
            share.uploaded.clear();
            continue;
        }
        let committed: Value = check(committed).await?.json().await?;
        share.url = committed["url"]
            .as_str()
            .ok_or_else(|| anyhow!("The share service gave no link"))?
            .to_string();
        share
            .uploaded
            .retain(|path, _| files.iter().any(|(file, _, _)| file == path));
        crate::write_json(&project.dir.join("share.json"), &share)?;
        return Ok(share.url);
    }
    bail!("The share service rejected the upload")
}

pub async fn unpublish(project: &Project) -> Result<()> {
    let Some(share) = crate::read_json::<Share>(&project.dir.join("share.json")) else {
        return Ok(());
    };
    let response = reqwest::Client::new()
        .delete(format!("{}/api/shares/{}", service(), share.id))
        .bearer_auth(&share.secret)
        .send()
        .await?;
    if response.status() != reqwest::StatusCode::NOT_FOUND {
        check(response).await?;
    }
    std::fs::remove_file(project.dir.join("share.json"))?;
    Ok(())
}
