use anyhow::{Result, bail};
use serde::Serialize;
use serde_json::{Value, json};
use std::path::Path;

const FONT_CACHE_SECONDS: u64 = 7 * 24 * 3600;

#[derive(Serialize, serde::Deserialize, Clone)]
pub struct Font {
    pub family: String,
    pub category: String,
    pub spec: String,
}

pub async fn search_icons(query: &str, set: Option<&str>) -> Result<Vec<String>> {
    let mut url = reqwest::Url::parse("https://api.iconify.design/search")?;
    url.query_pairs_mut()
        .append_pair("query", query)
        .append_pair("limit", "96");
    if let Some(set) = set.filter(|set| !set.is_empty()) {
        url.query_pairs_mut().append_pair("prefixes", set);
    }
    let response: Value = reqwest::get(url).await?.error_for_status()?.json().await?;
    Ok(response["icons"]
        .as_array()
        .map(|icons| {
            icons
                .iter()
                .filter_map(|icon| icon.as_str().map(str::to_string))
                .collect()
        })
        .unwrap_or_default())
}

pub async fn icon_svg(name: &str) -> Result<String> {
    let valid = |part: &str| {
        !part.is_empty()
            && part
                .chars()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
    };
    let Some((set, icon)) = name
        .split_once(':')
        .filter(|(set, icon)| valid(set) && valid(icon))
    else {
        bail!("Icon names look like `lucide:home` (set:name)");
    };
    let svg = reqwest::get(format!("https://api.iconify.design/{set}/{icon}.svg"))
        .await?
        .error_for_status()?
        .text()
        .await?;
    if !svg.trim_start().starts_with("<svg") {
        bail!("Icon `{name}` does not exist; search for it with search_icons");
    }
    Ok(svg)
}

pub fn svg_node(svg: &str, class: &str) -> Result<Value> {
    fn convert(node: roxmltree::Node, root: bool) -> Value {
        let mut attrs = serde_json::Map::new();
        for attribute in node.attributes() {
            if root && matches!(attribute.name(), "width" | "height") {
                continue;
            }
            attrs.insert(attribute.name().to_string(), json!(attribute.value()));
        }
        let children: Vec<Value> = node
            .children()
            .filter(|child| child.is_element())
            .map(|child| convert(child, false))
            .collect();
        let mut value = json!({ "tag": node.tag_name().name(), "attrs": attrs });
        if !children.is_empty() {
            value["children"] = json!(children);
        }
        value
    }
    let document = roxmltree::Document::parse(svg)?;
    let mut node = convert(document.root_element(), true);
    node["class"] = json!(class);
    Ok(node)
}

pub async fn fonts(data: &Path) -> Result<Vec<Font>> {
    let cache = data.join("google-fonts.json");
    let fresh = std::fs::metadata(&cache)
        .and_then(|meta| meta.modified())
        .ok()
        .and_then(|modified| modified.elapsed().ok())
        .is_some_and(|age| age.as_secs() < FONT_CACHE_SECONDS);
    if fresh && let Some(fonts) = crate::read_json::<Vec<Font>>(&cache) {
        return Ok(fonts);
    }
    let body = reqwest::get("https://fonts.google.com/metadata/fonts")
        .await?
        .error_for_status()?
        .text()
        .await?;
    let metadata: Value = serde_json::from_str(body.trim_start_matches(")]}'").trim_start())?;
    let mut list: Vec<(i64, Font)> = metadata["familyMetadataList"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|item| {
            let family = item["family"].as_str()?.to_string();
            let axis = item["axes"]
                .as_array()
                .into_iter()
                .flatten()
                .find(|axis| axis["tag"] == "wght");
            let spec = match axis {
                Some(axis) => format!(
                    "wght@{}..{}",
                    axis["min"].as_f64()? as i64,
                    axis["max"].as_f64()? as i64
                ),
                None => {
                    let mut weights: Vec<i64> = item["fonts"]
                        .as_object()?
                        .keys()
                        .filter_map(|key| key.parse().ok())
                        .collect();
                    weights.sort();
                    weights.dedup();
                    if weights.is_empty() {
                        weights.push(400);
                    }
                    format!(
                        "wght@{}",
                        weights
                            .iter()
                            .map(i64::to_string)
                            .collect::<Vec<_>>()
                            .join(";")
                    )
                }
            };
            Some((
                item["popularity"].as_i64().unwrap_or(i64::MAX),
                Font {
                    family,
                    category: item["category"]
                        .as_str()
                        .unwrap_or("Sans Serif")
                        .to_string(),
                    spec,
                },
            ))
        })
        .collect();
    list.sort_by_key(|(popularity, _)| *popularity);
    let fonts: Vec<Font> = list.into_iter().map(|(_, font)| font).collect();
    if fonts.is_empty() {
        bail!("Google Fonts returned no families");
    }
    let _ = crate::write_json(&cache, &fonts);
    Ok(fonts)
}
