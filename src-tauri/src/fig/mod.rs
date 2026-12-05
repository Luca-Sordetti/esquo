mod convert;
mod kiwi;

pub use convert::{Page, Root};

use anyhow::{Context, Result};
use std::collections::HashMap;
use std::io::Read;
use std::path::Path;

pub struct Imported {
    pub pages: Vec<Page>,
    pub fonts: Vec<String>,
}

fn extension(head: &[u8]) -> Option<&'static str> {
    match head {
        [0x89, b'P', b'N', b'G', ..] => Some("png"),
        [0xff, 0xd8, ..] => Some("jpg"),
        [b'G', b'I', b'F', ..] => Some("gif"),
        [
            b'R',
            b'I',
            b'F',
            b'F',
            _,
            _,
            _,
            _,
            b'W',
            b'E',
            b'B',
            b'P',
            ..,
        ] => Some("webp"),
        _ => None,
    }
}

pub fn read(path: &Path, project: &Path) -> Result<Imported> {
    let mut zip = zip::ZipArchive::new(std::fs::File::open(path)?).ok();
    let canvas = match zip.as_mut() {
        Some(zip) => {
            let mut bytes = Vec::new();
            zip.by_name("canvas.fig")
                .context("The .fig file has no canvas")?
                .read_to_end(&mut bytes)?;
            bytes
        }
        None => std::fs::read(path)?,
    };
    let message = kiwi::decode(&canvas)?;
    let mut extensions = HashMap::new();
    if let Some(zip) = zip.as_mut() {
        for index in 0..zip.len() {
            let mut entry = zip.by_index(index)?;
            let Some(hash) = entry
                .name()
                .ok()
                .and_then(|name| name.strip_prefix("images/").map(str::to_string))
            else {
                continue;
            };
            let mut head = [0u8; 12];
            if entry.read_exact(&mut head).is_ok()
                && let Some(kind) = extension(&head)
            {
                extensions.insert(hash, kind.to_string());
            }
        }
    }
    let folder = format!("assets/figma-{}", crate::pptx::slug(path));
    let mut converter = convert::Converter::new(&message, folder.clone(), extensions.clone());
    let pages = converter.pages();
    if let Some(zip) = zip.as_mut()
        && !converter.images.is_empty()
    {
        std::fs::create_dir_all(project.join(&folder))?;
        for hash in &converter.images {
            let mut bytes = Vec::new();
            zip.by_name(&format!("images/{hash}"))?
                .read_to_end(&mut bytes)?;
            std::fs::write(
                project
                    .join(&folder)
                    .join(format!("{hash}.{}", extensions[hash])),
                bytes,
            )?;
        }
    }
    Ok(Imported {
        pages,
        fonts: converter.fonts.into_iter().collect(),
    })
}
