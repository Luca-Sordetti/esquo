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
                let mut child = command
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
                    .kill_on_drop(true)
                    .spawn()
                    .context("Could not start Codex")?;
                if let Some(mut stdin) = child.stdin.take() {
                    stdin
                        .write_all(match input {
                            Some(_) => format!("Edit the attached image with your image generation tool and produce exactly one {shape} image: {prompt}\n\nDo nothing else and do not describe the image."),
                            None => format!("Generate exactly one {shape} image with your image generation tool: {prompt}\n\nDo nothing else and do not describe the image."),
                        }.as_bytes())
                        .await?;
                }
                let output =
                    tokio::time::timeout(Duration::from_secs(300), child.wait_with_output())
                        .await
                        .context("Codex image generation timed out")??;
                let events: Vec<Value> = String::from_utf8_lossy(&output.stdout)
                    .lines()
                    .filter_map(|line| serde_json::from_str(line).ok())
                    .collect();
                let thread = events
                    .iter()
                    .find_map(|event| event["thread_id"].as_str())
                    .ok_or_else(|| anyhow!("Codex did not start"))?;
                let home = std::env::var_os("CODEX_HOME")
                    .map(std::path::PathBuf::from)
                    .unwrap_or_else(|| std::env::home_dir().unwrap_or_default().join(".codex"));
                let image = std::fs::read_dir(home.join("generated_images").join(thread))
                    .into_iter()
                    .flatten()
                    .flatten()
                    .filter_map(|entry| {
                        Some((entry.metadata().ok()?.modified().ok()?, entry.path()))
                    })
                    .max_by_key(|(modified, _)| *modified)
                    .map(|(_, path)| path);
                let Some(image) = image else {
                    let reply = events
                        .iter()
                        .filter_map(|event| event["item"]["text"].as_str())
                        .last()
                        .unwrap_or("no reply");
                    bail!("Codex returned no image: {reply}");
                };
                Ok(std::fs::read(image)?)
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
