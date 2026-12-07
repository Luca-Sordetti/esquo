use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

use ::image::{DynamicImage, ImageDecoder, ImageFormat, ImageReader};
use tauri::http::{Request, Response, StatusCode, header};
use tauri::{AppHandle, Manager};
use tokio::sync::Semaphore;

static DECODES: LazyLock<Semaphore> = LazyLock::new(|| {
    Semaphore::new(std::thread::available_parallelism().map_or(4, |count| count.get()))
});

enum Lookup {
    Done(Vec<u8>, &'static str),
    Miss(Vec<u8>, &'static str, PathBuf),
}

pub async fn respond(app: AppHandle, request: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let raw = request.uri().path().as_bytes();
    let path = PathBuf::from(
        percent_encoding::percent_decode(raw.strip_prefix(b"/").unwrap_or(raw))
            .decode_utf8_lossy()
            .to_string(),
    );
    let width = request
        .uri()
        .query()
        .and_then(|query| query.split('&').find_map(|pair| pair.strip_prefix("w=")))
        .and_then(|value| value.parse::<u32>().ok())
        .unwrap_or(1024)
        .clamp(1, 4096);
    if !app.asset_protocol_scope().is_allowed(&path) {
        return status(StatusCode::FORBIDDEN);
    }
    let cache = app
        .path()
        .app_cache_dir()
        .ok()
        .map(|dir| dir.join("thumbs"));
    let lookup = tauri::async_runtime::spawn_blocking(move || lookup(&path, width, cache)).await;
    let (bytes, mime) = match lookup {
        Ok(Some(Lookup::Done(bytes, mime))) => (bytes, mime),
        Ok(Some(Lookup::Miss(bytes, mime, file))) => {
            let _permit = DECODES.acquire().await;
            match tauri::async_runtime::spawn_blocking(move || render(bytes, mime, width, &file))
                .await
            {
                Ok(result) => result,
                Err(_) => return status(StatusCode::INTERNAL_SERVER_ERROR),
            }
        }
        Ok(None) => return status(StatusCode::NOT_FOUND),
        Err(_) => return status(StatusCode::INTERNAL_SERVER_ERROR),
    };
    Response::builder()
        .header(header::CONTENT_TYPE, mime)
        .header(header::CACHE_CONTROL, "public, max-age=3600")
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .body(bytes)
        .unwrap_or_else(|_| status(StatusCode::INTERNAL_SERVER_ERROR))
}

fn status(code: StatusCode) -> Response<Vec<u8>> {
    let mut response = Response::new(Vec::new());
    *response.status_mut() = code;
    response.headers_mut().insert(
        header::ACCESS_CONTROL_ALLOW_ORIGIN,
        header::HeaderValue::from_static("*"),
    );
    response
}

fn lookup(path: &Path, width: u32, cache: Option<PathBuf>) -> Option<Lookup> {
    let meta = std::fs::metadata(path).ok().filter(|meta| meta.is_file())?;
    let mime = crate::preview::mime(path);
    if !matches!(
        mime,
        "image/jpeg" | "image/png" | "image/webp" | "image/gif"
    ) {
        return std::fs::read(path)
            .ok()
            .map(|bytes| Lookup::Done(bytes, mime));
    }
    let mut hasher = DefaultHasher::new();
    (path, meta.len(), meta.modified().ok(), width).hash(&mut hasher);
    let file = cache.map(|dir| dir.join(format!("{:016x}", hasher.finish())));
    if let Some(file) = &file {
        for (extension, cached) in [("jpg", "image/jpeg"), ("png", "image/png")] {
            if let Ok(bytes) = std::fs::read(file.with_extension(extension)) {
                return Some(Lookup::Done(bytes, cached));
            }
        }
    }
    let bytes = std::fs::read(path).ok()?;
    let small = ImageReader::new(Cursor::new(&bytes))
        .with_guessed_format()
        .ok()
        .and_then(|reader| reader.into_dimensions().ok())
        .is_none_or(|(original, _)| original <= width);
    match file {
        Some(file) if !small => Some(Lookup::Miss(bytes, mime, file)),
        _ => Some(Lookup::Done(bytes, mime)),
    }
}

fn decode_image(bytes: &[u8]) -> Option<DynamicImage> {
    ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .ok()
        .and_then(|reader| reader.into_decoder().ok())
        .and_then(|mut decoder| {
            let orientation = decoder.orientation().ok();
            let mut image = DynamicImage::from_decoder(decoder).ok()?;
            if let Some(orientation) = orientation {
                image.apply_orientation(orientation);
            }
            Some(image)
        })
}

fn encode_and_cache(thumb: &DynamicImage, file: &Path) -> Option<(Vec<u8>, &'static str)> {
    let mut out = Cursor::new(Vec::new());
    let (encoded, extension, thumb_mime) = if thumb.color().has_alpha() {
        (
            thumb.write_to(&mut out, ImageFormat::Png).is_ok(),
            "png",
            "image/png",
        )
    } else {
        let encoder = ::image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 80);
        (
            thumb.to_rgb8().write_with_encoder(encoder).is_ok(),
            "jpg",
            "image/jpeg",
        )
    };
    if !encoded {
        return None;
    }
    let out = out.into_inner();
    let target = file.with_extension(extension);
    let temp = file.with_extension(format!("{extension}.{}", uuid::Uuid::new_v4()));
    if file
        .parent()
        .is_some_and(|dir| std::fs::create_dir_all(dir).is_ok())
        && std::fs::write(&temp, &out).is_ok()
        && std::fs::rename(&temp, &target).is_err()
    {
        let _ = std::fs::remove_file(&temp);
    }
    Some((out, thumb_mime))
}

fn render(bytes: Vec<u8>, mime: &'static str, width: u32, file: &Path) -> (Vec<u8>, &'static str) {
    let Some(image) = decode_image(&bytes) else {
        return (bytes, mime);
    };
    let thumb = image.thumbnail(width, u32::MAX);
    encode_and_cache(&thumb, file).unwrap_or((bytes, mime))
}

const ATLAS_COLUMNS: usize = 16;
static ATLAS: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[tauri::command]
pub async fn thumb_atlas(
    app: AppHandle,
    paths: Vec<PathBuf>,
    size: u32,
) -> Result<tauri::ipc::Response, String> {
    let size = size.clamp(8, 128);
    if paths.is_empty() || paths.len() > 256 {
        return Err("An atlas holds 1 to 256 images".into());
    }
    let scope = app.asset_protocol_scope();
    let allowed: Vec<bool> = paths.iter().map(|path| scope.is_allowed(path)).collect();
    let cache = app
        .path()
        .app_cache_dir()
        .ok()
        .map(|dir| dir.join("thumbs"));
    tauri::async_runtime::spawn_blocking(move || {
        let _one = ATLAS
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let cell = size as usize;
        let columns = if paths.len() < ATLAS_COLUMNS {
            paths.len()
        } else {
            ATLAS_COLUMNS
        };
        let rows = paths.len().div_ceil(columns);
        let head = paths.len() * 4;
        let stride = columns * cell * 4;
        let mut out = vec![0u8; head + rows * cell * stride];
        let threads = std::thread::available_parallelism().map_or(4, |count| count.get());
        let share = paths.len().div_ceil(threads);
        let cells: Vec<Option<::image::RgbaImage>> = std::thread::scope(|scope| {
            let workers: Vec<_> = paths
                .chunks(share)
                .zip(allowed.chunks(share))
                .map(|(paths, allowed)| {
                    let cache = cache.clone();
                    scope.spawn(move || {
                        paths
                            .iter()
                            .zip(allowed)
                            .map(|(path, allowed)| {
                                if !allowed {
                                    return None;
                                }
                                let thumb = match lookup(path, size, cache.clone())? {
                                    Lookup::Done(bytes, _) => {
                                        let image = decode_image(&bytes)?;
                                        if image.width() <= size && image.height() <= size {
                                            image
                                        } else {
                                            image.thumbnail(size, size)
                                        }
                                    }
                                    Lookup::Miss(bytes, _, file) => {
                                        let image = decode_image(&bytes)?;
                                        let thumb = image.thumbnail(size, size);
                                        let _ = encode_and_cache(&thumb, &file);
                                        thumb
                                    }
                                };
                                Some(thumb.to_rgba8())
                            })
                            .collect::<Vec<_>>()
                    })
                })
                .collect();
            workers
                .into_iter()
                .flat_map(|worker| worker.join().unwrap_or_default())
                .collect()
        });
        for (index, image) in cells.iter().enumerate() {
            let Some(image) = image else { continue };
            let (width, height) = (image.width() as usize, image.height() as usize);
            out[index * 4..index * 4 + 2].copy_from_slice(&(width as u16).to_le_bytes());
            out[index * 4 + 2..index * 4 + 4].copy_from_slice(&(height as u16).to_le_bytes());
            let left = (index % columns) * cell * 4;
            let top = (index / columns) * cell;
            for (row, line) in image.as_raw().chunks_exact(width * 4).enumerate() {
                let start = head + (top + row) * stride + left;
                out[start..start + line.len()].copy_from_slice(line);
            }
        }
        tauri::ipc::Response::new(out)
    })
    .await
    .map_err(|error| error.to_string())
}
