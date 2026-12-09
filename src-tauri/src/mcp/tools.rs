use anyhow::{Result, anyhow, bail};
use base64::Engine;
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Manager};

use crate::agent::{Learn, TurnContext};
use crate::doc::store::{Project, Projects};
use crate::doc::{AGENT, EditReport};
use crate::memory::{self, Front, Kind, Scope, Status};
use crate::{Paths, SettingsState, skills};

pub const PLACEHOLDER: &[u8] = include_bytes!("../placeholder.png");
static IMAGE_SLOTS: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(3);

pub fn render_image(
    app: &AppHandle,
    project_id: &str,
    dir: std::path::PathBuf,
    prompt: String,
    size: String,
    input: Option<std::path::PathBuf>,
    transparent: bool,
) -> Result<String> {
    let (provider, codex) = {
        let settings = app.state::<SettingsState>();
        let settings = settings.lock().expect("settings poisoned");
        (
            settings.image_provider,
            settings.binary(crate::agent::Provider::Codex),
        )
    };
    let file = format!(
        "assets/{}.png",
        &uuid::Uuid::new_v4().simple().to_string()[..10]
    );
    std::fs::write(dir.join(&file), PLACEHOLDER)?;
    let (app, project_id, path) = (app.clone(), project_id.to_string(), file.clone());
    tauri::async_runtime::spawn(async move {
        let result = async {
            let _slot = IMAGE_SLOTS.acquire().await?;
            let bytes = provider
                .generate(codex, &prompt, &size, input.as_deref(), transparent)
                .await?;
            std::fs::write(dir.join(&path), bytes)?;
            anyhow::Ok(())
        }
        .await;
        let _ = app.emit(
            "asset-ready",
            json!({ "project": project_id, "path": path, "error": result.err().map(|error| format!("{error:#}")) }),
        );
        crate::share::schedule(&app, &project_id);
    });
    Ok(file)
}

