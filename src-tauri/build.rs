fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .plugin(
                "url-import",
                tauri_build::InlinedPlugin::new().commands(&["step", "capture"]),
            )
            .plugin(
                "brand",
                tauri_build::InlinedPlugin::new().commands(&["report"]),
            ),
    )
    .expect("failed to run tauri build");
}
