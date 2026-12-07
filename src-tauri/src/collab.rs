use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::Duration;

use anyhow::{Result, anyhow, bail};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::mpsc::{self, UnboundedReceiver, UnboundedSender};
use tokio_tungstenite::tungstenite::{self, Message, client::IntoClientRequest};
use yrs::updates::decoder::Decode;
use yrs::{StateVector, Update};

use crate::Paths;
use crate::doc::store::{Project, ProjectMeta, Projects};
use crate::share::{check, encode_path, service};

const MAX_ASSET_BYTES: u64 = 10 * 1024 * 1024;

#[derive(Clone, Serialize, Deserialize)]
struct Room {
    id: String,
    secret: String,
    #[serde(default)]
    owner: bool,
}

#[derive(Serialize)]
pub struct CollabState {
    invite: String,
    link: String,
    status: String,
    owner: bool,
}

enum Command {
    Presence(Value),
    Stop,
}

struct Session {
    commands: UnboundedSender<Command>,
    status: Arc<Mutex<&'static str>>,
}

enum Ended {
    Stopped,
    Removed,
    Dropped,
}

static SESSIONS: LazyLock<Mutex<HashMap<String, Session>>> = LazyLock::new(Default::default);

fn set_status(
    app: &AppHandle,
    project_id: &str,
    status: &Arc<Mutex<&'static str>>,
    value: &'static str,
) {
    *status.lock().expect("status poisoned") = value;
    let _ = app.emit(
        "collab-status",
        json!({ "project": project_id, "status": value }),
    );
}

pub fn state(project: &Project, project_id: &str) -> Option<CollabState> {
    let room: Room = crate::read_json(&project.dir.join("collab.json"))?;
    let name = project.meta.lock().expect("meta poisoned").name.clone();
    let status = SESSIONS
        .lock()
        .expect("sessions poisoned")
        .get(project_id)
        .map_or("offline", |session| {
            *session.status.lock().expect("status poisoned")
        });
    let invite = format!(
        "{}.{}.{}",
        room.id,
        room.secret,
        URL_SAFE_NO_PAD.encode(name)
    );
    Some(CollabState {
        link: format!("{}/join#{invite}", service()),
        invite,
        status: status.to_string(),
        owner: room.owner,
    })
}

pub fn ensure(app: &AppHandle, project: Arc<Project>, project_id: &str) {
    let Some(room) = crate::read_json::<Room>(&project.dir.join("collab.json")) else {
        return;
    };
    let mut sessions = SESSIONS.lock().expect("sessions poisoned");
    if sessions.contains_key(project_id) {
        return;
    }
    let (commands, receiver) = mpsc::unbounded_channel();
    let status = Arc::new(Mutex::new("connecting"));
    sessions.insert(
        project_id.to_string(),
        Session {
            commands,
            status: status.clone(),
        },
    );
    drop(sessions);
    let (updates, outgoing) = mpsc::unbounded_channel();
    project.connect(Some(updates));
    tauri::async_runtime::spawn(run(
        app.clone(),
        project,
        project_id.to_string(),
        room,
        status,
        receiver,
        outgoing,
    ));
}

pub async fn start(app: &AppHandle, project: Arc<Project>, project_id: &str) -> Result<()> {
    if !project.dir.join("collab.json").exists() {
        let room: Room = check(
            reqwest::Client::new()
                .post(format!("{}/api/rooms", service()))
                .send()
                .await?,
        )
        .await?
        .json()
        .await?;
        crate::write_json(
            &project.dir.join("collab.json"),
            &Room {
                owner: true,
                ..room
            },
        )?;
    }
    ensure(app, project, project_id);
    Ok(())
}