pub fn definitions() -> Value {
    let node = json!({
        "type": "object",
        "description": "An HTML node. Children nest. Use tag \"instance\" with `component` (the id of a component: a component root, or an element marked kind=\"component\" in place inside a frame), `props` (values for the component's props, e.g. {size:\"sm\", label:\"Buy\"}) and `overrides` ({descendantId: {text?, class?, attrs?, hidden?}}) to place a component. On a component root's node (add_root kind component) or a component element, `props` defines its props instead (see update).",
        "properties": {
            "id": { "type": "string", "description": "Optional stable id so later ops in the same batch can reference it" },
            "tag": { "type": "string" },
            "class": { "type": "string", "description": "Tailwind classes" },
            "text": { "type": "string" },
            "attrs": { "type": "object", "description": "HTML attributes. `data-link`: a screen root id (or \"back\") this element navigates to in the preview" },
            "style": { "type": "object", "description": "Inline CSS only when Tailwind cannot express it" },
            "children": { "type": "array", "items": { "type": "object" } },
            "component": { "type": "string" },
            "overrides": { "type": "object" },
            "props": { "type": "object" }
        },
        "required": ["tag"]
    });
    json!([
        {
            "name": "get_document",
            "description": "Without `id`: an outline of the root screens, sections and components with their frames. With `id`: the HTML of that subtree, where data-id holds node ids. A large subtree comes back with its deeper elements collapsed: call get_document again with a collapsed element's id to read it, never give up because a screen is large.",
            "inputSchema": { "type": "object", "properties": {
                "id": { "type": "string" },
                "project": { "type": "string", "description": "Another project's id from list_projects, read-only; omit for this project" }
            } },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "list_projects",
            "description": "The user's other Esquo projects (id, name). Read them with get_document and view_frame and their `project` argument, e.g. to reuse a screen or style the user points to. You can only edit this project: to reuse a design, rebuild it here. Its `assets/` images belong to that project and do not load here.",
            "inputSchema": { "type": "object", "properties": {} },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "attachments",
            "description": "Files the user attached in this project's chats. Without `name`: the list. With `name`: an image or video is copied into the project and you get its `assets/` path to use as img or video src; a .pptx returns its slides as markdown and saves every picture of the deck under `assets/`, with those paths in the markdown. Use it whenever the user wants their own images, logos or deck pictures in the design, never a public lookalike.",
            "inputSchema": { "type": "object", "properties": { "name": { "type": "string" } } },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "edit_document",
            "description": "Apply a batch of ops. Each op applies or fails on its own and a failed op changes nothing; fix and resend only the failed ops. \
                Ops: {op:\"add_root\", kind:\"screen\"|\"slide\"|\"section\"|\"component\" (slide: a 1920x1080 presentation slide; no mobile view, exported as PDF and shown as a slideshow), name, frame?:{width,height}, beside? or below? (a root id; the new root goes to its right or under it. By default the first new root of your turn starts a new row under everything on the page and the next ones follow it in that row, so one request forms one group; x/y are chosen by the canvas), page? (defaults to the page the user is viewing), node} · {op:\"insert\", parent, index?, node} · \
                {op:\"update\", id, tag?, class?, text? (\"\" clears), attrs? and style? (merged, null removes a key; attrs data-hidden:true hides a layer the user hid, left out of previews and exports, data-locked:true locks it), overrides?, props? (on a component root or component element: its props definition, replacing the old one: {name: {type:\"variant\", options:[\"sm\",\"md\"], default:\"md\"} sets data-<name> on the component root, so style variants with data-[name=value]: on the root and in-data-[name=value]: inside it | {type:\"text\", node:<element id inside>, default?} sets that element's text | {type:\"boolean\", node?:<element id>, default:true} hides that element when false and sets data-<name>=\"true\"|\"false\"}; on an instance: its values, replacing the old ones), name? (layer name, any node; shown as data-name), frame?:{x,y,width,height}, page?, kind?, mode? and theme? (roots only; kind switches screen/slide/section; mode \"dark\" or \"light\" shows the frame in that color mode; theme picks a named theme id, \"default\" removes it; to move or arrange frames, update frame and never rebuild the root; section: a section root id puts this root inside that section, \"\" takes it out)} · {op:\"group\", ids (roots on one page), name?, id?}: wraps those roots in a new section root that lays them out in wrapping rows (order = root list order, change it with move parent null); its members keep being screens, slides or components, the section moves them with it, and deleting it keeps them. Component roots always live in a section (a \"Components\" one is created per page) · \
                {op:\"move\", id, parent (null reorders a root), index?} · {op:\"delete\", id} · {op:\"duplicate\", id (a root), name?, beside?, below?}: an exact copy with new ids, the way to start a version or variation of an existing design · {op:\"make_component\", id (an element inside a screen), name, replace?: [ids of the same element copied on other screens]}: turns that element into a component where it stands (it stays in its screen with its ids, shown as kind=\"component\" in get_document, like a Figma main component) and puts an instance in place of each replaced element; then set overrides for what differs (the active nav link) · \
                {op:\"add_page\", name} · {op:\"rename_page\", id, name} · {op:\"delete_page\", id} (empty pages only). Pages group roots like Figma pages: one flow or area per page. \
                {op:\"set_tokens\", tokens:{\"--color-primary\":\"#0B5CFF\", \"--font-display\":\"'Inter', sans-serif\", \"--radius-card\":\"12px\", old:null}}: the design system as Tailwind theme variables (color, font, text, font-weight, radius, shadow, tracking, leading, spacing); every frame gets them, so classes like bg-primary or rounded-card follow the theme. A \"dark:--color-primary\" key sets that token's value for frames in dark mode, so one set of classes serves both modes; a dark:-prefixed Tailwind class also applies only in dark frames. A \"google:Inter\" key with a weight spec (\"wght@400;500;700\" or \"wght@100..900\") loads that Google Fonts family in every frame; pair it with a --font-* token. Named themes (alternate brands or design systems in one project): \"theme:brand\":\"Brand\" creates the theme (null deletes it), \"theme:brand:--color-primary\" overrides a token in that theme and \"theme:brand:dark:--color-primary\" in its dark mode; override only tokens that exist in the default set, then give a root update {theme:\"brand\"}.",
            "inputSchema": { "type": "object", "properties": { "ops": { "type": "array", "items": { "type": "object", "properties": { "op": { "type": "string" }, "node": node } } } }, "required": ["ops"] }
        },
        {
            "name": "delegate",
            "description": "Only when your instructions say you lead parallel agents: hand the work to them. One self-contained brief per agent; they start right away and build in parallel.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "agents": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "name": { "type": "string", "description": "2-4 words naming this agent's share, shown on its cursor" },
                                "brief": { "type": "string", "description": "Everything this agent needs: its exact share or direction, the facts, copy, decisions and asset paths you gathered, root names, what to leave to the others" }
                            },
                            "required": ["name", "brief"]
                        }
                    }
                },
                "required": ["agents"]
            }
        },
        {
            "name": "generate_image",
            "description": "Create image assets. mode ai starts rendering `prompt` with the configured image provider in the background and immediately returns the assets/ path to use as an img src; the image appears on the canvas when ready.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "mode": { "type": "string", "enum": ["ai", "stock", "svg", "vectorize", "remove-background"] },
                    "prompt": { "type": "string" },
                    "size": { "type": "string", "enum": ["1024x1024", "1536x1024", "1024x1536"] }
                },
                "required": ["mode", "prompt"]
            }
        },
        {
            "name": "read_skill",
            "description": "Read a skill from the index in your instructions. Always read the relevant skill before that kind of work.",
            "inputSchema": { "type": "object", "properties": { "name": { "type": "string" }, "guide": { "type": "string", "description": "A sub-guide listed at the end of the skill" } }, "required": ["name"] },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "search_icons",
            "description": "Search Iconify's open icon sets. Returns icon names like `lucide:home`. Pass `set` (e.g. `lucide`, `tabler`, `ph`, `heroicons`, `mdi`) to stay in the icon set the design already uses.",
            "inputSchema": { "type": "object", "properties": { "query": { "type": "string", "description": "What the icon shows, in English (arrow, cart, user settings)" }, "set": { "type": "string", "description": "Comma-separated icon set prefixes" } }, "required": ["query"] },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "get_icon",
            "description": "Get icons as ready-to-insert svg nodes (stroke/fill use currentColor, so text color classes color them). Put the returned node in edit_document as is, with your own size classes.",
            "inputSchema": { "type": "object", "properties": { "names": { "type": "array", "items": { "type": "string" }, "description": "Icon names from search_icons, e.g. lucide:home" }, "class": { "type": "string", "description": "Tailwind classes for every icon, default `size-5 shrink-0`" } }, "required": ["names"] },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "get_style",
            "description": "Visual archetypes to use when the user gives no brand. Without `name` lists them; with `name` returns the full spec.",
            "inputSchema": { "type": "object", "properties": { "name": { "type": "string" } } },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "read_memory",
            "description": "Read a taste memory from the index in your instructions.",
            "inputSchema": { "type": "object", "properties": { "id": { "type": "string" } }, "required": ["id"] },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "remember",
            "description": "Record a lasting design preference of this user. One specific, reusable rule per call (\"Prefers 6-8px radii on cards and buttons\"), never a one-off request. \
                scope global for personal taste, project for this brand or product. Pass the `id` of a memory from the index to rewrite it instead of adding a new one.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "id": { "type": "string", "description": "An existing memory to rewrite, merging what you learned into it" },
                    "name": { "type": "string", "description": "A short title" },
                    "description": { "type": "string", "description": "The rule in one line; this is what you will see in the index" },
                    "body": { "type": "string", "description": "Details: values, examples, when it applies" },
                    "kind": { "type": "string", "enum": ["preference", "avoid", "reference"] },
                    "scope": { "type": "string", "enum": ["global", "project"] }
                },
                "required": ["name", "description", "kind", "scope"]
            }
        },
        {
            "name": "codebase_tree",
            "description": "List the files of the codebase attached to this chat (read-only). Skips dependencies and build output.",
            "inputSchema": { "type": "object", "properties": {
                "path": { "type": "string", "description": "A folder relative to the codebase root; the root by default" },
                "depth": { "type": "integer", "description": "Folder levels to expand, 1-6 (default 3)" }
            } },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "read_code",
            "description": "Read a text file of the attached codebase (read-only), 60 KB at a time.",
            "inputSchema": { "type": "object", "properties": {
                "path": { "type": "string", "description": "Relative to the codebase root" },
                "offset": { "type": "integer", "description": "Byte offset to continue a truncated file" }
            }, "required": ["path"] },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "link_screen",
            "description": "Record which source files of the linked codebase a screen root comes from (its route page, layout and the components it renders). Call it after each screen you build or sync from the codebase, once view_frame confirms it matches; it saves the current state of both sides as in sync.",
            "inputSchema": { "type": "object", "properties": {
                "id": { "type": "string", "description": "A screen root id" },
                "files": { "type": "array", "items": { "type": "string" }, "description": "Source files relative to the codebase root" }
            }, "required": ["id", "files"] }
        },
        {
            "name": "write_code",
            "description": "Change a file of the linked codebase. Only available in a sync chat, for screens the user chose to sync from design to code. Send `edits` (each `old` must appear exactly once) to change an existing file, or `content` to create or replace a whole file. Keep the project's own conventions, components and styling approach.",
            "inputSchema": { "type": "object", "properties": {
                "path": { "type": "string", "description": "Relative to the codebase root" },
                "edits": { "type": "array", "items": { "type": "object", "properties": {
                    "old": { "type": "string" },
                    "new": { "type": "string" }
                }, "required": ["old", "new"] } },
                "content": { "type": "string", "description": "The whole file, for a new file or a full rewrite" }
            }, "required": ["path"] }
        },
        {
            "name": "view_frame",
            "description": "Screenshot of a root as the user sees it on the canvas, followed by the accessibility issues found in it (contrast, alt text, names, labels, heading order, tap targets). Use it to check your work before you finish.",
            "inputSchema": { "type": "object", "properties": {
                "id": { "type": "string", "description": "A root id" },
                "project": { "type": "string", "description": "Another project's id from list_projects; omit for this project" }
            }, "required": ["id"] },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "view_reference",
            "description": "Look at a reference the user saved as a style example: its screenshots and note.",
            "inputSchema": { "type": "object", "properties": { "id": { "type": "string" } }, "required": ["id"] },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "comments",
            "description": "The user's comment threads pinned on layers of the canvas. action list: the open threads (id, layer id, messages). reply: answer a thread (`id`, `text`). resolve: close a thread you addressed (`id`, optional closing `text`). ask: open a thread on a layer (`node`, `text`) to ask the user a question about it instead of guessing; their answer comes back in a later message.",
            "inputSchema": { "type": "object", "properties": {
                "action": { "type": "string", "enum": ["list", "reply", "resolve", "ask"] },
                "id": { "type": "string", "description": "A thread id" },
                "node": { "type": "string", "description": "A layer id, for ask" },
                "text": { "type": "string" }
            }, "required": ["action"] }
        },
        {
            "name": "export",
            "description": "Export a root as a standalone HTML file and return its path.",
            "inputSchema": { "type": "object", "properties": { "id": { "type": "string" }, "format": { "type": "string", "enum": ["html"] } }, "required": ["id"] }
        }
    ])
}

