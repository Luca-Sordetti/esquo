use std::collections::HashMap;
use std::fs::{File, OpenOptions};
use std::io::{Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock, Weak};
use std::time::Duration;

use anyhow::{Result, anyhow, bail};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::ipc::{Channel, InvokeResponseBody};
use yrs::updates::decoder::Decode;
use yrs::{Origin, ReadTxn, StateVector, Transact, UndoManager, Update};

use super::{AGENT, Document, EditReport, LAYOUT, LOAD, LOCAL, REMOTE};

const COMPACT_AFTER: usize = 300;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectMeta {
    pub id: String,
    pub name: String,
    pub created: u64,
    pub updated: u64,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub path: PathBuf,
}

const KEEP_CHECKPOINTS: usize = 30;

#[derive(Clone, Serialize, Deserialize)]
pub struct Checkpoint {
    pub id: String,
    pub label: String,
    pub created: u64,
}

struct Log {
    file: File,
    entries: usize,
}

pub struct Project {
    pub meta: Mutex<ProjectMeta>,
    pub dir: PathBuf,
    pub document: Document,
    edit: Mutex<UndoManager>,
    log: Arc<Mutex<Log>>,
    subscribers: Arc<Mutex<Vec<Channel>>>,
    outbox: Arc<Mutex<Option<tokio::sync::mpsc::UnboundedSender<Vec<u8>>>>>,
    this: OnceLock<Weak<Project>>,
    preview_queued: AtomicBool,
}

impl Project {
    fn open(dir: PathBuf) -> Result<Self> {
        let meta = ProjectMeta {
            path: dir.clone(),
            ..crate::read_json(&dir.join("project.json"))
                .ok_or_else(|| anyhow!("Project not found"))?
        };
        let document = Document::new();
        let log_path = dir.join("updates.log");
        let bytes = std::fs::read(&log_path).unwrap_or_default();
        let mut cursor = 0;
        let mut entries = 0;
        {
            let mut txn = document.doc.transact_mut_with(LOAD);
            if let Ok(snapshot) = std::fs::read(dir.join("snapshot.bin")) {
                txn.apply_update(Update::decode_v1(&snapshot)?)?;
            }
            while cursor + 4 <= bytes.len() {
                let size = u32::from_le_bytes(bytes[cursor..cursor + 4].try_into()?) as usize;
                let Some(frame) = bytes.get(cursor + 4..cursor + 4 + size) else {
                    break;
                };
                txn.apply_update(Update::decode_v1(frame)?)?;
                cursor += 4 + size;
                entries += 1;
            }
        }
        let mut file = OpenOptions::new()
            .create(true)
            .truncate(false)
            .write(true)
            .open(&log_path)?;
        file.set_len(cursor as u64)?;
        file.seek(SeekFrom::End(0))?;
        let log = Arc::new(Mutex::new(Log { file, entries }));
        let subscribers: Arc<Mutex<Vec<Channel>>> = Arc::default();
        let outbox: Arc<Mutex<Option<tokio::sync::mpsc::UnboundedSender<Vec<u8>>>>> =
            Arc::default();
        let (writer, listeners, sender) = (log.clone(), subscribers.clone(), outbox.clone());
        let remote = Origin::from(REMOTE);
        document
            .doc
            .observe_update_v1("persist", move |txn, event| {
                if txn.origin() != Some(&remote)
                    && let Some(sender) = sender.lock().expect("outbox poisoned").as_ref()
                {
                    let _ = sender.send(event.update.clone());
                }
                let mut log = writer.lock().expect("log poisoned");
                let size = (event.update.len() as u32).to_le_bytes();
                if log
                    .file
                    .write_all(&size)
                    .and_then(|_| log.file.write_all(&event.update))
                    .is_ok()
                {
                    log.entries += 1;
                }
                listeners
                    .lock()
                    .expect("subscribers poisoned")
                    .retain(|channel| {
                        channel
                            .send(InvokeResponseBody::Raw(event.update.clone()))
                            .is_ok()
                    });
            })
            .map_err(|error| anyhow!("Could not observe the document: {error:?}"))?;
        {
            let mut txn = document.doc.transact_mut_with(LAYOUT);
            document.organize(&mut txn);
        }
        let mut undo = UndoManager::new();
        let (nodes, root, pages, tokens) = document.scopes();
        undo.expand_scope(&document.doc, nodes);
        undo.expand_scope(&document.doc, root);
        undo.expand_scope(&document.doc, pages);
        undo.expand_scope(&document.doc, tokens);
        undo.include_origin(Origin::from(LOCAL));
        undo.include_origin(Origin::from(AGENT));
        Ok(Self {
            meta: Mutex::new(meta),
            dir,
            document,
            edit: Mutex::new(undo),
            log,
            subscribers,
            outbox,
            this: OnceLock::new(),
            preview_queued: AtomicBool::new(false),
        })
    }

