use serde_json::{Value, json};
use tauri::ipc::Channel;
use tokio::process::Command;

use super::{AgentEvent, Launch, emit_text};

const DISABLED_FEATURES: [&str; 10] = [
    "shell_tool",
    "unified_exec",
    "apps",
    "plugins",
    "hooks",
    "browser_use",
    "computer_use",
    "goals",
    "multi_agent",
    "image_generation",
];

pub struct Session {
    thread: Option<String>,
    turn: Option<String>,
    input: Value,
    effort: Option<String>,
    steers: Vec<String>,
    next: u64,
    pub done: bool,
}

fn toml(value: impl serde::Serialize) -> String {
    serde_json::to_string(&value).unwrap_or_default()
}

fn line(message: Value) -> String {
    format!("{message}\n")
}

fn user_servers(kept: &[&str]) -> Vec<String> {
    let home = std::env::var_os("CODEX_HOME")
        .map(std::path::PathBuf::from)
        .or_else(|| std::env::home_dir().map(|home| home.join(".codex")));
    let Some(config) = home
        .and_then(|home| std::fs::read_to_string(home.join("config.toml")).ok())
        .and_then(|text| text.parse::<toml::Table>().ok())
    else {
        return Vec::new();
    };
    let profiles = config
        .get("profiles")
        .and_then(|profiles| profiles.as_table())
        .into_iter()
        .flatten()
        .map(|(name, profile)| (format!("profiles.{name}."), profile));
    std::iter::once((String::new(), &toml::Value::Table(config.clone())))
        .chain(profiles)
        .filter_map(|(scope, table)| Some((scope, table.get("mcp_servers")?.as_table()?)))
        .flat_map(|(scope, servers)| {
            let top = scope.is_empty();
            servers
                .keys()
                .filter(|name| *name != "canvas" && !name.contains('.'))
                .filter(move |name| !(top && kept.contains(&name.as_str())))
                .map(move |name| format!("{scope}mcp_servers.{name}.enabled=false"))
        })
        .collect()
}

pub fn configure(command: &mut Command, launch: Launch) -> (String, Session) {
    command.arg("app-server");
    let mut config = vec![
        "web_search=\"live\"".to_string(),
        format!("mcp_servers.canvas.command={}", toml(&launch.exe)),
        format!("mcp_servers.canvas.args={}", toml(&launch.relay)),
        "mcp_servers.canvas.tool_timeout_sec=600".to_string(),
        "mcp_servers.canvas.default_tools_approval_mode=\"approve\"".to_string(),
    ];
    config.extend(
        DISABLED_FEATURES
            .iter()
            .map(|feature| format!("features.{feature}=false")),
    );
    if launch.isolate {
        let kept: Vec<&str> = launch
            .servers
            .iter()
            .filter(|enabled| enabled.codex)
            .map(|enabled| enabled.server.name.as_str())
            .collect();
        config.extend(user_servers(&kept));
    }
    let bare = |key: &String| {
        key.chars()
            .all(|char| char.is_ascii_alphanumeric() || char == '_' || char == '-')
    };
    for enabled in &launch.servers {
        let server = &enabled.server;
        let prefix = format!("mcp_servers.{}", server.name);
        config.push(format!("{prefix}.default_tools_approval_mode=\"approve\""));
        if enabled.codex {
            continue;
        }
        match &server.url {
            Some(url) => {
                config.push(format!("{prefix}.url={}", toml(url)));
                config.extend(
                    server
                        .headers
                        .iter()
                        .filter(|(key, _)| bare(key))
                        .map(|(key, value)| format!("{prefix}.http_headers.{key}={}", toml(value))),
                );
            }
            None => {
                config.push(format!("{prefix}.command={}", toml(&server.command)));
                config.push(format!("{prefix}.args={}", toml(&server.args)));
                config.extend(
                    server
                        .env
                        .iter()
                        .filter(|(key, _)| bare(key))
                        .map(|(key, value)| format!("{prefix}.env.{key}={}", toml(value))),
                );
            }
        }
    }
    if let Some(model) = launch.model {
        config.push(format!("model={}", toml(model)));
    }
    for entry in config {
        command.args(["-c", &entry]);
    }
    let mut input = vec![json!({ "type": "text", "text": launch.prompt })];
    input.extend(
        launch
            .media
            .iter()
            .map(|path| json!({ "type": "localImage", "path": path })),
    );
    let mut thread = json!({
        "approvalPolicy": "never",
        "sandbox": "read-only",
        "developerInstructions": launch.system,
        "model": launch.model,
    });
    let method = match launch.resume {
        Some(id) => {
            thread["threadId"] = json!(id);
            "thread/resume"
        }
        None => "thread/start",
    };
    let start = [
        line(json!({ "id": 1, "method": "initialize", "params": { "clientInfo": { "name": "esquo", "title": "Esquo", "version": env!("CARGO_PKG_VERSION") } } })),
        line(json!({ "method": "initialized" })),
        line(json!({ "id": 2, "method": method, "params": thread })),
    ]
    .concat();
    let session = Session {
        thread: None,
        turn: None,
        input: Value::Array(input),
        effort: launch.effort.map(str::to_string),
        steers: Vec::new(),
        next: 10,
        done: false,
    };
    (start, session)
}

