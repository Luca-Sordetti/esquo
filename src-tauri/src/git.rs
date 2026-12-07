use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Serialize)]
pub struct Branches {
    current: String,
    branches: Vec<String>,
}

fn repository(path: &Path) -> Option<PathBuf> {
    path.ancestors()
        .find(|dir| dir.join(".git").exists())
        .map(Path::to_path_buf)
}

async fn git(dir: &Path, args: &[&str]) -> Result<String, String> {
    let mut command = tokio::process::Command::new("git");
    #[cfg(windows)]
    command.creation_flags(0x0800_0000);
    let output = command
        .arg("-C")
        .arg(dir)
        .args(args)
        .output()
        .await
        .map_err(|error| error.to_string())?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

#[tauri::command]
pub async fn git_branches(path: PathBuf) -> Result<Option<Branches>, String> {
    let Some(dir) = repository(&path) else {
        return Ok(None);
    };
    let mut current = git(&dir, &["branch", "--show-current"]).await?;
    if current.is_empty() {
        current = git(&dir, &["rev-parse", "--short", "HEAD"]).await?;
    }
    let list = git(
        &dir,
        &[
            "for-each-ref",
            "--sort=-committerdate",
            "--format=%(refname:short)",
            "refs/heads",
        ],
    )
    .await?;
    Ok(Some(Branches {
        current,
        branches: list.lines().map(str::to_string).collect(),
    }))
}

#[tauri::command]
pub async fn git_switch(path: PathBuf, branch: String) -> Result<(), String> {
    if branch.starts_with('-') {
        return Err("Invalid branch name".to_string());
    }
    let dir = repository(&path).ok_or("Not a Git repository")?;
    git(&dir, &["switch", &branch]).await.map(|_| ())
}
