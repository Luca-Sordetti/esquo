use base64::Engine;
use serde_json::{Value, json};
use tauri::ipc::Channel;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use super::stream::Streamer;
use super::{AgentEvent, Launch, emit_text};

const STREAM_ARGS: &[&str] = &[
    "-p",
    "--input-format",
    "stream-json",
    "--output-format",
    "stream-json",
    "--verbose",
    "--setting-sources",
    "",
    "--strict-mcp-config",
];

pub(super) async fn models(command: &mut Command) -> anyhow::Result<Vec<Value>> {
    command
        .args(STREAM_ARGS)
        .args(["--no-session-persistence", "--tools", ""]);
    let (_child, mut stdin, mut lines) = super::model_process(command)?;
    let request = json!({ "type": "control_request", "request_id": "models", "request": { "subtype": "initialize" } });
    stdin.write_all(format!("{request}\n").as_bytes()).await?;
    while let Some(line) = lines.next_line().await? {
        let Ok(mut event) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        if event["type"] != "control_response" || event["response"]["request_id"] != "models" {
            continue;
        }
        let Some(models) = event
            .pointer_mut("/response/response/models")
            .and_then(Value::as_array_mut)
        else {
            break;
        };
        models.sort_by_key(|model| model["value"] == "default");
        let mut seen = std::collections::HashSet::new();
        let mut options = Vec::new();
        for model in models.iter() {
            let Some(id) = model["resolvedModel"]
                .as_str()
                .filter(|id| !id.is_empty())
                .or_else(|| model["value"].as_str())
            else {
                continue;
            };
            if id.is_empty() || id == "default" || !seen.insert(id) {
                continue;
            }
            let label = model["displayName"].as_str().unwrap_or(id);
            let efforts: Vec<_> = model["supportedEffortLevels"]
                .as_array()
                .filter(|_| model["supportsEffort"] != false)
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .collect();
            let default = if efforts.contains(&"high") {
                "high"
            } else {
                ""
            };
            options.push(
                json!({ "id": id, "label": label, "efforts": efforts, "defaultEffort": default }),
            );
        }
        return Ok(options);
    }
    anyhow::bail!("Claude did not return its models")
}

pub fn configure(command: &mut Command, launch: Launch) -> String {
    let mut servers = serde_json::Map::new();
    let mut allowed = vec![
        "mcp__canvas".to_string(),
        "WebFetch".to_string(),
        "WebSearch".to_string(),
    ];
    for enabled in &launch.servers {
        let server = &enabled.server;
        let entry = match &server.url {
            Some(url) => json!({ "type": "http", "url": url, "headers": server.headers }),
            None => {
                json!({ "type": "stdio", "command": server.command, "args": server.args, "env": server.env })
            }
        };
        servers.insert(server.name.clone(), entry);
        allowed.push(format!("mcp__{}", server.name));
    }
    servers.insert(
        "canvas".to_string(),
        json!({ "type": "stdio", "command": launch.exe, "args": launch.relay }),
    );
    let config = json!({ "mcpServers": servers });
    command
        .args(STREAM_ARGS)
        .args([
            "--include-partial-messages",
            "--tools",
            "WebFetch,WebSearch",
            "--mcp-config",
            &config.to_string(),
        ])
        .args([
            "--allowedTools",
            &allowed.join(","),
            "--system-prompt",
            &launch.system,
        ])
        .env("MCP_TOOL_TIMEOUT", "600000");
    if let Some(model) = launch.model {
        command.args(["--model", model]);
    }
    if let Some(effort) = launch.effort {
        command.args(["--effort", effort]);
    }
    if let Some(resume) = launch.resume {
        command.args(["--resume", resume]);
    }
    let mut content = vec![json!({ "type": "text", "text": launch.prompt })];
    for path in &launch.media {
        let Ok(bytes) = std::fs::read(path) else {
            continue;
        };
        let media_type = match super::extension(path).as_str() {
            "pdf" => "application/pdf",
            "jpg" | "jpeg" => "image/jpeg",
            "gif" => "image/gif",
            "webp" => "image/webp",
            _ => "image/png",
        };
        let kind = match media_type {
            "application/pdf" => "document",
            _ => "image",
        };
        content.push(json!({ "type": kind, "source": { "type": "base64", "media_type": media_type, "data": base64::engine::general_purpose::STANDARD.encode(bytes) } }));
    }
    format!(
        "{}\n",
        json!({ "type": "user", "message": { "role": "user", "content": content } })
    )
}

pub fn read(
    event: &Value,
    events: &Channel<AgentEvent>,
    streamer: Option<&mut Streamer>,
    failure: &mut Option<String>,
) {
    if let Some(streamer) = streamer.filter(|_| event["type"] == "stream_event") {
        let inner = &event["event"];
        let index = inner["index"].as_u64().unwrap_or_default();
        match inner["type"].as_str() {
            Some("content_block_start")
                if inner["content_block"]["name"] == "mcp__canvas__edit_document" =>
            {
                streamer.start(index)
            }
            Some("content_block_delta") if inner["delta"]["type"] == "input_json_delta" => streamer
                .delta(
                    index,
                    inner["delta"]["partial_json"].as_str().unwrap_or_default(),
                ),
            Some("content_block_stop") => streamer.stop(index),
            _ => {}
        }
    }
    match event["type"].as_str().unwrap_or_default() {
        "system" if event["subtype"] == "init" => {
            if let Some(id) = event["session_id"].as_str() {
                let _ = events.send(AgentEvent::Started {
                    provider_session: id.to_string(),
                });
            }
        }
        "stream_event" if event["event"]["type"] == "content_block_delta" => {
            let delta = &event["event"]["delta"];
            let (thinking, text) = match delta["type"].as_str() {
                Some("thinking_delta") => (true, delta["thinking"].as_str()),
                Some("text_delta") => (false, delta["text"].as_str()),
                _ => (false, None),
            };
            if let Some(text) = text {
                let _ = events.send(AgentEvent::Delta {
                    thinking,
                    text: text.to_string(),
                });
            }
        }
        "assistant" => {
            for block in event["message"]["content"]
                .as_array()
                .map(Vec::as_slice)
                .unwrap_or_default()
            {
                match block["type"].as_str() {
                    Some("text") => emit_text(events, block["text"].as_str().unwrap_or_default()),
                    Some("thinking") => {
                        if let Some(text) = block["thinking"]
                            .as_str()
                            .filter(|text| !text.trim().is_empty())
                        {
                            let _ = events.send(AgentEvent::Thinking {
                                id: uuid::Uuid::new_v4().to_string(),
                                text: text.to_string(),
                            });
                        }
                    }
                    Some("tool_use") => {
                        let name = block["name"]
                            .as_str()
                            .unwrap_or_default()
                            .trim_start_matches("mcp__canvas__");
                        let _ = events.send(AgentEvent::Tool {
                            id: block["id"].as_str().unwrap_or_default().to_string(),
                            name: name.to_string(),
                            detail: super::tool_detail(name, &block["input"]),
                        });
                    }
                    _ => {}
                }
            }
        }
        "result" if event["is_error"].as_bool() == Some(true) => {
            *failure = Some(
                event["result"]
                    .as_str()
                    .or(event["subtype"].as_str())
                    .unwrap_or("Claude failed")
                    .to_string(),
            );
        }
        _ => {}
    }
}