    pub fn subscribe(&self, channel: Channel) -> Vec<u8> {
        let _edit = self.edit.lock().expect("edit poisoned");
        self.subscribers
            .lock()
            .expect("subscribers poisoned")
            .push(channel);
        self.document
            .doc
            .transact()
            .encode_state_as_update_v1(&StateVector::default())
    }

    pub fn edit(&self, ops: Vec<Value>, origin: &str) -> EditReport {
        let report = {
            let mut undo = self.edit.lock().expect("edit poisoned");
            let report = {
                let mut txn = self.document.doc.transact_mut_with(origin);
                self.document.apply(&mut txn, ops)
            };
            undo.reset();
            report
        };
        self.touch();
        self.compact();
        report
    }

    pub fn connect(&self, sender: Option<tokio::sync::mpsc::UnboundedSender<Vec<u8>>>) {
        *self.outbox.lock().expect("outbox poisoned") = sender;
    }

    pub fn apply_remote(&self, update: &[u8]) -> Result<()> {
        let update = Update::decode_v1(update)?;
        {
            let _undo = self.edit.lock().expect("edit poisoned");
            self.document
                .doc
                .transact_mut_with(REMOTE)
                .apply_update(update)?;
        }
        self.touch();
        self.compact();
        Ok(())
    }

    pub fn diff(&self, state_vector: &StateVector) -> Vec<u8> {
        self.document
            .doc
            .transact()
            .encode_state_as_update_v1(state_vector)
    }

    pub fn separate(&self, ids: &[String], origin: &str) -> Vec<String> {
        let moved = {
            let _undo = self.edit.lock().expect("edit poisoned");
            let mut txn = self.document.doc.transact_mut_with(origin);
            self.document.separate(&mut txn, ids)
        };
        if !moved.is_empty() {
            self.touch();
            self.compact();
        }
        moved
    }

    pub fn reflow(&self, id: &str) {
        {
            let _undo = self.edit.lock().expect("edit poisoned");
            let mut txn = self.document.doc.transact_mut_with(LAYOUT);
            self.document.reflow(&mut txn, id);
        }
        self.compact();
    }

    pub fn undo(&self, redo: bool) -> bool {
        let changed = {
            let mut undo = self.edit.lock().expect("edit poisoned");
            match redo {
                true => undo.redo_blocking(),
                false => undo.undo_blocking(),
            }
        };
        self.touch();
        self.compact();
        changed
    }

    pub fn checkpoints(&self) -> Vec<Checkpoint> {
        crate::read_json(&self.dir.join("checkpoints/index.json")).unwrap_or_default()
    }