fn required<'a>(args: &'a Value, key: &str) -> Result<&'a str> {
    args[key]
        .as_str()
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| anyhow!("`{key}` is required"))
}

pub fn edit(project: &Project, turn: &TurnContext, mut ops: Vec<Value>) -> EditReport {
    if let Some(page) = &turn.page {
        for op in &mut ops {
            if op["op"] == "add_root" && op.get("page").is_none_or(Value::is_null) {
                op["page"] = Value::String(page.clone());
            }
        }
    }
    let pages: Vec<Option<String>> = {
        let placed = turn.placed.lock().expect("placed poisoned");
        ops.iter_mut()
            .map(|op| {
                let page = match op["op"].as_str() {
                    Some("add_root") => op["page"].as_str().map(str::to_string),
                    Some("duplicate") => op["id"]
                        .as_str()
                        .and_then(|id| project.document.root_page(id)),
                    _ => None,
                };
                let free = op.get("beside").is_none_or(Value::is_null)
                    && op.get("below").is_none_or(Value::is_null);
                let last = page
                    .as_ref()
                    .and_then(|page| placed.get(page))
                    .filter(|last| project.document.root_page(last).is_some());
                if let (true, Some(last)) = (free, last) {
                    op["beside"] = Value::String(last.clone());
                }
                page
            })
            .collect()
    };
    let report = project.edit(ops, AGENT);
    {
        let mut placed = turn.placed.lock().expect("placed poisoned");
        for applied in &report.applied {
            if let (Some(Some(page)), Some(id)) = (pages.get(applied.index), applied.ids.last()) {
                placed.insert(page.clone(), id.clone());
            }
        }
    }
    let touched: Vec<String> = report
        .applied
        .iter()
        .flat_map(|applied| applied.ids.clone())
        .collect();
    let _ = turn.events.send(crate::agent::AgentEvent::Editing {
        roots: project.document.roots_of(&touched),
        nodes: report
            .applied
            .iter()
            .filter_map(|applied| applied.ids.last().cloned())
            .collect(),
        reading: false,
    });
    report
}

