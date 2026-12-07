use std::collections::BTreeMap;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Server {
    pub name: String,
    pub command: Option<String>,
    pub args: Vec<String>,
    pub env: BTreeMap<String, String>,
    pub url: Option<String>,
    pub headers: BTreeMap<String, String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listed {
    pub name: String,
    pub sources: Vec<&'static str>,
    pub target: String,
    pub enabled: bool,
}

#[derive(Clone)]
pub struct Enabled {
    pub server: Server,
    pub codex: bool,
}

pub fn valid_name(name: &str) -> bool {
    !name.is_empty()
        && !matches!(name, "canvas" | "esquo")
        && name
            .chars()
            .all(|char| char.is_ascii_alphanumeric() || char == '_' || char == '-')
}

fn strings(value: &Value) -> Vec<String> {
    value
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|item| item.as_str().map(str::to_string))
        .collect()
}

fn map(value: &Value) -> BTreeMap<String, String> {
    value
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(key, value)| Some((key.clone(), value.as_str()?.to_string())))
        .collect()
}

fn home() -> Option<PathBuf> {
    std::env::home_dir()
}

fn claude() -> Vec<Server> {
    let config: Value = home()
        .and_then(|home| std::fs::read(home.join(".claude.json")).ok())
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default();
    config["mcpServers"]
        .as_object()
        .into_iter()
        .flatten()
        .map(|(name, entry)| Server {
            name: name.clone(),
            command: entry["command"].as_str().map(str::to_string),
            args: strings(&entry["args"]),
            env: map(&entry["env"]),
            url: entry["url"].as_str().map(str::to_string),
            headers: map(&entry["headers"]),
        })
        .collect()
}

fn codex() -> Vec<Server> {
    let home = std::env::var_os("CODEX_HOME")
        .map(PathBuf::from)
        .or_else(|| home().map(|home| home.join(".codex")));
    let config: Value = home
        .and_then(|home| std::fs::read_to_string(home.join("config.toml")).ok())
        .and_then(|text| text.parse::<toml::Table>().ok())
        .and_then(|table| serde_json::to_value(table).ok())
        .unwrap_or_default();
    config["mcp_servers"]
        .as_object()
        .into_iter()
        .flatten()
        .map(|(name, entry)| {
            let mut headers = map(&entry["http_headers"]);
            if let Some(token) = entry["bearer_token_env_var"]
                .as_str()
                .and_then(|name| std::env::var(name).ok())
            {
                headers.insert("Authorization".to_string(), format!("Bearer {token}"));
            }
            Server {
                name: name.clone(),
                command: entry["command"].as_str().map(str::to_string),
                args: strings(&entry["args"]),
                env: map(&entry["env"]),
                url: entry["url"].as_str().map(str::to_string),
                headers,
            }
        })
        .collect()
}

fn opencode() -> Vec<Server> {
    let config: Value = home()
        .and_then(|home| std::fs::read(home.join(".config/opencode/opencode.json")).ok())
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default();
    config["mcp"]
        .as_object()
        .into_iter()
        .flatten()
        .map(|(name, entry)| {
            let command = strings(&entry["command"]);
            Server {
                name: name.clone(),
                command: command.first().cloned(),
                args: command.into_iter().skip(1).collect(),
                env: map(&entry["environment"]),
                url: entry["url"].as_str().map(str::to_string),
                headers: map(&entry["headers"]),
            }
        })
        .collect()
}

fn discover(custom: &[Server]) -> Vec<(Vec<&'static str>, Server)> {
    let own = std::env::current_exe()
        .ok()
        .and_then(|path| path.file_name().map(|name| name.to_os_string()));
    let sources = [
        ("claude", claude()),
        ("codex", codex()),
        ("opencode", opencode()),
        ("custom", custom.to_vec()),
    ];
    let mut found: Vec<(Vec<&'static str>, Server)> = Vec::new();
    for (source, servers) in sources {
        for server in servers {
            let usable = server.command.is_some() || server.url.is_some();
            let itself = server.command.as_deref().is_some_and(|command| {
                PathBuf::from(command)
                    .file_name()
                    .map(|name| name.to_os_string())
                    == own
            });
            if !valid_name(&server.name) || !usable || itself {
                continue;
            }
            match found
                .iter_mut()
                .find(|(_, known)| known.name == server.name)
            {
                Some((known, _)) => known.push(source),
                None => found.push((vec![source], server)),
            }
        }
    }
    found.sort_by(|a, b| a.1.name.to_lowercase().cmp(&b.1.name.to_lowercase()));
    found
}

pub fn list(settings: &crate::Settings) -> Vec<Listed> {
    discover(&settings.mcp_servers)
        .into_iter()
        .map(|(sources, server)| Listed {
            enabled: settings.mcp_enabled.contains(&server.name),
            target: match &server.url {
                Some(url) => url.clone(),
                None => std::iter::once(server.command.clone().unwrap_or_default())
                    .chain(server.args.iter().cloned())
                    .collect::<Vec<_>>()
                    .join(" "),
            },
            name: server.name,
            sources,
        })
        .collect()
}

pub fn enabled(settings: &crate::Settings) -> Vec<Enabled> {
    discover(&settings.mcp_servers)
        .into_iter()
        .filter(|(_, server)| settings.mcp_enabled.contains(&server.name))
        .map(|(sources, server)| Enabled {
            codex: sources.contains(&"codex"),
            server,
        })
        .collect()
}