    pub fn checkpoint(&self, id: &str, label: &str) -> Result<()> {
        if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
            bail!("Invalid checkpoint id");
        }
        let dir = self.dir.join("checkpoints");
        std::fs::create_dir_all(&dir)?;
        let state = self
            .document
            .doc
            .transact()
            .encode_state_as_update_v1(&StateVector::default());
        std::fs::write(dir.join(format!("{id}.bin")), state)?;
        let mut index = self.checkpoints();
        index.retain(|checkpoint| checkpoint.id != id);
        index.push(Checkpoint {
            id: id.to_string(),
            label: label.chars().take(120).collect(),
            created: crate::now(),
        });
        let excess = index.len().saturating_sub(KEEP_CHECKPOINTS);
        for old in index.drain(..excess) {
            let _ = std::fs::remove_file(dir.join(format!("{}.bin", old.id)));
        }
        crate::write_json(&dir.join("index.json"), &index)
    }

    pub fn checkpoint_document(&self, id: &str) -> Result<Document> {
        if !self
            .checkpoints()
            .iter()
            .any(|checkpoint| checkpoint.id == id)
        {
            bail!("This checkpoint is no longer kept");
        }
        let bytes = std::fs::read(self.dir.join("checkpoints").join(format!("{id}.bin")))?;
        Document::load(&bytes)
    }

    fn checkpoint_state(&self, id: &str) -> Result<super::State> {
        Ok(self.checkpoint_document(id)?.state())
    }

    pub fn restore(&self, id: &str, root: Option<&str>) -> Result<Vec<String>> {
        let old = self.checkpoint_state(id)?;
        let restored = {
            let mut undo = self.edit.lock().expect("edit poisoned");
            let restored = {
                let mut txn = self.document.doc.transact_mut_with(LOCAL);
                let restored = self.document.restore(&mut txn, &old, root)?;
                self.document.separate(&mut txn, &restored);
                restored
            };
            undo.reset();
            restored
        };
        self.touch();
        self.compact();
        Ok(restored)
    }

    pub fn versions(&self, root: &str) -> Vec<Checkpoint> {
        let mut seen: Vec<String> = self
            .document
            .state()
            .fingerprint(root)
            .into_iter()
            .collect();
        self.checkpoints()
            .into_iter()
            .rev()
            .filter(|checkpoint| {
                let Some(print) = self
                    .checkpoint_state(&checkpoint.id)
                    .ok()
                    .and_then(|state| state.fingerprint(root))
                else {
                    return false;
                };
                if seen.contains(&print) {
                    return false;
                }
                seen.push(print);
                true
            })
            .collect()
    }

    fn touch(&self) {
        let mut meta = self.meta.lock().expect("meta poisoned");
        meta.updated = crate::now();
        let _ = crate::write_json(&self.dir.join("project.json"), &*meta);
        drop(meta);
        if self.preview_queued.swap(true, Ordering::AcqRel) {
            return;
        }
        let Some(project) = self.this.get().and_then(Weak::upgrade) else {
            self.preview_queued.store(false, Ordering::Release);
            return;
        };
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(1));
            project.preview_queued.store(false, Ordering::Release);
            if let Some(preview) = project.document.preview() {
                let _ = crate::write_json(&project.dir.join("preview.json"), &preview);
            }
            let mut meta = project.meta.lock().expect("meta poisoned");
            meta.updated = crate::now();
            let _ = crate::write_json(&project.dir.join("project.json"), &*meta);
        });
    }

    fn compact(&self) {
        if self.log.lock().expect("log poisoned").entries < COMPACT_AFTER {
            return;
        }
        let txn = self.document.doc.transact();
        let mut log = self.log.lock().expect("log poisoned");
        if log.entries < COMPACT_AFTER {
            return;
        }
        let snapshot = txn.encode_state_as_update_v1(&StateVector::default());
        let temp = self.dir.join("snapshot.bin.tmp");
        if std::fs::write(&temp, snapshot)
            .and_then(|_| std::fs::rename(&temp, self.dir.join("snapshot.bin")))
            .is_ok()
            && log.file.set_len(0).is_ok()
            && log.file.seek(SeekFrom::Start(0)).is_ok()
        {
            log.entries = 0;
        }
    }
}

#[derive(Default)]
pub struct Projects {
    open: Mutex<HashMap<String, Arc<Project>>>,
}

impl Projects {
    fn registry(data: &Path) -> HashMap<String, PathBuf> {
        crate::read_json(&data.join("projects.json")).unwrap_or_default()
    }

    fn register(data: &Path, id: &str, path: Option<&Path>) -> Result<()> {
        let mut registry = Self::registry(data);
        match path {
            Some(path) => registry.insert(id.to_string(), path.to_path_buf()),
            None => registry.remove(id),
        };
        crate::write_json(&data.join("projects.json"), &registry)
    }

    fn read(dir: &Path) -> Option<ProjectMeta> {
        let meta: ProjectMeta = crate::read_json(&dir.join("project.json"))?;
        Some(ProjectMeta {
            path: dir.to_path_buf(),
            ..meta
        })
    }

    pub fn list(data: &Path) -> Vec<ProjectMeta> {
        let registry = Self::registry(data);
        let legacy = std::fs::read_dir(data.join("projects"))
            .into_iter()
            .flatten()
            .flatten()
            .map(|entry| entry.path());
        let mut projects: Vec<ProjectMeta> = registry
            .values()
            .cloned()
            .chain(legacy)
            .filter_map(|dir| Self::read(&dir))
            .filter(|meta| registry.get(&meta.id).is_none_or(|path| path == &meta.path))
            .collect();
        projects.sort_by(|a, b| b.updated.cmp(&a.updated));
        projects
    }

