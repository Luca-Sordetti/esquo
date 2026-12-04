use std::collections::HashMap;
use std::io::Read;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result};
use roxmltree::{Document, Node};

mod render;

pub const RENDER_WIDTH: f64 = 1280.0;
const MAX_IMAGE_BYTES: usize = 8 * 1024 * 1024;

pub struct Deck {
    pub text: String,
    pub images: Vec<PathBuf>,
    pub slides: Vec<String>,
    pub height: f64,
}

pub fn read(path: &Path, project: &Path) -> Result<Deck> {
    let mut archive =
        zip::ZipArchive::new(std::fs::File::open(path)?).context("Not a valid .pptx file")?;
    let mut entry = |name: &str| -> Option<Vec<u8>> {
        let mut file = archive.by_name(name).ok()?;
        let mut bytes = Vec::new();
        file.read_to_end(&mut bytes).ok()?;
        Some(bytes)
    };
    let presentation =
        String::from_utf8(entry("ppt/presentation.xml").context("Missing ppt/presentation.xml")?)?;
    let presentation_rels = relationships(
        &entry("ppt/_rels/presentation.xml.rels").unwrap_or_default(),
        "ppt",
    );
    let presentation_doc = Document::parse(&presentation)?;
    let size_node = presentation_doc
        .descendants()
        .find(|node| node.has_tag_name("sldSz"));
    let size = (
        size_node
            .and_then(|node| attribute(node, "cx"))
            .and_then(|value| value.parse::<f64>().ok())
            .unwrap_or(12192000.0),
        size_node
            .and_then(|node| attribute(node, "cy"))
            .and_then(|value| value.parse::<f64>().ok())
            .unwrap_or(6858000.0),
    );
    let order = presentation_doc
        .descendants()
        .filter(|node| node.has_tag_name("sldId"))
        .filter_map(|node| {
            let id = node
                .attributes()
                .find(|attribute| attribute.name() == "id" && attribute.namespace().is_some())?;
            presentation_rels.get(id.value()).cloned()
        })
        .collect::<Vec<_>>();
    let slug = slug(path);
    let assets = format!("assets/pptx-{slug}");
    std::fs::create_dir_all(project.join(&assets))?;
    let mut text = String::new();
    let mut images = Vec::new();
    let mut extracted: HashMap<String, String> = HashMap::new();
    let mut slides = Vec::new();
    let mut urls: HashMap<String, Option<String>> = HashMap::new();
    let rels_of = |entry: &mut dyn FnMut(&str) -> Option<Vec<u8>>, part: &str| {
        let (folder, file) = part.rsplit_once('/').unwrap_or(("", part));
        relationships(
            &entry(&format!("{folder}/_rels/{file}.rels")).unwrap_or_default(),
            folder,
        )
    };
    for (index, slide) in order.iter().enumerate() {
        let number = index + 1;
        let Some(xml) = entry(slide).and_then(|bytes| String::from_utf8(bytes).ok()) else {
            continue;
        };
        let folder = slide.rsplit_once('/').map_or("", |(folder, _)| folder);
        let file = slide
            .rsplit_once('/')
            .map_or(slide.as_str(), |(_, file)| file);
        let rels = relationships(
            &entry(&format!("{folder}/_rels/{file}.rels")).unwrap_or_default(),
            folder,
        );
        let document = Document::parse(&xml)?;
        let related = |rels: &HashMap<String, String>, folder: &str| {
            rels.values()
                .find(|target| target.contains(folder))
                .cloned()
        };
        let layout_path = related(&rels, "slideLayouts/");
        let layout_rels = layout_path
            .as_deref()
            .map(|part| rels_of(&mut entry, part))
            .unwrap_or_default();
        let master_path = related(&layout_rels, "slideMasters/");
        let master_rels = master_path
            .as_deref()
            .map(|part| rels_of(&mut entry, part))
            .unwrap_or_default();
        let read_text = |entry: &mut dyn FnMut(&str) -> Option<Vec<u8>>, part: Option<&str>| {
            part.and_then(|part| entry(part))
                .and_then(|bytes| String::from_utf8(bytes).ok())
        };
        let layout_xml = read_text(&mut entry, layout_path.as_deref());
        let master_xml = read_text(&mut entry, master_path.as_deref());
        let theme_xml = read_text(&mut entry, related(&master_rels, "theme/").as_deref());
        let layout_doc = layout_xml
            .as_deref()
            .and_then(|xml| Document::parse(xml).ok());
        let master_doc = master_xml
            .as_deref()
            .and_then(|xml| Document::parse(xml).ok());
        let theme = render::theme(theme_xml.as_deref());
        let view = render::Slide {
            slide: render::Part {
                doc: &document,
                rels: &rels,
            },
            layout: layout_doc.as_ref().map(|doc| render::Part {
                doc,
                rels: &layout_rels,
            }),
            master: master_doc.as_ref().map(|doc| render::Part {
                doc,
                rels: &master_rels,
            }),
            theme: &theme,
            size,
            width: RENDER_WIDTH,
        };
        slides.push(view.render(&mut |target: &str| {
            urls.entry(target.to_string())
                .or_insert_with(|| {
                    entry(target)
                        .filter(|bytes| bytes.len() <= MAX_IMAGE_BYTES)
                        .and_then(|bytes| render::data_url(target, &bytes))
                })
                .clone()
        }));
        text.push_str(&format!("\n<!-- Slide {number} -->\n"));
        let mut lines = Vec::new();
        for shape in document.descendants().filter(|node| {
            node.has_tag_name("sp") || node.has_tag_name("graphicFrame") || node.has_tag_name("pic")
        }) {
            if shape
                .ancestors()
                .skip(1)
                .any(|parent| parent.has_tag_name("sp"))
            {
                continue;
            }
            if shape.has_tag_name("pic") {
                let alt = shape
                    .descendants()
                    .find(|node| node.has_tag_name("cNvPr"))
                    .and_then(|node| attribute(node, "descr"))
                    .unwrap_or_default();
                let target = shape
                    .descendants()
                    .find(|node| node.has_tag_name("blip"))
                    .and_then(|node| attribute(node, "embed"))
                    .and_then(|id| rels.get(id));
                let Some(target) = target else { continue };
                let name = match extracted.get(target) {
                    Some(name) => Some(name.clone()),
                    None => {
                        let kind = target
                            .rsplit('.')
                            .next()
                            .unwrap_or_default()
                            .to_ascii_lowercase();
                        let data = entry(target).filter(|data| data.len() <= MAX_IMAGE_BYTES);
                        match (crate::agent::IMAGE_TYPES.contains(&kind.as_str()), data) {
                            (true, Some(data)) => {
                                let name = format!("{assets}/image-{}.{kind}", extracted.len() + 1);
                                let file = project.join(&name);
                                std::fs::write(&file, data)?;
                                images.push(file);
                                extracted.insert(target.clone(), name.clone());
                                Some(name)
                            }
                            _ => None,
                        }
                    }
                };
                match name {
                    Some(name) => lines.push(format!("![{alt}]({name})")),
                    None => lines.push(format!(
                        "[image: {}]",
                        if alt.is_empty() { "not attached" } else { alt }
                    )),
                }
                continue;
            }
            if let Some(table) = shape.descendants().find(|node| node.has_tag_name("tbl")) {
                let rows: Vec<Vec<String>> = table
                    .children()
                    .filter(|node| node.has_tag_name("tr"))
                    .map(|row| {
                        row.children()
                            .filter(|node| node.has_tag_name("tc"))
                            .map(|cell| paragraphs(cell).join(" ").replace('|', "\\|"))
                            .collect()
                    })
                    .collect();
                if let Some(head) = rows.first() {
                    lines.push(format!("| {} |", head.join(" | ")));
                    lines.push(format!("|{}", " --- |".repeat(head.len())));
                    for row in &rows[1..] {
                        lines.push(format!("| {} |", row.join(" | ")));
                    }
                }
                continue;
            }
            let placeholder = shape
                .descendants()
                .find(|node| node.has_tag_name("ph"))
                .map(|node| attribute(node, "type").unwrap_or("body"));
            if matches!(placeholder, Some("sldNum" | "dt" | "ftr")) {
                continue;
            }
            let content = paragraphs(shape);
            if content.is_empty() {
                continue;
            }
            match placeholder {
                Some("title" | "ctrTitle") => lines.insert(0, format!("# {}", content.join(" "))),
                Some("subTitle") => lines.push(format!("## {}", content.join(" "))),
                _ => lines.extend(content),
            }
        }
        text.push_str(&lines.join("\n"));
        let notes = rels
            .iter()
            .find(|(_, target)| target.contains("notesSlide"))
            .and_then(|(_, target)| entry(target))
            .and_then(|bytes| String::from_utf8(bytes).ok());
        if let Some(notes) = notes {
            let document = Document::parse(&notes)?;
            let content: Vec<String> = document
                .descendants()
                .filter(|node| node.has_tag_name("sp"))
                .filter(|shape| {
                    shape
                        .descendants()
                        .find(|node| node.has_tag_name("ph"))
                        .and_then(|node| attribute(node, "type"))
                        .is_none_or(|kind| kind == "body")
                })
                .flat_map(paragraphs)
                .collect();
            if !content.is_empty() {
                text.push_str(&format!("\n\nSpeaker notes: {}", content.join(" ")));
            }
        }
        text.push('\n');
    }
    Ok(Deck {
        text,
        images,
        slides,
        height: RENDER_WIDTH * size.1 / size.0,
    })
}

