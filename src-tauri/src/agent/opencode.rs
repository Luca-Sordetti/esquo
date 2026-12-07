use serde_json::{Value, json};
use tauri::ipc::Channel;
use tokio::process::Command;

use super::{AgentEvent, Launch, emit_text};

pub fn configure(command: &mut Command, launch: Launch) -> String {
    let mut servers = serde_json::Map::new();
    let user: Value = std::env::home_dir()
        .and_then(|home| std::fs::read(home.join(".config/opencode/opencode.json")).ok())
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default();
    for name in user["mcp"]
        .as_object()
        .into_iter()
        .flat_map(|mcp| mcp.keys())
    {
        servers.insert(name.clone(), json!({ "enabled": false }));
    }
    let mut permission =
        json!({ "*": "deny", "canvas_*": "allow", "webfetch": "allow", "websearch": "allow" });
    for enabled in &launch.servers {
        let server = &enabled.server;
        let entry = match &server.url {
            Some(url) => json!({ "type": "remote", "url": url, "headers": server.headers }),
            None => {
                let command: Vec<&String> = server.command.iter().chain(&server.args).collect();
                json!({ "type": "local", "command": command, "environment": server.env })
            }
        };
        servers.insert(server.name.clone(), entry);
        permission[format!("{}_*", server.name)] = json!("allow");
    }
    let mut relay = vec![launch.exe];
    relay.extend(launch.relay);
    servers.insert(
        "canvas".to_string(),
        json!({ "type": "local", "command": relay, "timeout": 600000 }),
    );
    let config = json!({
        "$schema": "https://opencode.ai/config.json",
        "mcp": servers,
        "permission": permission,
        "agent": { "designer": { "mode": "primary", "prompt": launch.system } },
    });
    command
        .env("OPENCODE_CONFIG_CONTENT", config.to_string())
        .env("OPENCODE_DISABLE_CLAUDE_CODE", "1")
        .args([
            "run",
            "--standalone",
            "--format",
            "json",
            "--thinking",
            "--agent",
            "designer",
        ]);
    if let Some(model) = launch.model {
        command.args(["--model", model]);
    }
    if let Some(resume) = launch.resume {
        command.args(["--session", resume]);
    }
    for path in &launch.media {
        command.arg("--file").arg(path);
    }
    launch.prompt
}

pub fn read(event: &Value, events: &Channel<AgentEvent>, failure: &mut Option<String>) {
    let part = &event["part"];
    match event["type"].as_str().unwrap_or_default() {
        "step_start" => {
            if let Some(id) = event["sessionID"].as_str() {
                let _ = events.send(AgentEvent::Started {
                    provider_session: id.to_string(),
                });
            }
        }
        "text" => emit_text(events, part["text"].as_str().unwrap_or_default()),
        "reasoning" => {
            if let Some(text) = part["text"].as_str().filter(|text| !text.trim().is_empty()) {
                let _ = events.send(AgentEvent::Thinking {
                    id: part["id"].as_str().unwrap_or_default().to_string(),
                    text: text.to_string(),
                });
            }
        }
        "tool_use" => {
            let name = match part["tool"].as_str().unwrap_or_default() {
                "webfetch" => "WebFetch",
                "websearch" => "WebSearch",
                tool => tool.trim_start_matches("canvas_"),
            };
            let _ = events.send(AgentEvent::Tool {
                id: part["id"].as_str().unwrap_or_default().to_string(),
                name: name.to_string(),
                detail: super::tool_detail(name, &part["state"]["input"]),
            });
        }
        "error" => {
            *failure = Some(
                event["error"]["message"]
                    .as_str()
                    .or(event["error"]["data"]["message"].as_str())
                    .unwrap_or("opencode failed")
                    .to_string(),
            )
        }
        _ => {}
    }
}
