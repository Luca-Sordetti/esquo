use std::process::Stdio;
use std::time::Duration;

use anyhow::{Context, Result, anyhow, bail};
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::io::AsyncWriteExt;

use crate::agent::login_path;

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ImageProvider {
    #[default]
    Codex,
    OpenAi,
}

impl ImageProvider {
    pub async fn generate(
        self,
        codex: Option<std::path::PathBuf>,
        prompt: &str,
        size: &str,
        input: Option<&std::path::Path>,
        transparent: bool,
    ) -> Result<Vec<u8>> {
        match self {
            ImageProvider::Codex => {
                let codex = codex.ok_or_else(|| anyhow!("The Codex CLI was not found. Ask the user to install it or switch image generation to an OpenAI key in Settings."))?;
                let shape = match size {
                    "1536x1024" => "landscape (3:2)",
                    "1024x1536" => "portrait (2:3)",
                    _ => "square",
                };
                let mut command = tokio::process::Command::new(codex);
                #[cfg(windows)]
                command.creation_flags(0x0800_0000);
                command
                    .args([
                        "exec",
                        "--json",
                        "--skip-git-repo-check",
                        "--ignore-user-config",
                        "--disable",
                        "shell_tool",
                    ])
                    .args(input.map(|path| format!("--image={}", path.display())))
                    .args([
                        "-c",
                        "sandbox_mode=\"read-only\"",
                        "-c",
                        "approval_policy=\"never\"",
                        "-",
                    ])
                    .current_dir(std::env::temp_dir())
                    .env("PATH", login_path())
                    .stdin(Stdio::piped())
                    .stdout(Stdio::piped())
                    .stderr(Stdio::null())
                    .kill_on_drop(true);
                let request = match input {
                    Some(_) => format!(
                        "Edit the attached image with your image generation tool and produce exactly one {shape} image: {prompt}\n\nDo nothing else and do not describe the image."
                    ),
                    None => format!(
                        "Generate exactly one {shape} image with your image generation tool: {prompt}\n\nDo nothing else and do not describe the image."
                    ),
                };
                let deadline = tokio::time::Instant::now() + Duration::from_secs(300);
                for attempt in 0..2 {
                    let mut child = command.spawn().context("Could not start Codex")?;
                    if let Some(mut stdin) = child.stdin.take() {
                        stdin.write_all(request.as_bytes()).await?;
                    }
                    let output = tokio::time::timeout_at(deadline, child.wait_with_output())
                        .await
                        .context("Codex image generation timed out")??;
                    let events: Vec<Value> = String::from_utf8_lossy(&output.stdout)
                        .lines()
                        .filter_map(|line| serde_json::from_str(line).ok())
                        .collect();
                    let thread = events.iter().find_map(|event| event["thread_id"].as_str());
                    if let Some(id) = thread
                        && let Some(image) = codex_image(id)?
                    {
                        return Ok(image);
                    }
                    let failure = events.iter().rev().find(|event| {
                        matches!(event["type"].as_str(), Some("turn.failed" | "error"))
                    });
                    if let Some(event) = failure {
                        let message = event["error"]["message"]
                            .as_str()
                            .or_else(|| event["message"].as_str())
                            .unwrap_or("Image generation failed");
                        bail!("Codex: {}", message.chars().take(180).collect::<String>());
                    }
                    if thread.is_none() {
                        bail!("Codex did not start");
                    }
                    if attempt > 0 || !output.status.success() {
                        break;
                    }
                    let completed = events.iter().any(|event| event["type"] == "turn.completed");
                    let mut items = events
                        .iter()
                        .filter_map(|event| event["item"]["type"].as_str());
                    let text_only = items.clone().any(|item| item == "agent_message")
                        && items.all(|item| matches!(item, "agent_message" | "reasoning"));
                    if !completed || !text_only {
                        break;
                    }
                }
                bail!("Codex did not produce an image. Try again or change the image prompt.");
            }
            ImageProvider::OpenAi => {
                let key = crate::secret("openai")?.ok_or_else(|| anyhow!("Image generation needs an OpenAI API key. Ask the user to add one in Settings."))?;
                let request = match input {
                    Some(path) => {
                        let mime = match crate::agent::extension(path).as_str() {
                            "jpg" | "jpeg" => "image/jpeg",
                            "webp" => "image/webp",
                            _ => "image/png",
                        };
                        let mut form = reqwest::multipart::Form::new()
                            .text("model", "gpt-image-1")
                            .text("prompt", prompt.to_string())
                            .text("size", size.to_string())
                            .part(
                                "image",
                                reqwest::multipart::Part::bytes(std::fs::read(path)?)
                                    .file_name(mime.replace('/', "."))
                                    .mime_str(mime)?,
                            );
                        if transparent {
                            form = form
                                .text("background", "transparent")
                                .text("output_format", "png");
                        }
                        reqwest::Client::new()
                            .post("https://api.openai.com/v1/images/edits")
                            .multipart(form)
                    }
                    None => reqwest::Client::new()
                        .post("https://api.openai.com/v1/images/generations")
                        .json(&json!({ "model": "gpt-image-1", "prompt": prompt, "size": size })),
                };
                let response: Value = request
                    .bearer_auth(key)
                    .send()
                    .await?
                    .error_for_status()?
                    .json()
                    .await?;
                let encoded = response["data"][0]["b64_json"]
                    .as_str()
                    .ok_or_else(|| anyhow!("OpenAI returned no image"))?;
                Ok(base64::engine::general_purpose::STANDARD.decode(encoded)?)
            }
        }
    }
}

fn codex_image(thread: &str) -> Result<Option<Vec<u8>>> {
    let home = std::env::var_os("CODEX_HOME")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| std::env::home_dir().unwrap_or_default().join(".codex"));
    let entries = match std::fs::read_dir(home.join("generated_images").join(thread)) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error.into()),
    };
    let mut latest = None;
    for entry in entries {
        let entry = entry?;
        let path = entry.path();
        if crate::agent::extension(&path) != "png" {
            continue;
        }
        let metadata = entry.metadata()?;
        if !metadata.is_file() || metadata.len() == 0 {
            continue;
        }
        let modified = metadata.modified()?;
        if latest.as_ref().is_none_or(|(time, _)| modified > *time) {
            latest = Some((modified, path));
        }
    }
    Ok(latest.map(|(_, path)| std::fs::read(path)).transpose()?)
}
