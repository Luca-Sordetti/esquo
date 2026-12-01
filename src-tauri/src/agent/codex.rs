use serde_json::Value;
use tauri::ipc::Channel;
use tokio::process::Command;

use super::{AgentEvent, Launch, emit_text};

fn toml(value: impl serde::Serialize) -> String {
    serde_json::to_string(&value).unwrap_or_default()
}

pub fn configure(command: &mut Command, launch: Launch) -> String {
    command.args([
        "exec",
        "--json",
        "--skip-git-repo-check",
        "--ignore-user-config",
        "--disable",
        "shell_tool",
    ]);
    let mut config = vec![
        "sandbox_mode=\"read-only\"".to_string(),
        "approval_policy=\"never\"".to_string(),
        "web_search=\"live\"".to_string(),
        format!("mcp_servers.canvas.command={}", toml(&launch.exe)),
        format!("mcp_servers.canvas.args={}", toml(&launch.relay)),
        "mcp_servers.canvas.tool_timeout_sec=600".to_string(),
        "mcp_servers.canvas.default_tools_approval_mode=\"approve\"".to_string(),
    ];
    if let Some(model) = launch.model {
        config.push(format!("model={}", toml(model)));
    }
    if let Some(effort) = launch.effort {
        config.push(format!("model_reasoning_effort={}", toml(effort)));
    }
    for entry in config {
        command.args(["-c", &entry]);
    }
    let images: Vec<String> = launch
        .media
        .iter()
        .map(|path| format!("--image={}", path.display()))
        .collect();
    match launch.resume {
        Some(resume) => {
            command.args(["resume", resume]).args(&images).arg("-");
            launch.prompt
        }
        None => {
            command.args(&images).arg("-");
            format!("{}\n\n{}", launch.system, launch.prompt)
        }
    }
}

pub fn read(event: &Value, events: &Channel<AgentEvent>, failure: &mut Option<String>) {
    let item = &event["item"];
    match event["type"].as_str().unwrap_or_default() {
        "thread.started" => {
            if let Some(id) = event["thread_id"].as_str() {
                let _ = events.send(AgentEvent::Started {
                    provider_session: id.to_string(),
                });
            }
        }
        "item.completed" if item["type"] == "agent_message" => {
            emit_text(events, item["text"].as_str().unwrap_or_default())
        }
        "item.completed" if item["type"] == "reasoning" => {
            if let Some(text) = item["text"].as_str().filter(|text| !text.trim().is_empty()) {
                let _ = events.send(AgentEvent::Thinking {
                    id: item["id"].as_str().unwrap_or_default().to_string(),
                    text: text.to_string(),
                });
            }
        }
        "item.started" if item["type"] == "mcp_tool_call" => {
            let name = item["tool"].as_str().unwrap_or_default();
            let _ = events.send(AgentEvent::Tool {
                id: item["id"].as_str().unwrap_or_default().to_string(),
                name: name.to_string(),
                detail: super::tool_detail(name, &item["arguments"]),
            });
        }
        "item.completed" if item["type"] == "web_search" => {
            let url = item["action"]["url"].as_str();
            let (name, detail) = match url {
                Some(url) => ("WebFetch", url),
                None => ("WebSearch", item["query"].as_str().unwrap_or_default()),
            };
            let _ = events.send(AgentEvent::Tool {
                id: item["id"].as_str().unwrap_or_default().to_string(),
                name: name.to_string(),
                detail: detail.chars().take(80).collect(),
            });
        }
        "turn.failed" => {
            *failure = Some(
                event["error"]["message"]
                    .as_str()
                    .unwrap_or("Codex failed")
                    .to_string(),
            )
        }
        "error" => {
            *failure = Some(
                event["message"]
                    .as_str()
                    .unwrap_or("Codex failed")
                    .to_string(),
            )
        }
        _ => {}
    }
}