fn attribute<'a>(node: Node<'a, '_>, name: &str) -> Option<&'a str> {
    node.attributes()
        .find(|attribute| attribute.name() == name)
        .map(|attribute| attribute.value())
}

fn paragraphs(node: Node) -> Vec<String> {
    node.descendants()
        .filter(|node| {
            node.has_tag_name("p")
                && node
                    .tag_name()
                    .namespace()
                    .is_some_and(|namespace| namespace.ends_with("drawingml/2006/main"))
        })
        .map(|paragraph| {
            paragraph
                .descendants()
                .filter(|node| node.has_tag_name("t"))
                .filter_map(|node| node.text())
                .collect::<String>()
                .trim()
                .to_string()
        })
        .filter(|line| !line.is_empty())
        .collect()
}

fn relationships(bytes: &[u8], folder: &str) -> HashMap<String, String> {
    let Ok(xml) = std::str::from_utf8(bytes) else {
        return HashMap::new();
    };
    let Ok(document) = Document::parse(xml) else {
        return HashMap::new();
    };
    document
        .descendants()
        .filter(|node| node.has_tag_name("Relationship"))
        .filter_map(|node| {
            let target = attribute(node, "Target")?;
            let mut parts: Vec<&str> = folder.split('/').filter(|part| !part.is_empty()).collect();
            for part in target.trim_start_matches('/').split('/') {
                match part {
                    ".." => {
                        parts.pop();
                    }
                    "." => {}
                    part => parts.push(part),
                }
            }
            let path = match target.starts_with('/') {
                true => target.trim_start_matches('/').to_string(),
                false => parts.join("/"),
            };
            Some((attribute(node, "Id")?.to_string(), path))
        })
        .collect()
}

pub fn slug(path: &Path) -> String {
    path.file_stem()
        .and_then(|stem| stem.to_str())
        .unwrap_or("file")
        .chars()
        .map(|char| match char.is_ascii_alphanumeric() {
            true => char.to_ascii_lowercase(),
            false => '-',
        })
        .collect::<String>()
        .split('-')
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("-")
        .chars()
        .take(40)
        .collect()
}