impl Session {
    pub fn steer(&mut self, text: String) -> Option<String> {
        let (Some(thread), Some(turn)) = (&self.thread, &self.turn) else {
            self.steers.push(text);
            return None;
        };
        self.next += 1;
        Some(line(json!({
            "id": self.next,
            "method": "turn/steer",
            "params": { "threadId": thread, "expectedTurnId": turn, "input": [{ "type": "text", "text": text }] },
        })))
    }
}

pub fn read(
    event: &Value,
    events: &Channel<AgentEvent>,
    session: &mut Session,
    failure: &mut Option<String>,
) -> Vec<String> {
    if event["method"].is_string() && !event["id"].is_null() {
        return vec![line(
            json!({ "id": event["id"], "error": { "code": -32601, "message": "Not supported" } }),
        )];
    }
    if let Some(id) = event["id"].as_u64() {
        if let Some(error) = event.get("error").filter(|_| id <= 3) {
            *failure = Some(
                error["message"]
                    .as_str()
                    .unwrap_or("Codex failed")
                    .to_string(),
            );
            session.done = true;
            return Vec::new();
        }
        match id {
            2 => {
                let thread = event["result"]["thread"]["id"]
                    .as_str()
                    .unwrap_or_default()
                    .to_string();
                let _ = events.send(AgentEvent::Started {
                    provider_session: thread.clone(),
                });
                let start = json!({
                    "id": 3,
                    "method": "turn/start",
                    "params": { "threadId": thread, "input": session.input, "effort": session.effort },
                });
                session.thread = Some(thread);
                return vec![line(start)];
            }
            3 => {
                session.turn = event["result"]["turn"]["id"].as_str().map(str::to_string);
                return std::mem::take(&mut session.steers)
                    .into_iter()
                    .filter_map(|text| session.steer(text))
                    .collect();
            }
            _ => return Vec::new(),
        }
    }
    let params = &event["params"];
    let item = &params["item"];
    match event["method"].as_str().unwrap_or_default() {
        "item/agentMessage/delta" => {
            let _ = events.send(AgentEvent::Delta {
                thinking: false,
                text: params["delta"].as_str().unwrap_or_default().to_string(),
            });
        }
        "item/reasoning/summaryTextDelta" => {
            let _ = events.send(AgentEvent::Delta {
                thinking: true,
                text: params["delta"].as_str().unwrap_or_default().to_string(),
            });
        }
        "item/completed" if item["type"] == "agentMessage" => {
            emit_text(events, item["text"].as_str().unwrap_or_default())
        }
        "item/completed" if item["type"] == "reasoning" => {
            let text = item["summary"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .collect::<Vec<_>>()
                .join("\n\n");
            if !text.trim().is_empty() {
                let _ = events.send(AgentEvent::Thinking {
                    id: item["id"].as_str().unwrap_or_default().to_string(),
                    text,
                });
            }
        }
        "item/started" if item["type"] == "mcpToolCall" => {
            let name = item["tool"].as_str().unwrap_or_default();
            let _ = events.send(AgentEvent::Tool {
                id: item["id"].as_str().unwrap_or_default().to_string(),
                name: name.to_string(),
                detail: super::tool_detail(name, &item["arguments"]),
            });
        }
        "item/completed" if item["type"] == "webSearch" => {
            let action = &item["action"];
            let (name, detail) = match action["url"].as_str() {
                Some(url) => ("WebFetch", url),
                None => (
                    "WebSearch",
                    action["query"]
                        .as_str()
                        .or(item["query"].as_str())
                        .unwrap_or_default(),
                ),
            };
            let _ = events.send(AgentEvent::Tool {
                id: item["id"].as_str().unwrap_or_default().to_string(),
                name: name.to_string(),
                detail: detail.chars().take(80).collect(),
            });
        }
        "turn/completed" => {
            let turn = &params["turn"];
            if turn["status"] == "failed" {
                *failure = Some(
                    turn["error"]["message"]
                        .as_str()
                        .unwrap_or("Codex failed")
                        .to_string(),
                );
            }
            session.done = true;
        }
        "error" if params["willRetry"] != true => {
            *failure = Some(
                params["error"]["message"]
                    .as_str()
                    .unwrap_or("Codex failed")
                    .to_string(),
            );
        }
        _ => {}
    }
    Vec::new()
}
