use std::sync::OnceLock;

use anyhow::{Result, bail};
use serde::Deserialize;
use serde_json::{Value, json};
use tauri::{AppHandle, Manager};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::TcpStream;

use crate::agent::Agent;

static ADDRESS: OnceLock<String> = OnceLock::new();

pub fn address() -> &'static str {
    ADDRESS.get().map(String::as_str).unwrap_or_default()
}

pub fn bind() -> Result<std::net::TcpListener> {
    let listener = std::net::TcpListener::bind("127.0.0.1:0")?;
    listener.set_nonblocking(true)?;
    let _ = ADDRESS.set(listener.local_addr()?.to_string());
    Ok(listener)
}

pub async fn listen(app: AppHandle, listener: std::net::TcpListener) {
    let Ok(listener) = tokio::net::TcpListener::from_std(listener) else {
        return;
    };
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

async fn serve(app: AppHandle, stream: TcpStream) -> Result<()> {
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
