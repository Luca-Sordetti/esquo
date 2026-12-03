use std::path::Path;

use anyhow::{Result, anyhow, bail};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::doc::store::Project;
use crate::preview;

#[derive(Serialize, Deserialize)]
struct Share {
    id: String,
    secret: String,
    #[serde(default)]
    url: String,
}

fn service() -> String {
    std::env::var("UI_DESIGNER_SHARE_URL")
        .ok()
        .filter(|url| !url.is_empty())
        .unwrap_or_else(|| "https://ui.luca-sordetti.com".to_string())
        .trim_end_matches('/')
        .to_string()
}

pub fn link(dir: &Path) -> Option<String> {
    crate::read_json::<Share>(&dir.join("share.json"))
        .map(|share| share.url)
        .filter(|url| !url.is_empty())
}

async fn check(response: reqwest::Response) -> Result<reqwest::Response> {
    if response.status().is_success() {
        return Ok(response);
    }
    let status = response.status();
    let body: Value = response.json().await.unwrap_or_default();
    match body["error"].as_str() {
        Some(message) => bail!("{message}"),
        None => bail!("The share service answered {status}"),
    }
}

async fn create(client: &reqwest::Client, base: &str, dir: &Path) -> Result<Share> {
    let share: Share = check(client.post(format!("{base}/api/shares")).send().await?)
        .await?
        .json()
        .await?;
    crate::write_json(&dir.join("share.json"), &share)?;
    Ok(share)
}

pub async fn publish(project: &Project) -> Result<String> {
    let base = service();
    let document = &project.document;
    let pages: Vec<(String, String)> = document
        .roots()
        .into_iter()
        .filter_map(|(id, _, _)| preview::page(document, &id, false).map(|(html, _)| (id, html)))
        .collect();
    if pages.is_empty() {
        bail!("Nothing to share yet: add a frame first");
    }
    let assets_dir = project.dir.join("assets").canonicalize()?;
    let mut assets: Vec<String> = Vec::new();
    for (_, html) in &pages {
        for (index, _) in html.match_indices("assets/") {
            if !matches!(
                html[..index].chars().last(),
                Some('"' | '\'' | '(' | ' ' | ',')
            ) {
                continue;
            }
            let path: String = html[index..]
                .chars()
                .take_while(|c| {
                    !matches!(c, '"' | '\'' | '(' | ')' | ',' | '&' | '<' | '>')
                        && !c.is_whitespace()
                })
                .collect();
            let inside = project
                .dir
                .join(&path)
                .canonicalize()
                .is_ok_and(|file| file.starts_with(&assets_dir) && file.is_file());
            if inside && !assets.contains(&path) {
                assets.push(path);
            }
        }
    }

    let client = reqwest::Client::new();
    let mut share = match crate::read_json::<Share>(&project.dir.join("share.json")) {
        Some(share) => share,
        None => create(&client, &base, &project.dir).await?,
    };
    let mut files = vec![(
        "tailwind.js".to_string(),
        "text/javascript",
        preview::TAILWIND.as_bytes().to_vec(),
    )];
    files.extend(
        pages
            .into_iter()
            .map(|(id, html)| (id, "text/html", html.into_bytes())),
    );
    let name = project.meta.lock().expect("meta poisoned").name.clone();
    files.push((
        "index".to_string(),
        "text/html",
        preview::overview(document, &name).into_bytes(),
    ));
    for path in &assets {
        files.push((
            path.clone(),
            preview::mime(Path::new(path)),
            std::fs::read(project.dir.join(path))?,
        ));
    }
    let mut index = 0;
    while let Some((path, mime, bytes)) = files.get(index) {
        let encoded: String = path
            .split('/')
            .map(|segment| {
                segment
                    .bytes()
                    .map(|byte| match byte {
                        b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                            (byte as char).to_string()
                        }
                        _ => format!("%{byte:02X}"),
                    })
                    .collect::<String>()
            })
            .collect::<Vec<_>>()
            .join("/");
        let response = client
            .put(format!("{base}/api/shares/{}/files/{encoded}", share.id))
            .bearer_auth(&share.secret)
            .header(reqwest::header::CONTENT_TYPE, *mime)
            .body(bytes.clone())
            .send()
            .await?;
        if response.status() == reqwest::StatusCode::NOT_FOUND && index == 0 {
            share = create(&client, &base, &project.dir).await?;
            continue;
        }
        check(response).await?;
        index += 1;
    }
    let committed: Value = check(
        client
            .post(format!("{base}/api/shares/{}/commit", share.id))
            .bearer_auth(&share.secret)
            .json(&json!({ "files": files.iter().map(|(path, _, _)| path).collect::<Vec<_>>(), "start": "index" }))
            .send()
            .await?,
    )
    .await?
    .json()
    .await?;
    share.url = committed["url"]
        .as_str()
        .ok_or_else(|| anyhow!("The share service gave no link"))?
        .to_string();
    crate::write_json(&project.dir.join("share.json"), &share)?;
    Ok(share.url)
}

pub async fn unpublish(project: &Project) -> Result<()> {
    let Some(share) = crate::read_json::<Share>(&project.dir.join("share.json")) else {
        return Ok(());
    };
    let response = reqwest::Client::new()
        .delete(format!("{}/api/shares/{}", service(), share.id))
        .bearer_auth(&share.secret)
        .send()
        .await?;
    if response.status() != reqwest::StatusCode::NOT_FOUND {
        check(response).await?;
    }
    std::fs::remove_file(project.dir.join("share.json"))?;
    Ok(())
}
