use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, LogicalPosition, LogicalSize, Manager, Runtime, Window};

#[derive(Clone, Copy, Default, Serialize, Deserialize)]
pub struct Placement {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    maximized: bool,
    fullscreen: bool,
}

#[derive(Default)]
pub struct Saved(Mutex<Option<Placement>>);

fn path<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    app.path()
        .app_data_dir()
        .ok()
        .map(|dir| dir.join("window.json"))
}

pub fn restore<R: Runtime>(app: &AppHandle<R>) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let placement = path(app)
        .and_then(|path| std::fs::read(path).ok())
        .and_then(|bytes| serde_json::from_slice::<Placement>(&bytes).ok());
    if let Some(placement) =
        placement.filter(|placement| placement.width > 0.0 && placement.height > 0.0)
    {
        let reachable = window
            .available_monitors()
            .unwrap_or_default()
            .iter()
            .any(|monitor| {
                let scale = monitor.scale_factor();
                let origin = monitor.position().to_logical::<f64>(scale);
                let size = monitor.size().to_logical::<f64>(scale);
                let (x, y) = (placement.x + placement.width / 2.0, placement.y + 10.0);
                x >= origin.x
                    && x < origin.x + size.width
                    && y >= origin.y
                    && y < origin.y + size.height
            });
        if reachable {
            let _ = window.set_size(LogicalSize::new(placement.width, placement.height));
            let _ = window.set_position(LogicalPosition::new(placement.x, placement.y));
            if placement.maximized {
                let _ = window.maximize();
            }
            if placement.fullscreen {
                let _ = window.set_fullscreen(true);
            }
            *app.state::<Saved>()
                .0
                .lock()
                .expect("window state poisoned") = Some(placement);
        }
    }
    let _ = window.show();
    let _ = window.set_focus();
}

pub fn track<R: Runtime>(window: &Window<R>) {
    if window.label() != "main" || window.is_minimized().unwrap_or(true) {
        return;
    }
    let maximized = window.is_maximized().unwrap_or(false);
    let fullscreen = window.is_fullscreen().unwrap_or(false);
    let state = window.state::<Saved>();
    let mut saved = state.0.lock().expect("window state poisoned");
    let mut placement = saved.unwrap_or_default();
    placement.maximized = maximized;
    placement.fullscreen = fullscreen;
    if !maximized && !fullscreen {
        let scale = window.scale_factor().unwrap_or(1.0);
        let (Ok(position), Ok(size)) = (window.outer_position(), window.inner_size()) else {
            return;
        };
        let position = position.to_logical::<f64>(scale);
        let size = size.to_logical::<f64>(scale);
        placement.x = position.x;
        placement.y = position.y;
        placement.width = size.width;
        placement.height = size.height;
    }
    *saved = Some(placement);
}

pub fn save<R: Runtime>(app: &AppHandle<R>) {
    let placement = *app
        .state::<Saved>()
        .0
        .lock()
        .expect("window state poisoned");
    let (Some(placement), Some(path)) = (placement, path(app)) else {
        return;
    };
    if let Ok(json) = serde_json::to_vec(&placement) {
        let _ = std::fs::write(path, json);
    }
}