pub fn join(app: &AppHandle, invite: &str, location: &Path) -> Result<ProjectMeta> {
    let code = invite
        .trim()
        .split(['/', '#'])
        .filter(|part| !part.is_empty())
        .last()
        .unwrap_or_default();
    let mut parts = code.splitn(3, '.');
    let (Some(id), Some(secret)) = (parts.next(), parts.next()) else {
        bail!("This invite code is incomplete");
    };
    if id.len() != 12 || secret.len() != 43 {
        bail!("This invite code is incomplete");
    }
    let name = parts
        .next()
        .and_then(|name| URL_SAFE_NO_PAD.decode(name).ok())
        .and_then(|name| String::from_utf8(name).ok())
        .filter(|name| !name.trim().is_empty())
        .unwrap_or_else(|| "Shared design".to_string());
    let data = app.state::<Paths>().data.clone();
    if let Some(meta) = Projects::list(&data).into_iter().find(|meta| {
        crate::read_json::<Room>(&meta.path.join("collab.json")).is_some_and(|room| room.id == id)
    }) {
        let project = app.state::<Projects>().get(&data, &meta.id)?;
        ensure(app, project, &meta.id);
        return Ok(meta);
    }
    let meta = Projects::create(&data, &name, location)?;
    crate::write_json(
        &meta.path.join("collab.json"),
        &Room {
            id: id.to_string(),
            secret: secret.to_string(),
            owner: false,
        },
    )?;
    let project = app.state::<Projects>().get(&data, &meta.id)?;
    ensure(app, project, &meta.id);
    Ok(meta)
}

pub async fn leave(project: &Project, project_id: &str) -> Result<()> {
    if let Some(session) = SESSIONS
        .lock()
        .expect("sessions poisoned")
        .remove(project_id)
    {
        let _ = session.commands.send(Command::Stop);
    }
    project.connect(None);
    let Some(room) = crate::read_json::<Room>(&project.dir.join("collab.json")) else {
        return Ok(());
    };
    if room.owner {
        let response = reqwest::Client::new()
            .delete(format!("{}/api/rooms/{}", service(), room.id))
            .bearer_auth(&room.secret)
            .send()
            .await?;
        if response.status() != reqwest::StatusCode::NOT_FOUND {
            check(response).await?;
        }
    }
    std::fs::remove_file(project.dir.join("collab.json"))?;
    Ok(())
}

pub fn presence(project_id: &str, state: Value) {
    if let Some(session) = SESSIONS.lock().expect("sessions poisoned").get(project_id) {
        let _ = session.commands.send(Command::Presence(state));
    }
}