pub async fn capture(
    app: &AppHandle,
    project_id: &str,
    id: &str,
    mobile: bool,
    mode: &str,
    scale: f64,
) -> Result<String> {
    webview_render(
        app,
        "capture",
        json!({ "project": project_id, "root": id, "mobile": mobile, "mode": mode, "scale": scale }),
    )
    .await
}

pub async fn webview_render(app: &AppHandle, event: &str, mut payload: Value) -> Result<String> {
    let request = uuid::Uuid::new_v4().to_string();
    let (sender, receiver) = tokio::sync::oneshot::channel();
    app.state::<crate::Captures>()
        .0
        .lock()
        .expect("captures poisoned")
        .insert(request.clone(), sender);
    payload["request"] = json!(request);
    app.emit(event, payload)?;
    let result = tokio::time::timeout(std::time::Duration::from_secs(60), receiver).await;
    app.state::<crate::Captures>()
        .0
        .lock()
        .expect("captures poisoned")
        .remove(&request);
    result
        .map_err(|_| anyhow!("The app did not answer; is Esquo running?"))?
        .map_err(|_| anyhow!("The capture was cancelled"))?
        .map_err(|error| anyhow!(error))
}

pub fn text(value: impl Into<String>) -> Value {
    json!({ "type": "text", "text": value.into() })
}

pub async fn call(app: &AppHandle, turn: &TurnContext, name: &str, args: Value) -> Value {
    match run(app, turn, name, &args).await {
        Ok(content) => json!({ "content": content }),
        Err(error) => json!({ "content": [text(format!("{error:#}"))], "isError": true }),
    }
}