    pub fn create(data: &Path, name: &str, location: &Path) -> Result<ProjectMeta> {
        if let Some(package) = location
            .ancestors()
            .find(|dir| dir.join("project.json").is_file())
        {
            return Self::import(data, package);
        }
        let name = name.trim();
        if name.is_empty() {
            bail!("Name the project");
        }
        let file_name: String = name
            .chars()
            .map(|c| {
                if matches!(c, '/' | ':' | '\\') {
                    '-'
                } else {
                    c
                }
            })
            .collect();
        let dir = (1..)
            .map(|n| match n {
                1 => location.join(format!("{file_name}.esquo")),
                n => location.join(format!("{file_name} {n}.esquo")),
            })
            .find(|dir| !dir.exists())
            .ok_or_else(|| anyhow!("No free file name"))?;
        let now = crate::now();
        let meta = ProjectMeta {
            id: uuid::Uuid::new_v4().to_string(),
            name: name.to_string(),
            created: now,
            updated: now,
            icon: None,
            path: dir.clone(),
        };
        std::fs::create_dir_all(dir.join("assets"))?;
        crate::write_json(&dir.join("project.json"), &meta)?;
        Self::register(data, &meta.id, Some(&dir))?;
        Ok(meta)
    }

    pub fn import(data: &Path, dir: &Path) -> Result<ProjectMeta> {
        let meta =
            Self::read(dir).ok_or_else(|| anyhow!("{} is not an Esquo project", dir.display()))?;
        Self::register(data, &meta.id, Some(dir))?;
        Ok(meta)
    }

    pub fn dir(data: &Path, id: &str) -> Result<PathBuf> {
        if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
            bail!("Invalid project id");
        }
        Ok(Self::registry(data)
            .remove(id)
            .unwrap_or_else(|| data.join("projects").join(id)))
    }

    pub fn update(
        &self,
        data: &Path,
        id: &str,
        change: impl FnOnce(&mut ProjectMeta),
    ) -> Result<ProjectMeta> {
        let dir = Self::dir(data, id)?;
        if let Some(project) = self.open.lock().expect("projects poisoned").get(id) {
            let mut meta = project.meta.lock().expect("meta poisoned");
            change(&mut meta);
            crate::write_json(&dir.join("project.json"), &*meta)?;
            return Ok(meta.clone());
        }
        let mut meta = Self::read(&dir).ok_or_else(|| anyhow!("Project not found"))?;
        change(&mut meta);
        crate::write_json(&dir.join("project.json"), &meta)?;
        Ok(meta)
    }

    pub fn relocate(&self, data: &Path, id: &str, location: &Path) -> Result<ProjectMeta> {
        let dir = Self::dir(data, id)?;
        let target = location.join(
            dir.file_name()
                .ok_or_else(|| anyhow!("Invalid project path"))?,
        );
        if target == dir {
            return Self::read(&dir).ok_or_else(|| anyhow!("Project not found"));
        }
        if target.exists() {
            bail!("{} already exists", target.display());
        }
        self.open.lock().expect("projects poisoned").remove(id);
        std::fs::rename(&dir, &target).map_err(|error| {
            anyhow!(
                "Could not move the project: {error}. Moving to another drive is not supported yet."
            )
        })?;
        Self::register(data, id, Some(&target))?;
        Self::read(&target).ok_or_else(|| anyhow!("Project not found"))
    }

    pub fn delete(&self, data: &Path, id: &str) -> Result<()> {
        let dir = Self::dir(data, id)?;
        self.open.lock().expect("projects poisoned").remove(id);
        trash::delete(&dir)?;
        Self::register(data, id, None)
    }

    pub fn get(&self, data: &Path, id: &str) -> Result<Arc<Project>> {
        let dir = Self::dir(data, id)?;
        let mut open = self.open.lock().expect("projects poisoned");
        if let Some(project) = open.get(id) {
            return Ok(project.clone());
        }
        let project = Arc::new(Project::open(dir)?);
        let _ = project.this.set(Arc::downgrade(&project));
        open.insert(id.to_string(), project.clone());
        Ok(project)
    }
}