async fn run(
    app: AppHandle,
    project: Arc<Project>,
    project_id: String,
    room: Room,
    status: Arc<Mutex<&'static str>>,
    mut commands: UnboundedReceiver<Command>,
    mut outgoing: UnboundedReceiver<Vec<u8>>,
) {
    let _ = rustls::crypto::aws_lc_rs::default_provider().install_default();
    let base = service()
        .replacen("https://", "wss://", 1)
        .replacen("http://", "ws://", 1);
    let mut presence = Value::Null;
    let mut delay = 1;
    let client = uuid::Uuid::new_v4();
    let ended = loop {
        set_status(&app, &project_id, &status, "connecting");
        let request = format!("{base}/api/rooms/{}/socket?client={client}", room.id)
            .into_client_request()
            .map(|mut request| {
                if let Ok(value) = format!("Bearer {}", room.secret).parse() {
                    request.headers_mut().insert("Authorization", value);
                }
                request
            });
        let connected = match request {
            Ok(request) => tokio_tungstenite::connect_async(request).await,
            Err(error) => Err(error),
        };
        let ended = match connected {
            Err(tungstenite::Error::Http(response)) if response.status() == 404 => Ended::Removed,
            Err(_) => Ended::Dropped,
            Ok((socket, _)) => {
                delay = 1;
                let (mut sink, mut stream) = socket.split();
                while outgoing.try_recv().is_ok() {}
                let (notices, mut notified) = mpsc::unbounded_channel::<String>();
                let (downloads, requested) = mpsc::unbounded_channel::<String>();
                let assets = tauri::async_runtime::spawn(sync_assets(
                    app.clone(),
                    project.clone(),
                    project_id.clone(),
                    room.clone(),
                    notices,
                    requested,
                ));
                let mut synced = false;
                let mut ping = tokio::time::interval(Duration::from_secs(30));
                if !presence.is_null() {
                    let _ = sink
                        .send(Message::text(
                            json!({ "type": "presence", "state": presence }).to_string(),
                        ))
                        .await;
                }
                let ended = loop {
                    tokio::select! {
                        message = stream.next() => match message {
                            Some(Ok(Message::Binary(bytes))) => {
                                if synced {
                                    let _ = project.apply_remote(&bytes);
                                    continue;
                                }
                                synced = true;
                                let vector = match bytes.is_empty() {
                                    true => StateVector::default(),
                                    false => Update::decode_v1(&bytes).map(|update| update.state_vector()).unwrap_or_default(),
                                };
                                if !bytes.is_empty() {
                                    let _ = project.apply_remote(&bytes);
                                }
                                let diff = project.diff(&vector);
                                if diff.len() > 2 && sink.send(Message::binary(diff)).await.is_err() {
                                    break Ended::Dropped;
                                }
                                set_status(&app, &project_id, &status, "online");
                            }
                            Some(Ok(Message::Text(text))) => {
                                let Ok(message) = serde_json::from_str::<Value>(&text) else {
                                    continue;
                                };
                                match message["type"].as_str() {
                                    Some("welcome") => {
                                        let peers: serde_json::Map<String, Value> = message["peers"]
                                            .as_array()
                                            .into_iter()
                                            .flatten()
                                            .filter_map(|peer| Some((peer["peer"].as_str()?.to_string(), peer["state"].clone())))
                                            .collect();
                                        let _ = app.emit("collab-peers", json!({ "project": project_id, "peers": peers }));
                                    }
                                    Some("presence") => {
                                        let _ = app.emit("collab-peer", json!({ "project": project_id, "peer": message["peer"], "state": message["state"] }));
                                    }
                                    Some("leave") => {
                                        let _ = app.emit("collab-peer", json!({ "project": project_id, "peer": message["peer"], "state": null }));
                                    }
                                    Some("asset") => {
                                        if let Some(path) = message["path"].as_str() {
                                            let _ = downloads.send(path.to_string());
                                        }
                                    }
                                    _ => {}
                                }
                            }
                            Some(Ok(Message::Close(frame))) => {
                                break match frame.is_some_and(|frame| u16::from(frame.code) == 4404) {
                                    true => Ended::Removed,
                                    false => Ended::Dropped,
                                };
                            }
                            Some(Ok(_)) => {}
                            None | Some(Err(_)) => break Ended::Dropped,
                        },
                        update = outgoing.recv() => {
                            let Some(update) = update else {
                                break Ended::Stopped;
                            };
                            if synced && sink.send(Message::binary(update)).await.is_err() {
                                break Ended::Dropped;
                            }
                        }
                        notice = notified.recv() => {
                            if let Some(path) = notice {
                                let _ = sink.send(Message::text(json!({ "type": "asset", "path": path }).to_string())).await;
                            }
                        }
                        command = commands.recv() => match command {
                            Some(Command::Presence(state)) => {
                                presence = match state {
                                    Value::Object(mut fields) => {
                                        fields.insert("name".to_string(), json!(app.state::<crate::SettingsState>().lock().expect("settings poisoned").name));
                                        Value::Object(fields)
                                    }
                                    other => other,
                                };
                                let _ = sink.send(Message::text(json!({ "type": "presence", "state": presence }).to_string())).await;
                            }
                            Some(Command::Stop) | None => {
                                let _ = sink.close().await;
                                break Ended::Stopped;
                            }
                        },
                        _ = ping.tick() => {
                            if sink.send(Message::text("ping")).await.is_err() {
                                break Ended::Dropped;
                            }
                        }
                    }
                };
                assets.abort();
                if !matches!(ended, Ended::Dropped) {
                    let _ = app.emit(
                        "collab-peers",
                        json!({ "project": project_id, "peers": {} }),
                    );
                }
                ended
            }
        };
        match ended {
            Ended::Dropped => {
                set_status(&app, &project_id, &status, "offline");
                tokio::select! {
                    _ = tokio::time::sleep(Duration::from_secs(delay)) => {}
                    command = commands.recv() => {
                        if matches!(command, Some(Command::Stop) | None) {
                            break Ended::Stopped;
                        }
                    }
                }
                delay = (delay * 2).min(30);
            }
            other => break other,
        }
    };
    if matches!(ended, Ended::Removed) {
        let mut sessions = SESSIONS.lock().expect("sessions poisoned");
        if sessions
            .get(&project_id)
            .is_some_and(|session| Arc::ptr_eq(&session.status, &status))
        {
            sessions.remove(&project_id);
            drop(sessions);
            project.connect(None);
            let _ = std::fs::remove_file(project.dir.join("collab.json"));
            set_status(&app, &project_id, &status, "removed");
        }
    }
}

