use serde_json::{Value, json};
use tauri::ipc::Channel;
use tokio::process::Command;

use super::{AgentEvent, Launch, emit_text};

pub fn configure(command: &mut Command, launch: Launch) -> String {
    let tools: serde_json::Map<String, Value> = crate::mcp::tools::definitions()
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|tool| tool["name"].as_str())
        .map(|name| (name.to_string(), json!({ "eager": true })))
        .collect();
    let workspace = std::env::temp_dir()
        .join("esquo-agy")
        .join(&launch.relay[2]);
    let mut servers = serde_json::Map::new();
    for enabled in &launch.servers {
        let server = &enabled.server;
        let entry = match &server.url {
            Some(url) => json!({ "serverUrl": url, "headers": server.headers }),
            None => json!({ "command": server.command, "args": server.args, "env": server.env }),
        };
        servers.insert(server.name.clone(), entry);
    }
    servers.insert(
        "canvas".to_string(),
        json!({ "command": launch.exe, "args": launch.relay, "tools": tools, "timeoutSeconds": 600 }),
    );
    let config = json!({ "mcpServers": servers });
    let _ = std::fs::create_dir_all(workspace.join(".agents")).and_then(|_| {
        std::fs::write(
            workspace.join(".agents/mcp_config.json"),
            config.to_string(),
        )
    });
    let settings = json!({
        "permissions": {
            "allow": ["mcp(*)", "read_url(*)"],
            "deny": ["command(*)", "write_file(*)", "browser(*)"],
        },
    });
    command.current_dir(&workspace).args([
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--disable-slash-commands",
        "--settings",
        &settings.to_string(),
    ]);
    if let Some(model) = launch.model {
        command.args(["--model", model]);
    }
    if let Some(resume) = launch.resume {
        command.args(["--conversation", resume]);
    }
    let mut prompt = match launch.resume {
        Some(_) => launch.prompt,
        None => format!("{}\n\n{}", launch.system, launch.prompt),
    };
    let mut folders: Vec<_> = launch
        .media
        .iter()
        .filter_map(|path| path.parent())
        .collect();
    folders.dedup();
    for folder in folders {
        command.arg("--add-dir").arg(folder);
    }
    if !launch.media.is_empty() {
        prompt.push_str("\n\nAttached files (open each with read_file before answering):");
        for path in &launch.media {
            prompt.push_str(&format!("\n- {}", path.display()));
        }
    }
    format!(
        "{}\n",
        json!({ "event": "user", "message": { "content": prompt } })
    )
}

pub fn read(
    event: &Value,
    events: &Channel<AgentEvent>,
    reply: &mut String,
    failure: &mut Option<String>,
) {
    let step = &event["step_update"];
    match event["event"].as_str().unwrap_or_default() {
        "init" => {
            if let Some(id) = event["conversation_id"].as_str() {
                let _ = events.send(AgentEvent::Started {
                    provider_session: id.to_string(),
                });
            }
        }
        "step_update" if step["step_type"] == "agent_response" => {
            if let Some(text) = step["text_delta"].as_str() {
                reply.push_str(text);
                let _ = events.send(AgentEvent::Delta {
                    thinking: false,
                    text: text.to_string(),
                });
            }
            if step["state"] == "DONE" {
                emit_text(events, reply);
                reply.clear();
            }
        }
        "step_update" if step["step_type"] == "tool" && step["state"] == "ACTIVE" => {
            let name = match step["tool_name"].as_str().unwrap_or_default() {
                "search_web" => "WebSearch",
                "read_url_content" => "WebFetch",
                tool => tool.trim_start_matches("mcp_canvas_"),
            };
            let _ = events.send(AgentEvent::Tool {
                id: format!("{}", step["step_index"]),
                name: name.to_string(),
                detail: super::tool_detail(name, &step["tool_info"]["parameters"]),
            });
        }
        "result" if event["result"]["status"] != "SUCCESS" => {
            *failure = Some(
                event["result"]["error"]
                    .as_str()
                    .or(event["result"]["status"].as_str())
                    .unwrap_or("agy failed")
                    .to_string(),
            );
        }
        _ => {}
    }
}
