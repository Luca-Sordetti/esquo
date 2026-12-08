use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;

use anyhow::{Result, anyhow, bail};
use base64::Engine;
use serde_json::{Value, json};
use tauri::plugin::{Builder, TauriPlugin};
use tauri::{AppHandle, Manager, Webview, WebviewUrl, WebviewWindowBuilder};
use tokio::sync::oneshot;

const SCRIPT: &str = include_str!("brand.js");

type Report = Result<Value, String>;

#[derive(Default)]
pub struct Brand(Mutex<HashMap<String, oneshot::Sender<Report>>>);

pub fn plugin() -> TauriPlugin<tauri::DynRuntime> {
    Builder::new("brand")
        .invoke_handler(tauri::generate_handler![report])
        .build()
}

#[tauri::command]
fn report(app: AppHandle, webview: Webview, kit: Option<Value>, error: Option<String>) {
    let sender = app
        .state::<Brand>()
        .0
        .lock()
        .expect("brand poisoned")
        .remove(webview.label());
    if let Some(sender) = sender {
        let _ =
            sender.send(kit.ok_or_else(|| error.unwrap_or_else(|| "The page sent nothing".into())));
    }
}

async fn image(client: &reqwest::Client, url: &str) -> Option<Value> {
    let response = client.get(url).send().await.ok()?.error_for_status().ok()?;
    let kind = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default()
        .split(';')
        .next()
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase();
    let extension = match kind.as_str() {
        "image/png" => "png",
        "image/jpeg" | "image/jpg" => "jpg",
        "image/webp" => "webp",
        "image/gif" => "gif",
        "image/svg+xml" => "svg",
        _ => return None,
    };
    let bytes = response.bytes().await.ok()?;
    Some(
        json!({ "extension": extension, "data": base64::engine::general_purpose::STANDARD.encode(bytes) }),
    )
}

pub async fn extract(app: &AppHandle, url: &str) -> Result<Value> {
    let url = crate::web::parse(url)?;
    let label = format!("brand-{}", &uuid::Uuid::new_v4().simple().to_string()[..12]);
    let (sender, receiver) = oneshot::channel();
    app.state::<Brand>()
        .0
        .lock()
        .expect("brand poisoned")
        .insert(label.clone(), sender);
    let window = WebviewWindowBuilder::new(app, &label, WebviewUrl::External(url))
        .visible(false)
        .inner_size(1440.0, 900.0)
        .initialization_script(SCRIPT)
        .build();
    let result = match window {
        Ok(_) => tokio::time::timeout(Duration::from_secs(45), receiver).await,
        Err(error) => {
            app.state::<Brand>()
                .0
                .lock()
                .expect("brand poisoned")
                .remove(&label);
            return Err(error.into());
        }
    };
    app.state::<Brand>()
        .0
        .lock()
        .expect("brand poisoned")
        .remove(&label);
    if let Some(window) = app.get_webview_window(&label) {
        let _ = window.close();
    }
    let mut kit = match result {
        Ok(Ok(Ok(kit))) => kit,
        Ok(Ok(Err(error))) => bail!(error),
        _ => bail!("The site did not load in time"),
    };
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .user_agent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15")
        .build()
        .map_err(|error| anyhow!(error))?;
    let logo = match (kit["logo"]["svg"].as_str(), kit["logo"]["url"].as_str()) {
        (Some(svg), _) => Some(
            json!({ "extension": "svg", "data": base64::engine::general_purpose::STANDARD.encode(svg) }),
        ),
        (None, Some(url)) => image(&client, url).await,
        _ => None,
    };
    let icon = match kit["icon"].as_str() {
        Some(url) => image(&client, url).await,
        None => None,
    };
    kit["logo"] = logo.unwrap_or(Value::Null);
    kit["icon"] = icon.unwrap_or(Value::Null);
    Ok(kit)
}