fn local_assets(
    dir: &Path,
    root: &Path,
    found: &mut HashMap<String, (u64, std::time::SystemTime)>,
) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        if metadata.is_dir() {
            local_assets(&path, root, found);
            continue;
        }
        let name = path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or_default();
        if !metadata.is_file()
            || metadata.len() > MAX_ASSET_BYTES
            || name.starts_with('.')
            || name.ends_with(".tmp")
        {
            continue;
        }
        let Some(relative) = path
            .strip_prefix(root)
            .ok()
            .and_then(|relative| relative.to_str())
        else {
            continue;
        };
        found.insert(
            relative.replace('\\', "/"),
            (
                metadata.len(),
                metadata.modified().unwrap_or(std::time::UNIX_EPOCH),
            ),
        );
    }
}

async fn sync_assets(
    app: AppHandle,
    project: Arc<Project>,
    project_id: String,
    room: Room,
    notices: UnboundedSender<String>,
    mut requested: UnboundedReceiver<String>,
) {
    let client = reqwest::Client::new();
    let base = format!("{}/api/rooms/{}/assets", service(), room.id);
    let download = async |path: &str| -> Result<(u64, std::time::SystemTime)> {
        let segments: Vec<&str> = path.split('/').collect();
        if segments.first() != Some(&"assets")
            || segments
                .iter()
                .any(|segment| segment.is_empty() || *segment == "." || *segment == "..")
        {
            bail!("Invalid asset path");
        }
        let bytes = check(
            client
                .get(format!("{base}/{}", encode_path(path)))
                .bearer_auth(&room.secret)
                .send()
                .await?,
        )
        .await?
        .bytes()
        .await?;
        let target: PathBuf = project.dir.join(path);
        std::fs::create_dir_all(
            target
                .parent()
                .ok_or_else(|| anyhow!("Invalid asset path"))?,
        )?;
        let temp = target.with_extension("download.tmp");
        std::fs::write(&temp, &bytes)?;
        std::fs::rename(&temp, &target)?;
        let _ = app.emit(
            "asset-ready",
            json!({ "project": project_id, "path": path, "error": null }),
        );
        let metadata = std::fs::metadata(&target)?;
        Ok((metadata.len(), metadata.modified()?))
    };
    let mut known: HashMap<String, (u64, std::time::SystemTime)> = HashMap::new();
    let remote: Vec<Value> = match client.get(&base).bearer_auth(&room.secret).send().await {
        Ok(response) => match check(response).await {
            Ok(response) => response.json().await.unwrap_or_default(),
            Err(_) => Vec::new(),
        },
        Err(_) => Vec::new(),
    };
    let mut local = HashMap::new();
    local_assets(&project.dir.join("assets"), &project.dir, &mut local);
    for file in &remote {
        let (Some(path), Some(size)) = (file["path"].as_str(), file["size"].as_u64()) else {
            continue;
        };
        let placeholder = local
            .get(path)
            .is_some_and(|(len, _)| *len == crate::mcp::tools::PLACEHOLDER.len() as u64)
            && std::fs::read(project.dir.join(path))
                .is_ok_and(|bytes| bytes == crate::mcp::tools::PLACEHOLDER);
        match local.get(path) {
            Some(entry) if entry.0 == size => {
                known.insert(path.to_string(), *entry);
            }
            Some(_) if !placeholder => {}
            _ => {
                if let Ok(entry) = download(path).await {
                    known.insert(path.to_string(), entry);
                }
            }
        }
    }
    let mut scan = tokio::time::interval(Duration::from_secs(4));
    loop {
        tokio::select! {
            path = requested.recv() => {
                let Some(path) = path else {
                    return;
                };
                if let Ok(entry) = download(&path).await {
                    known.insert(path, entry);
                }
            }
            _ = scan.tick() => {
                let mut local = HashMap::new();
                local_assets(&project.dir.join("assets"), &project.dir, &mut local);
                for (path, entry) in local {
                    if known.get(&path) == Some(&entry) {
                        continue;
                    }
                    let Ok(bytes) = std::fs::read(project.dir.join(&path)) else {
                        continue;
                    };
                    let uploaded = client
                        .put(format!("{base}/{}", encode_path(&path)))
                        .bearer_auth(&room.secret)
                        .header(reqwest::header::CONTENT_TYPE, crate::preview::mime(Path::new(&path)))
                        .body(bytes)
                        .send()
                        .await;
                    if let Ok(response) = uploaded
                        && check(response).await.is_ok()
                    {
                        known.insert(path.clone(), entry);
                        let _ = notices.send(path);
                    }
                }
            }
        }
    }
}