async fn run(app: &AppHandle, turn: &TurnContext, name: &str, args: &Value) -> Result<Vec<Value>> {
    let paths = app.state::<Paths>();
    let project = || app.state::<Projects>().get(&paths.data, &turn.project_id);
    let source = args["project"]
        .as_str()
        .filter(|id| !id.is_empty())
        .unwrap_or(&turn.project_id);
    let own = source == turn.project_id;
    match name {
        "get_document" => {
            let project = app.state::<Projects>().get(&paths.data, source)?;
            match args["id"].as_str() {
                Some(id) => {
                    let html = project.document.html(id, true)?;
                    if own {
                        let _ = turn.events.send(crate::agent::AgentEvent::Editing {
                            roots: project.document.roots_of(&[id.to_string()]),
                            nodes: vec![id.to_string()],
                            reading: true,
                        });
                    }
                    Ok(vec![text(html)])
                }
                None => Ok(vec![text(project.document.outline())]),
            }
        }
        "list_projects" => {
            let projects: Vec<Value> = Projects::list(&paths.data)
                .into_iter()
                .filter(|meta| meta.id != turn.project_id)
                .map(|meta| json!({ "id": meta.id, "name": meta.name }))
                .collect();
            Ok(vec![text(serde_json::to_string_pretty(&projects)?)])
        }
        "attachments" => {
            let dir = Projects::dir(&paths.data, &turn.project_id)?;
            let folder = dir.join("attachments");
            let Some(name) = args["name"].as_str().filter(|name| !name.is_empty()) else {
                let mut names: Vec<String> = std::fs::read_dir(&folder)
                    .map(|entries| {
                        entries
                            .flatten()
                            .filter(|entry| entry.path().is_file())
                            .filter_map(|entry| entry.file_name().into_string().ok())
                            .collect()
                    })
                    .unwrap_or_default();
                names.sort();
                return Ok(vec![text(match names.is_empty() {
                    true => "No attachments in this project.".to_string(),
                    false => names.join("\n"),
                })]);
            };
            let path = folder.join(name).canonicalize()?;
            if !path.starts_with(folder.canonicalize()?) || !path.is_file() {
                bail!("No attachment `{name}`; call attachments without a name for the list");
            }
            let kind = crate::agent::extension(&path);
            if kind == "pptx" {
                return Ok(vec![text(crate::pptx::read(&path, &dir)?.text)]);
            }
            if crate::agent::VIDEO_TYPES.contains(&kind.as_str()) {
                let asset = crate::agent::import_upload(&dir, &path)?;
                return Ok(vec![text(format!(
                    "Saved as `{asset}`: use it as a <video> src."
                ))]);
            }
            if !crate::agent::IMAGE_TYPES.contains(&kind.as_str()) && kind != "svg" {
                bail!("Only images, videos and .pptx decks can be imported");
            }
            let asset = crate::agent::import_upload(&dir, &path)?;
            Ok(vec![text(format!(
                "Saved as `{asset}`: use it as img src."
            ))])
        }
        "codebase_tree" | "read_code" => {
            let root = turn.codebase.as_deref().ok_or_else(|| {
                anyhow!("No codebase is attached to this chat; use Import › From codebase")
            })?;
            let path = args["path"].as_str().unwrap_or("");
            let output = match name {
                "codebase_tree" => crate::codebase::tree(
                    root,
                    path,
                    args["depth"].as_u64().unwrap_or(3).clamp(1, 6) as usize,
                )?,
                _ => crate::codebase::read(
                    root,
                    required(args, "path")?,
                    args["offset"].as_u64().unwrap_or(0) as usize,
                )?,
            };
            Ok(vec![text(output)])
        }
        "link_screen" => {
            let root = turn.codebase.as_deref().ok_or_else(|| {
                anyhow!("No codebase is linked to this chat; use Import › From codebase")
            })?;
            let files: Vec<String> = args["files"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|file| file.as_str().map(String::from))
                .collect();
            let project = project()?;
            let id = required(args, "id")?;
            crate::link::record(&project.dir, root, &project.document, id, &files)?;
            let _ = app.emit("link-changed", json!({ "project": turn.project_id }));
            Ok(vec![text(format!(
                "Linked `{id}` to {} files",
                files.len()
            ))])
        }
        "write_code" => {
            let root = turn
                .codebase
                .as_deref()
                .filter(|_| turn.sync)
                .ok_or_else(|| anyhow!("The codebase is read-only here; only a sync started from the Sync review can write code"))?;
            let edits: Vec<(String, String)> = args["edits"]
                .as_array()
                .into_iter()
                .flatten()
                .map(|edit| {
                    (
                        edit["old"].as_str().unwrap_or_default().to_string(),
                        edit["new"].as_str().unwrap_or_default().to_string(),
                    )
                })
                .collect();
            let content = args["content"].as_str();
            if content.is_none() && edits.is_empty() {
                bail!("Send `edits` or `content`");
            }
            if edits.iter().any(|(old, _)| old.is_empty()) {
                bail!("Every edit needs a non-empty `old`");
            }
            Ok(vec![text(crate::codebase::write(
                root,
                required(args, "path")?,
                content,
                &edits,
            )?)])
        }
        "comments" => {
            let path = Projects::dir(&paths.data, &turn.project_id)?.join("comments.json");
            let mut list: Vec<Value> = crate::read_json(&path).unwrap_or_default();
            let action = required(args, "action")?;
            if action == "list" {
                let open: Vec<Value> = list
                    .iter()
                    .filter(|comment| comment["resolved"] != true)
                    .map(|comment| {
                        let thread: Vec<Value> = std::iter::once(comment)
                            .chain(comment["replies"].as_array().into_iter().flatten())
                            .map(|message| {
                                let body: String = message["parts"]
                                    .as_array()
                                    .into_iter()
                                    .flatten()
                                    .map(|part| match part["type"].as_str() {
                                        Some("text") => part["text"].as_str().unwrap_or_default().to_string(),
                                        _ => format!("[{}: {} ({})]", part["kind"].as_str().unwrap_or("chip"), part["name"].as_str().unwrap_or_default(), part["id"].as_str().unwrap_or_default()),
                                    })
                                    .collect();
                                json!({ "author": message["author"].as_str().unwrap_or("user"), "text": body.trim() })
                            })
                            .collect();
                        json!({ "id": comment["id"], "layer": comment["node"], "mobile": comment["mobile"], "thread": thread })
                    })
                    .collect();
                return Ok(vec![text(match open.is_empty() {
                    true => "No open comment threads.".to_string(),
                    false => serde_json::to_string_pretty(&open)?,
                })]);
            }
            let created = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)?
                .as_millis() as u64;
            let message = args["text"]
                .as_str()
                .map(str::trim)
                .filter(|message| !message.is_empty());
            let reply = message.map(|message| {
                json!({ "id": uuid::Uuid::new_v4().to_string(), "author": "agent", "parts": [{ "type": "text", "text": message }], "created": created })
            });
            if action == "ask" {
                let node = required(args, "node")?;
                let root = project()?
                    .document
                    .roots_of(&[node.to_string()])
                    .into_iter()
                    .next()
                    .ok_or_else(|| anyhow!("No layer `{node}`"))?;
                let reply = reply.ok_or_else(|| anyhow!("Missing `text`"))?;
                list.push(json!({ "id": reply["id"], "root": root, "node": node, "mobile": false, "dx": 0, "dy": 0, "parts": reply["parts"], "created": created, "author": "agent", "unseen": true }));
            } else {
                let id = required(args, "id")?;
                let comment = list
                    .iter_mut()
                    .find(|comment| comment["id"] == id)
                    .ok_or_else(|| anyhow!("No comment thread `{id}`"))?;
                match (action, reply) {
                    ("reply", None) => bail!("Missing `text`"),
                    ("reply" | "resolve", reply) => {
                        if let Some(reply) = reply {
                            match comment["replies"].as_array_mut() {
                                Some(replies) => replies.push(reply),
                                None => comment["replies"] = json!([reply]),
                            }
                        }
                        if action == "resolve" {
                            comment["resolved"] = json!(true);
                        }
                        comment["unseen"] = json!(true);
                    }
                    _ => bail!("Unknown action `{action}`"),
                }
            }
            crate::write_json(&path, &list)?;
            let _ = app.emit("comments-changed", json!({ "project": turn.project_id }));
            Ok(vec![text("Done.")])
        }
        "view_frame" => {
            let id = required(args, "id")?;
            let project = app.state::<Projects>().get(&paths.data, source)?;
            let root = project
                .document
                .roots_of(&[id.to_string()])
                .into_iter()
                .next()
                .ok_or_else(|| anyhow!("No root `{id}`"))?;
            if own {
                project.separate(std::slice::from_ref(&root), AGENT);
                let _ = turn.events.send(crate::agent::AgentEvent::Editing {
                    roots: vec![root.clone()],
                    nodes: vec![root.clone()],
                    reading: true,
                });
            }
            let widths = match project.document.responsive(&root) {
                true => vec![None, Some(crate::doc::MOBILE_WIDTH)],
                false => vec![None],
            };
            let mut content = Vec::new();
            for width in widths {
                let data = capture(app, source, &root, width.is_some(), "image", 1.0).await?;
                if width.is_some() {
                    content.push(text(
                        "The same screen at 390 px, as the canvas shows its mobile view:",
                    ));
                }
                content.push(json!({ "type": "image", "data": data, "mimeType": "image/png" }));
            }
            if own {
                let mut issues: Vec<Value> = Vec::new();
                let responsive = project.document.responsive(&root);
                for mobile in [false, true]
                    .into_iter()
                    .filter(|mobile| !mobile || responsive)
                {
                    let found: Vec<Value> = capture(app, source, &root, mobile, "audit", 1.0)
                        .await
                        .ok()
                        .and_then(|raw| serde_json::from_str(&raw).ok())
                        .unwrap_or_default();
                    for issue in found {
                        if !issues.iter().any(|seen| {
                            seen["node"] == issue["node"] && seen["rule"] == issue["rule"]
                        }) {
                            issues.push(issue);
                        }
                    }
                }
                if !issues.is_empty() {
                    let lines: Vec<String> = issues
                        .iter()
                        .take(40)
                        .map(|issue| {
                            format!(
                                "- {}: {}",
                                issue["node"].as_str().unwrap_or_default(),
                                issue["message"].as_str().unwrap_or_default()
                            )
                        })
                        .collect();
                    content.push(text(format!(
                        "Accessibility and consistency issues to fix (node id: issue; inside an instance fix the component or set overrides):\n{}",
                        lines.join("\n")
                    )));
                }
            }
            Ok(content)
        }
        "delegate" => {
            let count = turn
                .lead
                .ok_or_else(|| anyhow!("Only a lead agent can delegate"))?;
            let agents: Vec<crate::agent::Brief> = serde_json::from_value(args["agents"].clone())
                .map_err(|error| {
                anyhow!("`agents` must be a list of {{name, brief}}: {error}")
            })?;
            if agents.is_empty() || agents.len() > count {
                bail!("Send between 1 and {count} briefs");
            }
            let names: Vec<String> = agents.iter().map(|agent| agent.name.clone()).collect();
            let _ = turn
                .events
                .send(crate::agent::AgentEvent::Delegate { agents });
            Ok(vec![text(format!(
                "Started {}. They build now; do not edit the design yourself. End your turn with one short sentence.",
                names.join(", ")
            ))])
        }
        "edit_document" => {
            if turn.learn.is_some() {
                bail!("Learning sessions do not edit the document");
            }
            let ops = args["ops"]
                .as_array()
                .cloned()
                .ok_or_else(|| anyhow!("`ops` must be an array"))?;
            let total = ops.len();
            let project = project()?;
            let streamed = match &turn.stream {
                Some(stream) => crate::agent::stream::take(stream).await,
                None => Vec::new(),
            };
            let positional = streamed.len() == total;
            let mut streamed = streamed.into_iter().peekable();
            let mut outcomes: Vec<Option<crate::agent::stream::Outcome>> =
                Vec::with_capacity(total);
            let mut fresh = Vec::new();
            let mut fresh_index = Vec::new();
            for (index, op) in ops.into_iter().enumerate() {
                match streamed.next_if(|(raw, _)| positional || raw == &op) {
                    Some((_, outcome)) => outcomes.push(Some(outcome)),
                    None => {
                        outcomes.push(None);
                        fresh_index.push(index);
                        fresh.push(op);
                    }
                }
            }
            if !fresh.is_empty() {
                let report = edit(&project, turn, fresh);
                for applied in report.applied {
                    outcomes[fresh_index[applied.index]] = Some(Ok(applied.ids));
                }
                for failed in report.failed {
                    outcomes[fresh_index[failed.index]] = Some(Err(failed.error));
                }
            }
            let applied = outcomes
                .iter()
                .filter(|outcome| matches!(outcome, Some(Ok(_))))
                .count();
            let touched: Vec<String> = outcomes
                .iter()
                .flatten()
                .filter_map(|outcome| outcome.as_ref().ok())
                .flatten()
                .cloned()
                .collect();
            let mut lines = vec![format!("Applied {applied} of {total} ops.")];
            let mut failures = false;
            for (index, outcome) in outcomes.iter().enumerate() {
                match outcome {
                    Some(Ok(ids)) => {
                        if let Some(id) = ids.last() {
                            lines.push(format!("op {index}: {id}"));
                        }
                    }
                    Some(Err(error)) => {
                        failures = true;
                        lines.push(format!("op {index} failed: {error}"));
                    }
                    None => {}
                }
            }
            if failures {
                lines.push("Fix and resend only the failed ops.".to_string());
            }
            let moved = project.separate(&project.document.roots_of(&touched), AGENT);
            if !moved.is_empty() {
                lines.push(format!(
                    "Moved {} to the right because they overlapped other frames; keep frames apart (get_document gives rendered sizes).",
                    moved.join(", ")
                ));
            }
            Ok(vec![text(lines.join("\n"))])
        }
        "generate_image" => {
            let mode = required(args, "mode")?;
            if mode != "ai" {
                bail!(
                    "The `{mode}` mode is not available yet. Use mode ai, or draw simple artwork as inline svg nodes."
                );
            }
            let file = render_image(
                app,
                &turn.project_id,
                project()?.dir.clone(),
                required(args, "prompt")?.to_string(),
                args["size"].as_str().unwrap_or("1024x1024").to_string(),
                None,
                false,
            )?;
            Ok(vec![text(format!(
                "Generating {file} in the background (about a minute). Use it as the img src right away and keep working: the canvas shows a gray placeholder until the image lands, so never wait for it, regenerate it or judge it in view_frame."
            ))])
        }
        "read_skill" => {
            let disabled = app
                .state::<SettingsState>()
                .lock()
                .expect("settings poisoned")
                .disabled_skills
                .clone();
            Ok(vec![text(skills::read(
                &paths,
                &disabled,
                required(args, "name")?,
                args["guide"].as_str(),
            )?)])
        }
        "search_icons" => {
            let icons =
                crate::catalog::search_icons(required(args, "query")?, args["set"].as_str())
                    .await?;
            Ok(vec![text(match icons.is_empty() {
                true => "No icons found; try a simpler English word.".to_string(),
                false => icons.join("\n"),
            })])
        }
        "get_icon" => {
            let class = args["class"].as_str().unwrap_or("size-5 shrink-0");
            let mut nodes = Vec::new();
            for name in args["names"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .take(24)
            {
                let svg = crate::catalog::icon_svg(name).await?;
                nodes.push(format!(
                    "{name}: {}",
                    crate::catalog::svg_node(&svg, class)?
                ));
            }
            if nodes.is_empty() {
                bail!("Pass at least one icon name in `names`");
            }
            Ok(vec![text(nodes.join("\n"))])
        }
        "get_style" => match args["name"].as_str() {
            Some(name) => Ok(vec![text(skills::style(&paths, name)?)]),
            None => Ok(vec![text(skills::styles(&paths))]),
        },
        "read_memory" => Ok(vec![text(memory::read(
            &paths,
            Some(&turn.project_id),
            required(args, "id")?,
        )?)]),
        "remember" => {
            let scope: Scope =
                serde_json::from_value(args["scope"].clone()).unwrap_or(Scope::Global);
            let kind: Kind =
                serde_json::from_value(args["kind"].clone()).unwrap_or(Kind::Preference);
            let (status, source) = match &turn.learn {
                Some(Learn::Distill { .. }) => (Status::Pending, "signals".to_string()),
                None => (Status::Pending, "conversation".to_string()),
            };
            let front = Front {
                name: required(args, "name")?.to_string(),
                description: required(args, "description")?.to_string(),
                kind,
                status,
                source,
                created: 0,
            };
            let body = args["body"].as_str().unwrap_or_default().to_string();
            let existing = args["id"].as_str().and_then(|id| {
                memory::list(&paths, Some(&turn.project_id))
                    .into_iter()
                    .find(|memory| memory.id == id)
            });
            let memory = match existing {
                Some(existing) => {
                    let updated = memory::Memory {
                        front: Front {
                            created: existing.front.created,
                            ..front
                        },
                        body,
                        ..existing
                    };
                    memory::save(&paths, Some(&turn.project_id), &updated)?;
                    updated
                }
                None => memory::create(&paths, Some(&turn.project_id), scope, front, body)?,
            };
            match status {
                Status::Active => Ok(vec![text(format!("Saved memory `{}`.", memory.id))]),
                Status::Pending => Ok(vec![text(format!(
                    "Sent `{}` to the user's inbox for approval.",
                    memory.id
                ))]),
            }
        }
        "view_reference" => {
            let id = required(args, "id")?;
            let reference = memory::references(&paths)
                .into_iter()
                .find(|reference| reference.id == id)
                .ok_or_else(|| anyhow!("Reference not found"))?;
            let mut content = vec![text(format!(
                "{} screen(s) of one reference; study them together. Note from the user: {}",
                reference.files.len(),
                reference.note
            ))];
            for file in &reference.files {
                let bytes = std::fs::read(paths.taste().join("references").join(file))?;
                let mime = match file.rsplit('.').next().unwrap_or_default() {
                    "html" => {
                        content.push(text(String::from_utf8_lossy(&bytes)));
                        continue;
                    }
                    "jpg" | "jpeg" => "image/jpeg",
                    "webp" => "image/webp",
                    "gif" => "image/gif",
                    _ => "image/png",
                };
                content.push(json!({ "type": "image", "data": base64::engine::general_purpose::STANDARD.encode(bytes), "mimeType": mime }));
            }
            Ok(content)
        }
        "export" => {
            let project = project()?;
            let id = required(args, "id")?;
            let (_, root_name, _) = project
                .document
                .roots()
                .into_iter()
                .find(|(root, _, _)| root == id)
                .ok_or_else(|| anyhow!("`{id}` is not a root"))?;
            let body = project.document.html(id, false)?;
            let page = format!(
                "<!doctype html>\n<html>\n<head>\n<meta charset=\"utf-8\" />\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />\n<title>{root_name}</title>\n<script src=\"https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.3.5\"></script>\n</head>\n<body>\n{body}</body>\n</html>\n"
            );
            let path = project.dir.join(format!("export-{id}.html"));
            std::fs::write(&path, page)?;
            Ok(vec![text(format!("Exported to {}", path.display()))])
        }
        other => bail!("Unknown tool {other}"),
    }
}
