use std::path::PathBuf;

use anyhow::{Result, bail};
use serde::Deserialize;
use serde_json::{Value, json};
use tauri::{AppHandle, Manager};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::UnixStream;

use crate::agent::Agent;

pub fn socket_path() -> PathBuf {
    std::env::temp_dir().join(format!("ui-designer-{}.sock", std::process::id()))
}

pub async fn listen(app: AppHandle) {
    let path = socket_path();
    let _ = std::fs::remove_file(&path);
    let Ok(listener) = tokio::net::UnixListener::bind(&path) else {
        return;
    };
    use std::os::unix::fs::PermissionsExt;
    let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    loop {
        let Ok((stream, _)) = listener.accept().await else {
            continue;
        };
        let app = app.clone();
        tokio::spawn(async move {
            let _ = serve(app, stream).await;
        });
    }
}

#[derive(Deserialize)]
struct Request {
    session: String,
    token: String,
    method: String,
    #[serde(default)]
    params: Value,
}

async fn serve(app: AppHandle, stream: UnixStream) -> Result<()> {
    let (read, mut write) = stream.into_split();
    let mut line = String::new();
    BufReader::new(read).read_line(&mut line).await?;
    let reply = match serde_json::from_str::<Request>(&line) {
        Ok(request) => match handle(&app, request).await {
            Ok(result) => json!({ "result": result }),
            Err(error) => json!({ "error": { "code": -32603, "message": format!("{error:#}") } }),
        },
        Err(error) => {
            json!({ "error": { "code": -32700, "message": format!("Invalid request: {error}") } })
        }
    };
    write.write_all(format!("{reply}\n").as_bytes()).await?;
    Ok(())
}

async fn handle(app: &AppHandle, request: Request) -> Result<Value> {
    let turn = app
        .state::<Agent>()
        .context(&request.session, &request.token)?;
    match request.method.as_str() {
        "initialize" => Ok(json!({
            "protocolVersion": request.params["protocolVersion"].as_str().unwrap_or("2025-06-18"),
            "capabilities": { "tools": {} },
            "serverInfo": { "name": "canvas", "version": env!("CARGO_PKG_VERSION") },
        })),
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({ "tools": super::tools::definitions() })),
        "tools/call" => Ok(super::tools::call(
            app,
            &turn,
            request.params["name"].as_str().unwrap_or_default(),
            request.params["arguments"].clone(),
        )
        .await),
        method => bail!("Method not found: {method}"),
    }
}
