pub mod code;
pub mod store;

use std::collections::{HashMap, HashSet};

use anyhow::{Context, Result, anyhow, bail};
use serde::{Deserialize, Serialize};
use serde_json::{Map as JsonMap, Value};
use yrs::updates::decoder::Decode;
use yrs::{
    Any, Array, ArrayPrelim, ArrayRef, Doc, In, Map, MapPrelim, MapRef, Out, ReadTxn, Transact,
    TransactionMut, Update,
};

pub const LOCAL: &str = "local";
pub const AGENT: &str = "agent";
pub const LOAD: &str = "load";
pub const REMOTE: &str = "remote";

const BLOCKED_TAGS: [&str; 5] = ["script", "iframe", "object", "embed", "base"];
const HTML_BUDGET: usize = 40_000;
const VOID_TAGS: [&str; 8] = ["img", "input", "br", "hr", "meta", "link", "source", "wbr"];
const ROOT_GAP: f64 = 160.0;
const SECTION_PAD: f64 = 80.0;
const SECTION_TOP: f64 = 120.0;
const SECTION_GAP: f64 = 80.0;
pub const LAYOUT: &str = "layout";
pub const MOBILE_WIDTH: f64 = 390.0;
pub const MOBILE_HEIGHT: f64 = 844.0;
pub const MOBILE_GAP: f64 = 80.0;
const RESPONSIVE_FROM: f64 = 1024.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RootKind {
    Screen,
    Slide,
    Section,
    Component,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct Frame {
    #[serde(default)]
    pub x: f64,
    #[serde(default)]
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

pub struct Rendered {
    pub name: String,
    pub width: f64,
    pub height: f64,
    pub slide: bool,
    pub previous: Option<String>,
    pub next: Option<String>,
    pub html: String,
    pub theme: String,
    pub class: String,
}

#[derive(Debug, Deserialize)]
pub struct NodeInput {
    pub id: Option<String>,
    pub tag: String,
    #[serde(default)]
    pub class: String,
    pub text: Option<String>,
    #[serde(default)]
    pub attrs: JsonMap<String, Value>,
    #[serde(default)]
    pub style: JsonMap<String, Value>,
    #[serde(default)]
    pub children: Vec<NodeInput>,
    pub component: Option<String>,
    pub kind: Option<String>,
    pub name: Option<String>,
    #[serde(default)]
    pub overrides: JsonMap<String, Value>,
    #[serde(default)]
    pub props: JsonMap<String, Value>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "op", rename_all = "snake_case")]
pub enum Op {
    AddRoot {
        kind: RootKind,
        name: String,
        frame: Option<Frame>,
        page: Option<String>,
        beside: Option<String>,
        below: Option<String>,
        node: NodeInput,
    },
    AddPage {
        name: String,
    },
    RenamePage {
        id: String,
        name: String,
    },
    DeletePage {
        id: String,
    },
    SetTokens {
        tokens: JsonMap<String, Value>,
    },
    Duplicate {
        id: String,
        name: Option<String>,
        beside: Option<String>,
        below: Option<String>,
    },
    Insert {
        parent: String,
        index: Option<u32>,
        node: NodeInput,
    },
    Update {
        id: String,
        tag: Option<String>,
        class: Option<String>,
        text: Option<String>,
        attrs: Option<JsonMap<String, Value>>,
        style: Option<JsonMap<String, Value>>,
        overrides: Option<JsonMap<String, Value>>,
        props: Option<JsonMap<String, Value>>,
        name: Option<String>,
        frame: Option<Frame>,
        page: Option<String>,
        kind: Option<RootKind>,
        mode: Option<String>,
        theme: Option<String>,
        section: Option<String>,
    },
    Group {
        ids: Vec<String>,
        id: Option<String>,
        name: Option<String>,
    },
    Move {
        id: String,
        parent: Option<String>,
        index: Option<u32>,
    },
    Delete {
        id: String,
    },
    MakeComponent {
        id: String,
        name: String,
        #[serde(default)]
        replace: Vec<String>,
    },
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditReport {
    pub applied: Vec<Applied>,
    pub failed: Vec<Failed>,
}

#[derive(Debug, Serialize)]
pub struct Applied {
    pub index: usize,
    pub ids: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct Failed {
    pub index: usize,
    pub error: String,
}

#[derive(Default)]
pub struct State {
    nodes: HashMap<String, JsonMap<String, Value>>,
    root: Vec<String>,
    pages: JsonMap<String, Value>,
    tokens: JsonMap<String, Value>,
}

impl State {
    fn subtree(&self, id: &str) -> Vec<String> {
        let mut out = Vec::new();
        let mut pending = vec![id.to_string()];
        while let Some(id) = pending.pop() {
            let Some(node) = self.nodes.get(&id) else {
                continue;
            };
            if let Some(Value::Array(children)) = node.get("children") {
                pending.extend(
                    children
                        .iter()
                        .rev()
                        .filter_map(|child| child.as_str().map(String::from)),
                );
            }
            out.push(id);
        }
        out
    }

    pub fn fingerprint(&self, root: &str) -> Option<String> {
        if !self.root.iter().any(|id| id == root) {
            return None;
        }
        let nodes: Vec<(String, JsonMap<String, Value>)> = self
            .subtree(root)
            .into_iter()
            .filter_map(|id| {
                let mut node = self.nodes.get(&id)?.clone();
                node.remove("frame");
                node.remove("page");
                Some((id, node))
            })
            .collect();
        serde_json::to_string(&nodes).ok()
    }

    pub fn signatures(&self, root: &str) -> Vec<(String, String)> {
        self.subtree(root)
            .into_iter()
            .filter_map(|id| {
                let mut node = self.nodes.get(&id)?.clone();
                node.remove("frame");
                node.remove("page");
                Some((id, serde_json::to_string(&node).ok()?))
            })
            .collect()
    }
}

pub struct Document {
    pub doc: Doc,
    nodes: MapRef,
    root: ArrayRef,
    pages: MapRef,
    tokens: MapRef,
    heights: std::sync::Mutex<std::collections::HashMap<String, f64>>,
}

const DEFAULT_PAGE: &str = "page";
const GOOGLE_FONT: &str = "google:";
const THEME: &str = "theme:";
const INLINE_TAGS: [&str; 14] = [
    "span", "br", "strong", "em", "b", "i", "a", "code", "small", "sub", "sup", "mark", "s", "u",
];
const TOKEN_NAMESPACES: [&str; 9] = [
    "color",
    "font",
    "text",
    "font-weight",
    "radius",
    "shadow",
    "tracking",
    "leading",
    "spacing",
];

fn any(value: impl Into<Any>) -> In {
    In::Any(value.into())
}

fn json_in(value: JsonMap<String, Value>) -> Result<In> {
    Ok(In::Any(serde_json::from_value(Value::Object(value))?))
}

fn new_id() -> String {
    format!("n{}", &uuid::Uuid::new_v4().simple().to_string()[..8])
}

fn renew(node: &mut Value) {
    fn walk(node: &mut Value, ids: &mut HashMap<String, String>, nested: bool) {
        let fresh = new_id();
        if nested && node["kind"].as_str() == Some("component") {
            let main = node["id"].as_str().unwrap_or_default().to_string();
            *node = serde_json::json!({ "id": fresh, "tag": "instance", "component": main });
            return;
        }
        if let Some(old) = node["id"].as_str() {
            ids.insert(old.to_string(), fresh.clone());
        }
        node["id"] = Value::String(fresh);
        if let Some(children) = node["children"].as_array_mut() {
            children.iter_mut().for_each(|child| walk(child, ids, true));
        }
    }
    let mut ids = HashMap::new();
    walk(node, &mut ids, false);
    if let Some(props) = node.get_mut("props").and_then(Value::as_object_mut) {
        for prop in props.values_mut() {
            if let Some(target) = prop.get_mut("node")
                && let Some(fresh) = target.as_str().and_then(|old| ids.get(old))
            {
                *target = Value::String(fresh.clone());
            }
        }
    }
}

fn merge_patch(out: &mut JsonMap<String, Value>, node: &str, patch: &JsonMap<String, Value>) {
    let Value::Object(target) = out
        .entry(node.to_string())
        .or_insert_with(|| Value::Object(JsonMap::new()))
    else {
        return;
    };
    for (key, value) in patch {
        match (target.get_mut(key), value) {
            (Some(Value::Object(current)), Value::Object(extra)) if key == "attrs" => {
                current.extend(extra.clone())
            }
            _ => {
                target.insert(key.clone(), value.clone());
            }
        }
    }
}

pub fn resolve(
    component: &str,
    definition: &JsonMap<String, Value>,
    values: &JsonMap<String, Value>,
    overrides: &JsonMap<String, Value>,
) -> JsonMap<String, Value> {
    let mut out = JsonMap::new();
    let mut root = JsonMap::new();
    for (name, prop) in definition {
        let value = values.get(name).or_else(|| prop.get("default"));
        let node = prop.get("node").and_then(Value::as_str);
        match (prop.get("type").and_then(Value::as_str), value) {
            (Some("variant"), Some(Value::String(value))) => {
                root.insert(format!("data-{name}"), Value::String(value.clone()));
            }
            (Some("boolean"), Some(Value::Bool(on))) => {
                root.insert(format!("data-{name}"), Value::String(on.to_string()));
                if let (Some(node), false) = (node, on) {
                    merge_patch(
                        &mut out,
                        node,
                        &JsonMap::from_iter([("hidden".to_string(), Value::Bool(true))]),
                    );
                }
            }
            (Some("text"), Some(Value::String(text))) => {
                if let Some(node) = node {
                    merge_patch(
                        &mut out,
                        node,
                        &JsonMap::from_iter([("text".to_string(), Value::String(text.clone()))]),
                    );
                }
            }
            _ => {}
        }
    }
    if !root.is_empty() {
        merge_patch(
            &mut out,
            component,
            &JsonMap::from_iter([("attrs".to_string(), Value::Object(root))]),
        );
    }
    for (node, patch) in overrides {
        if let Value::Object(patch) = patch {
            merge_patch(&mut out, node, patch);
        }
    }
    out
}

fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

const SVG_TAGS: [&str; 39] = [
    "altGlyph",
    "altGlyphDef",
    "altGlyphItem",
    "animateColor",
    "animateMotion",
    "animateTransform",
    "clipPath",
    "feBlend",
    "feColorMatrix",
    "feComponentTransfer",
    "feComposite",
    "feConvolveMatrix",
    "feDiffuseLighting",
    "feDisplacementMap",
    "feDistantLight",
    "feDropShadow",
    "feFlood",
    "feFuncA",
    "feFuncB",
    "feFuncG",
    "feFuncR",
    "feGaussianBlur",
    "feImage",
    "feMerge",
    "feMergeNode",
    "feMorphology",
    "feOffset",
    "fePointLight",
    "feSpecularLighting",
    "feSpotLight",
    "feTile",
    "feTurbulence",
    "foreignObject",
    "glyphRef",
    "linearGradient",
    "radialGradient",
    "textPath",
    "solidColor",
    "hatchPath",
];

fn check_tag(tag: &str) -> Result<String> {
    let tag = tag.trim().to_ascii_lowercase();
    if let Some(svg) = SVG_TAGS.iter().find(|svg| svg.eq_ignore_ascii_case(&tag)) {
        return Ok(svg.to_string());
    }
    if tag.is_empty() || !tag.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        bail!("Invalid tag `{tag}`");
    }
    if BLOCKED_TAGS.contains(&tag.as_str()) {
        bail!("`<{tag}>` is not allowed on the canvas");
    }
    Ok(tag)
}

impl Document {
    pub fn new() -> Self {
        let doc = Doc::new();
        let nodes = doc.get_or_insert_map("nodes");
        let root = doc.get_or_insert_array("root");
        let pages = doc.get_or_insert_map("pages");
        let tokens = doc.get_or_insert_map("tokens");
        Self {
            doc,
            nodes,
            root,
            pages,
            tokens,
            heights: Default::default(),
        }
    }

    pub fn scopes(&self) -> (&MapRef, &ArrayRef, &MapRef, &MapRef) {
        (&self.nodes, &self.root, &self.pages, &self.tokens)
    }

    fn all_tokens<T: ReadTxn>(&self, txn: &T) -> Vec<(String, String)> {
        let mut tokens: Vec<(String, String)> = self
            .tokens
            .iter(txn)
            .filter_map(|(name, value)| match value {
                Out::Any(Any::String(value)) => Some((name.to_string(), value.to_string())),
                _ => None,
            })
            .collect();
        tokens.sort();
        tokens
    }

    fn tokens<T: ReadTxn>(&self, txn: &T) -> Vec<(String, String)> {
        self.all_tokens(txn)
            .into_iter()
            .filter(|(name, _)| {
                !name.starts_with("dark:")
                    && !name.starts_with(GOOGLE_FONT)
                    && !name.starts_with(THEME)
            })
            .collect()
    }

    pub(crate) fn themes<T: ReadTxn>(&self, txn: &T) -> Vec<(String, String)> {
        self.all_tokens(txn)
            .into_iter()
            .filter_map(|(name, label)| {
                let slug = name.strip_prefix(THEME)?;
                (!slug.contains(':')).then(|| (slug.to_string(), label))
            })
            .collect()
    }

    fn theme_tokens<T: ReadTxn>(&self, txn: &T, slug: &str, dark: bool) -> Vec<(String, String)> {
        let prefix = format!("{THEME}{slug}:");
        self.all_tokens(txn)
            .into_iter()
            .filter_map(|(name, value)| {
                let rest = name.strip_prefix(&prefix)?;
                match (dark, rest.strip_prefix("dark:")) {
                    (true, Some(token)) => Some((token.to_string(), value)),
                    (false, None) => Some((rest.to_string(), value)),
                    _ => None,
                }
            })
            .collect()
    }

    fn root_theme<T: ReadTxn>(&self, txn: &T, id: &str) -> Option<String> {
        let slug = self
            .node(txn, &self.root_of(txn, id))
            .and_then(|map| Self::string(&map, txn, "theme"))?;
        self.themes(txn)
            .iter()
            .any(|(theme, _)| *theme == slug)
            .then_some(slug)
    }

    pub(crate) fn root_class<T: ReadTxn>(&self, txn: &T, id: &str) -> String {
        let mut classes = Vec::new();
        if self.is_dark(txn, id) {
            classes.push("dark".to_string());
        }
        if let Some(slug) = self.root_theme(txn, id) {
            classes.push(format!("theme-{slug}"));
        }
        classes.join(" ")
    }

    fn fonts<T: ReadTxn>(&self, txn: &T) -> Vec<(String, String)> {
        self.all_tokens(txn)
            .into_iter()
            .filter_map(|(name, spec)| Some((name.strip_prefix(GOOGLE_FONT)?.to_string(), spec)))
            .collect()
    }

    fn dark_tokens<T: ReadTxn>(&self, txn: &T) -> Vec<(String, String)> {
        self.all_tokens(txn)
            .into_iter()
            .filter_map(|(name, value)| Some((name.strip_prefix("dark:")?.to_string(), value)))
            .collect()
    }

    fn is_dark<T: ReadTxn>(&self, txn: &T, id: &str) -> bool {
        self.node(txn, &self.root_of(txn, id))
            .and_then(|map| Self::string(&map, txn, "mode"))
            .as_deref()
            == Some("dark")
    }

    pub fn pages<T: ReadTxn>(&self, txn: &T) -> Vec<(String, String)> {
        let mut pages: Vec<(String, String, f64)> = self
            .pages
            .iter(txn)
            .filter_map(|(id, value)| {
                let Out::Any(Any::Map(page)) = value else {
                    return None;
                };
                let name = match page.get("name") {
                    Some(Any::String(name)) => name.to_string(),
                    _ => "Page".to_string(),
                };
                let order = match page.get("order") {
                    Some(Any::Number(order)) => order.as_f64().unwrap_or(0.0),
                    _ => 0.0,
                };
                Some((id.to_string(), name, order))
            })
            .collect();
        pages.sort_by(|a, b| a.2.total_cmp(&b.2));
        match pages.is_empty() {
            true => vec![(DEFAULT_PAGE.to_string(), "Page 1".to_string())],
            false => pages.into_iter().map(|(id, name, _)| (id, name)).collect(),
        }
    }

    fn page_of<T: ReadTxn>(&self, txn: &T, map: &MapRef) -> String {
        let pages = self.pages(txn);
        Self::string(map, txn, "page")
            .filter(|page| pages.iter().any(|(id, _)| id == page))
            .unwrap_or_else(|| pages[0].0.clone())
    }

    fn require_page<T: ReadTxn>(&self, txn: &T, id: &str) -> Result<()> {
        match self.pages(txn).iter().any(|(page, _)| page == id) {
            true => Ok(()),
            false => bail!("No page `{id}`"),
        }
    }

    fn write_page(&self, txn: &mut TransactionMut, id: &str, name: &str, order: f64) {
        let page = Any::from(std::collections::HashMap::from([
            ("name".to_string(), Any::from(name)),
            ("order".to_string(), Any::from(order)),
        ]));
        self.pages.insert(txn, id, In::Any(page));
    }

    fn materialize_pages(&self, txn: &mut TransactionMut) {
        if self.pages.len(txn) == 0 {
            self.write_page(txn, DEFAULT_PAGE, "Page 1", 0.0);
        }
    }

    pub fn set_height(&self, id: &str, height: f64) {
        self.heights
            .lock()
            .expect("heights poisoned")
            .insert(id.to_string(), height);
    }

    fn rendered<T: ReadTxn>(&self, txn: &T, id: &str) -> Option<Frame> {
        let frame = Self::frame(&self.node(txn, id)?, txn)?;
        if !self.members(txn, id).is_empty() {
            return Some(frame);
        }
        let measured = self
            .heights
            .lock()
            .expect("heights poisoned")
            .get(id)
            .copied()
            .unwrap_or(0.0);
        let height = match frame.height.max(measured) {
            0.0 => 400.0,
            height => height,
        };
        Some(Frame { height, ..frame })
    }

    fn is_responsive<T: ReadTxn>(&self, txn: &T, id: &str) -> bool {
        self.node(txn, id).is_some_and(|map| {
            Self::string(&map, txn, "kind").as_deref() == Some("screen")
                && Self::frame(&map, txn).is_some_and(|frame| frame.width >= RESPONSIVE_FROM)
        })
    }

    pub fn responsive(&self, id: &str) -> bool {
        self.is_responsive(&self.doc.transact(), id)
    }

    fn mobile_height(&self, id: &str) -> f64 {
        self.heights
            .lock()
            .expect("heights poisoned")
            .get(&format!("{id}:mobile"))
            .copied()
            .unwrap_or(MOBILE_HEIGHT)
            .max(MOBILE_HEIGHT)
    }

    fn footprint<T: ReadTxn>(&self, txn: &T, id: &str) -> Option<Frame> {
        let frame = self.rendered(txn, id)?;
        match self.is_responsive(txn, id) {
            true => Some(Frame {
                width: frame.width + MOBILE_GAP + MOBILE_WIDTH,
                height: frame.height.max(self.mobile_height(id)),
                ..frame
            }),
            false => Some(frame),
        }
    }

    fn page_frames<T: ReadTxn>(&self, txn: &T, page: &str) -> Vec<(String, Frame)> {
        Self::ids(&self.root, txn)
            .into_iter()
            .filter(|id| {
                self.node(txn, id)
                    .is_some_and(|map| self.page_of(txn, &map) == page)
                    && !self.in_section(txn, id)
            })
            .filter_map(|id| self.footprint(txn, &id).map(|frame| (id, frame)))
            .collect()
    }

    pub fn separate(&self, txn: &mut TransactionMut, ids: &[String]) -> Vec<String> {
        let mut moved = Vec::new();
        for id in ids {
            let (Some(map), Some(frame)) = (self.node(txn, id), self.footprint(txn, id)) else {
                continue;
            };
            if !self.is_root(txn, id) || self.in_section(txn, id) {
                continue;
            }
            let page = self.page_of(txn, &map);
            let slot = self.free_slot(txn, &page, frame, id);
            if slot.x == frame.x {
                continue;
            }
            let Some(stored) = Self::frame(&map, txn) else {
                continue;
            };
            if let Ok(value) = serde_json::to_value(Frame {
                x: slot.x,
                ..stored
            })
            .and_then(serde_json::from_value)
            {
                map.insert(txn, "frame", In::Any(value));
                self.arrange(txn, id);
                moved.push(id.clone());
            }
        }
        moved
    }

    pub fn reflow(&self, txn: &mut TransactionMut, id: &str) {
        let id = id.strip_suffix(":mobile").unwrap_or(id);
        if let Some(section) = self
            .node(txn, id)
            .and_then(|map| Self::string(&map, txn, "section"))
        {
            self.arrange(txn, &section);
        }
    }

    fn node<T: ReadTxn>(&self, txn: &T, id: &str) -> Option<MapRef> {
        match self.nodes.get(txn, id) {
            Some(Out::YMap(map)) => Some(map),
            _ => None,
        }
    }

    fn require<T: ReadTxn>(&self, txn: &T, id: &str) -> Result<MapRef> {
        self.node(txn, id)
            .ok_or_else(|| anyhow!("Node `{id}` not found"))
    }

    fn string<T: ReadTxn>(map: &MapRef, txn: &T, key: &str) -> Option<String> {
        match map.get(txn, key) {
            Some(Out::Any(Any::String(value))) => Some(value.to_string()),
            _ => None,
        }
    }

    fn object<T: ReadTxn>(map: &MapRef, txn: &T, key: &str) -> JsonMap<String, Value> {
        match map.get(txn, key) {
            Some(Out::Any(value)) => match serde_json::to_value(&value) {
                Ok(Value::Object(object)) => object,
                _ => JsonMap::new(),
            },
            _ => JsonMap::new(),
        }
    }

    fn children_ref<T: ReadTxn>(map: &MapRef, txn: &T) -> Option<ArrayRef> {
        match map.get(txn, "children") {
            Some(Out::YArray(array)) => Some(array),
            _ => None,
        }
    }

    fn ids<T: ReadTxn>(array: &ArrayRef, txn: &T) -> Vec<String> {
        array
            .iter(txn)
            .filter_map(|value| match value {
                Out::Any(Any::String(id)) => Some(id.to_string()),
                _ => None,
            })
            .collect()
    }

    fn children<T: ReadTxn>(map: &MapRef, txn: &T) -> Vec<String> {
        Self::children_ref(map, txn)
            .map(|array| Self::ids(&array, txn))
            .unwrap_or_default()
    }

    fn frame<T: ReadTxn>(map: &MapRef, txn: &T) -> Option<Frame> {
        match map.get(txn, "frame") {
            Some(Out::Any(value)) => serde_json::to_value(&value)
                .ok()
                .and_then(|value| serde_json::from_value(value).ok()),
            _ => None,
        }
    }

    fn is_root<T: ReadTxn>(&self, txn: &T, id: &str) -> bool {
        Self::ids(&self.root, txn).iter().any(|root| root == id)
    }

    fn descendants<T: ReadTxn>(&self, txn: &T, id: &str, out: &mut Vec<String>) {
        out.push(id.to_string());
        if let Some(map) = self.node(txn, id) {
            for child in Self::children(&map, txn) {
                self.descendants(txn, &child, out);
            }
        }
    }

    fn root_of<T: ReadTxn>(&self, txn: &T, id: &str) -> String {
        let mut current = id.to_string();
        while let Some(parent) = self
            .node(txn, &current)
            .and_then(|node| Self::string(&node, txn, "parent"))
            .filter(|parent| !parent.is_empty())
        {
            current = parent;
        }
        current
    }

    fn mains_around<T: ReadTxn>(&self, txn: &T, id: &str) -> HashSet<String> {
        let mut found = HashSet::new();
        let mut current = Some(id.to_string()).filter(|id| !id.is_empty());
        while let Some(node) = current {
            let map = self.node(txn, &node);
            if map
                .as_ref()
                .and_then(|map| Self::string(map, txn, "kind"))
                .as_deref()
                == Some("component")
            {
                found.insert(node.clone());
            }
            current = map
                .and_then(|map| Self::string(&map, txn, "parent"))
                .filter(|parent| !parent.is_empty());
        }
        found
    }

    fn renders_any<T: ReadTxn>(
        &self,
        txn: &T,
        component: &str,
        targets: &HashSet<String>,
        seen: &mut HashSet<String>,
    ) -> bool {
        if !seen.insert(component.to_string()) {
            return false;
        }
        let mut nodes = Vec::new();
        self.descendants(txn, component, &mut nodes);
        nodes.iter().any(|node| {
            targets.contains(node)
                || self
                    .node(txn, node)
                    .and_then(|map| Self::string(&map, txn, "component"))
                    .is_some_and(|inner| self.renders_any(txn, &inner, targets, seen))
        })
    }

    pub fn has_node(&self, id: &str) -> bool {
        let txn = self.doc.transact();
        self.node(&txn, id).is_some()
    }

    fn validate<T: ReadTxn>(
        &self,
        txn: &T,
        input: &NodeInput,
        parent: &str,
        seen: &mut HashSet<String>,
    ) -> Result<()> {
        let tag = check_tag(&input.tag)?;
        if let Some(id) = &input.id {
            if id.is_empty()
                || !id
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
            {
                bail!("Invalid id `{id}`: use letters, digits, - and _");
            }
            if self.node(txn, id).is_some() || !seen.insert(id.clone()) {
                bail!("Id `{id}` is already used");
            }
        }
        if tag == "instance" {
            let component = input
                .component
                .as_deref()
                .ok_or_else(|| anyhow!("An instance needs `component`"))?;
            let main = self.require(txn, component)?;
            if Self::string(&main, txn, "kind").as_deref() != Some("component") {
                bail!("`{component}` is not a component");
            }
            if self.renders_any(
                txn,
                component,
                &self.mains_around(txn, parent),
                &mut HashSet::new(),
            ) {
                bail!("A component cannot contain an instance of itself");
            }
            if !input.children.is_empty() {
                bail!("An instance has no children; use `overrides` to change its content");
            }
            self.check_values(txn, component, &input.props)?;
        } else if !input.props.is_empty() && input.kind.as_deref() != Some("component") {
            bail!(
                "Only instances and components take `props`; set a component's props on its main element"
            );
        }
        match input.kind.as_deref() {
            None => {}
            Some("component") if tag != "instance" => {}
            Some(other) => bail!("`kind` on an element can only be \"component\" (got `{other}`)"),
        }
        for child in &input.children {
            self.validate(txn, child, parent, seen)?;
        }
        Ok(())
    }

    fn check_values<T: ReadTxn>(
        &self,
        txn: &T,
        component: &str,
        values: &JsonMap<String, Value>,
    ) -> Result<()> {
        let definition = self
            .node(txn, component)
            .map(|map| Self::object(&map, txn, "props"))
            .unwrap_or_default();
        for (name, value) in values {
            let Some(prop) = definition.get(name) else {
                bail!(
                    "`{component}` has no prop `{name}` (its props: {})",
                    definition.keys().cloned().collect::<Vec<_>>().join(", ")
                );
            };
            let valid = match prop.get("type").and_then(Value::as_str) {
                Some("variant") => value.as_str().is_some_and(|value| {
                    prop.get("options")
                        .and_then(Value::as_array)
                        .is_some_and(|options| {
                            options.iter().any(|option| option.as_str() == Some(value))
                        })
                }),
                Some("text") => value.is_string(),
                Some("boolean") => value.is_boolean(),
                _ => false,
            };
            if !valid {
                bail!("Invalid value {value} for prop `{name}` ({prop})");
            }
        }
        Ok(())
    }

    fn check_definition<T: ReadTxn>(
        &self,
        txn: &T,
        id: &str,
        definition: &JsonMap<String, Value>,
    ) -> Result<()> {
        let slug = |value: &str| {
            value.starts_with(|c: char| c.is_ascii_lowercase())
                && value
                    .chars()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        };
        let mut inside = Vec::new();
        self.descendants(txn, id, &mut inside);
        for (name, prop) in definition {
            if !slug(name) {
                bail!("Invalid prop name `{name}`: use lowercase letters, digits and -");
            }
            let node = prop.get("node").and_then(Value::as_str);
            if let Some(node) = node
                && (node == id || !inside.iter().any(|inner| inner == node))
            {
                bail!("Prop `{name}`: `{node}` is not an element inside this component");
            }
            let default = prop.get("default");
            match prop.get("type").and_then(Value::as_str) {
                Some("variant") => {
                    let options: Vec<&str> = prop
                        .get("options")
                        .and_then(Value::as_array)
                        .map(|options| options.iter().filter_map(Value::as_str).collect())
                        .unwrap_or_default();
                    if options.is_empty() || !options.iter().all(|option| slug(option)) {
                        bail!(
                            "Variant `{name}` needs `options`: a list of values (lowercase letters, digits, -)"
                        );
                    }
                    if !default
                        .and_then(Value::as_str)
                        .is_some_and(|default| options.contains(&default))
                    {
                        bail!("Variant `{name}` needs a `default` from its options");
                    }
                }
                Some("text") if node.is_some() && default.is_none_or(Value::is_string) => {}
                Some("text") => bail!(
                    "Text prop `{name}` needs `node` (the element whose text it sets) and a string `default` if any"
                ),
                Some("boolean") if default.is_some_and(Value::is_boolean) => {}
                Some("boolean") => bail!("Boolean prop `{name}` needs a true or false `default`"),
                _ => bail!("Prop `{name}` needs `type`: \"variant\", \"text\" or \"boolean\""),
            }
        }
        Ok(())
    }

    fn write(
        &self,
        txn: &mut TransactionMut,
        input: NodeInput,
        parent: &str,
        created: &mut Vec<String>,
    ) -> Result<String> {
        let id = input.id.clone().unwrap_or_else(new_id);
        let mut children = Vec::new();
        for child in input.children {
            children.push(self.write(txn, child, &id, created)?);
        }
        let mut fields: Vec<(&str, In)> = vec![
            ("tag", any(check_tag(&input.tag)?)),
            ("class", any(input.class)),
            ("parent", any(parent)),
            (
                "children",
                In::Array(ArrayPrelim::from_iter(children.into_iter().map(any))),
            ),
        ];
        if let Some(text) = input.text.filter(|text| !text.is_empty()) {
            fields.push(("text", any(text)));
        }
        if !input.attrs.is_empty() {
            fields.push(("attrs", json_in(input.attrs)?));
        }
        if !input.style.is_empty() {
            fields.push(("style", json_in(input.style)?));
        }
        if let Some(component) = input.component {
            fields.push(("component", any(component)));
        }
        if input.kind.as_deref() == Some("component") {
            fields.push(("kind", any("component")));
        }
        if let Some(name) = input.name.filter(|name| !name.is_empty()) {
            fields.push(("name", any(name)));
        }
        if !input.overrides.is_empty() {
            fields.push(("overrides", json_in(input.overrides)?));
        }
        if !input.props.is_empty() {
            fields.push(("props", json_in(input.props)?));
        }
        self.nodes
            .insert(txn, id.clone(), MapPrelim::from_iter(fields));
        created.push(id.clone());
        Ok(id)
    }

    fn free_slot<T: ReadTxn>(&self, txn: &T, page: &str, mut frame: Frame, skip: &str) -> Frame {
        let others: Vec<Frame> = self
            .page_frames(txn, page)
            .into_iter()
            .filter(|(id, _)| id != skip)
            .map(|(_, other)| other)
            .collect();
        let height = frame.height.max(400.0);
        while let Some(hit) = others.iter().find(|other| {
            frame.x < other.x + other.width
                && other.x < frame.x + frame.width
                && frame.y < other.y + other.height
                && other.y < frame.y + height
        }) {
            frame.x = hit.x + hit.width + ROOT_GAP;
        }
        frame
    }

    pub fn apply(&self, txn: &mut TransactionMut, ops: Vec<Value>) -> EditReport {
        let mut report = EditReport::default();
        for (index, raw) in ops.into_iter().enumerate() {
            let outcome = serde_json::from_value::<Op>(raw)
                .context("Invalid op")
                .and_then(|op| self.apply_op(txn, op));
            match outcome {
                Ok(ids) => report.applied.push(Applied { index, ids }),
                Err(error) => report.failed.push(Failed {
                    index,
                    error: format!("{error:#}"),
                }),
            }
        }
        self.organize(txn);
        report
    }

    fn members<T: ReadTxn>(&self, txn: &T, section: &str) -> Vec<String> {
        Self::ids(&self.root, txn)
            .into_iter()
            .filter(|id| {
                self.node(txn, id)
                    .and_then(|map| Self::string(&map, txn, "section"))
                    .is_some_and(|owner| owner == section)
            })
            .collect()
    }

    fn in_section<T: ReadTxn>(&self, txn: &T, id: &str) -> bool {
        self.node(txn, id)
            .and_then(|map| Self::string(&map, txn, "section"))
            .is_some_and(|section| self.is_root(txn, &section))
    }

    pub fn organize(&self, txn: &mut TransactionMut) {
        for (page, _) in self.pages(txn) {
            let loose: Vec<String> = Self::ids(&self.root, txn)
                .into_iter()
                .filter(|id| {
                    self.node(txn, id).is_some_and(|map| {
                        Self::string(&map, txn, "kind").as_deref() == Some("component")
                            && self.page_of(txn, &map) == page
                            && !self.in_section(txn, id)
                    })
                })
                .collect();
            if loose.is_empty() {
                continue;
            }
            let board = Self::ids(&self.root, txn).into_iter().find(|id| {
                self.node(txn, id).is_some_and(|map| {
                    Self::string(&map, txn, "kind").as_deref() == Some("section")
                        && Self::string(&map, txn, "name").as_deref() == Some("Components")
                        && self.page_of(txn, &map) == page
                        && Self::string(&map, txn, "section").is_none()
                })
            });
            let Some(board) = board else {
                let _ = self.apply_op(
                    txn,
                    Op::Group {
                        ids: loose,
                        id: None,
                        name: Some("Components".to_string()),
                    },
                );
                continue;
            };
            for id in loose {
                if let Some(map) = self.node(txn, &id) {
                    map.insert(txn, "section", any(board.clone()));
                }
            }
        }
        for section in Self::ids(&self.root, txn) {
            self.arrange(txn, &section);
        }
    }

    fn arrange(&self, txn: &mut TransactionMut, section: &str) {
        let members = self.members(txn, section);
        let Some(map) = self.node(txn, section).filter(|_| !members.is_empty()) else {
            return;
        };
        let Some(frame) = Self::frame(&map, txn) else {
            return;
        };
        let boxes: Vec<(String, Frame)> = members
            .iter()
            .filter_map(|id| self.footprint(txn, id).map(|frame| (id.clone(), frame)))
            .collect();
        let widest = boxes.iter().map(|(_, f)| f.width).fold(0.0, f64::max);
        let width = frame.width.max(widest + 2.0 * SECTION_PAD);
        let (mut x, mut y, mut row) = (SECTION_PAD, SECTION_TOP, 0.0_f64);
        for (id, footprint) in &boxes {
            if x > SECTION_PAD && x + footprint.width > width - SECTION_PAD {
                x = SECTION_PAD;
                y += row + SECTION_GAP;
                row = 0.0;
            }
            if let Some(member) = self.node(txn, id)
                && let Some(stored) = Self::frame(&member, txn)
                && (stored.x != frame.x + x || stored.y != frame.y + y)
                && let Ok(value) = serde_json::to_value(Frame {
                    x: frame.x + x,
                    y: frame.y + y,
                    ..stored
                })
                .and_then(serde_json::from_value)
            {
                member.insert(txn, "frame", In::Any(value));
            }
            x += footprint.width + SECTION_GAP;
            row = row.max(footprint.height);
        }
        let height = y + row + SECTION_PAD;
        if (width != frame.width || height != frame.height)
            && let Ok(value) = serde_json::to_value(Frame {
                width,
                height,
                ..frame
            })
            .and_then(serde_json::from_value)
        {
            map.insert(txn, "frame", In::Any(value));
        }
    }

    fn apply_op(&self, txn: &mut TransactionMut, op: Op) -> Result<Vec<String>> {
        let mut created = Vec::new();
        match op {
            Op::AddRoot {
                kind,
                name,
                frame,
                page,
                beside,
                below,
                mut node,
            } => {
                let page = page.unwrap_or_else(|| self.pages(txn)[0].0.clone());
                self.require_page(txn, &page)?;
                node.kind = None;
                let definition = match kind {
                    RootKind::Component => std::mem::take(&mut node.props),
                    _ => JsonMap::new(),
                };
                self.validate(txn, &node, "", &mut HashSet::new())?;
                if node.tag == "instance" {
                    bail!("A root must be an element, not an instance");
                }
                let (width, height) = match (frame, kind) {
                    (Some(frame), _) => (frame.width, frame.height),
                    (None, RootKind::Screen) => (1440.0, 900.0),
                    (None, RootKind::Slide) => (1920.0, 1080.0),
                    (None, RootKind::Section) => (1440.0, 0.0),
                    (None, RootKind::Component) => (480.0, 0.0),
                };
                let anchor = match below.as_ref().or(beside.as_ref()) {
                    Some(id) if self.is_root(txn, id) => self.footprint(txn, id),
                    Some(id) => bail!("`{id}` is not a root; beside and below take a root id"),
                    None => None,
                };
                let frames = self.page_frames(txn, &page);
                let start = match (anchor, below.is_some()) {
                    (Some(anchor), true) => Frame {
                        x: anchor.x,
                        y: anchor.y + anchor.height + ROOT_GAP,
                        width,
                        height,
                    },
                    (Some(anchor), false) => Frame {
                        x: anchor.x + anchor.width + ROOT_GAP,
                        y: anchor.y,
                        width,
                        height,
                    },
                    (None, _) if frames.is_empty() => Frame {
                        x: 0.0,
                        y: 0.0,
                        width,
                        height,
                    },
                    (None, _) => Frame {
                        x: frames
                            .iter()
                            .map(|(_, frame)| frame.x)
                            .fold(f64::MAX, f64::min),
                        y: frames
                            .iter()
                            .map(|(_, frame)| frame.y + frame.height + ROOT_GAP)
                            .fold(f64::MIN, f64::max),
                        width,
                        height,
                    },
                };
                let frame = self.free_slot(txn, &page, start, "");
                let id = self.write(txn, node, "", &mut created)?;
                let map = self.require(txn, &id)?;
                map.insert(
                    txn,
                    "kind",
                    any(serde_json::to_value(kind)?.as_str().unwrap_or("screen")),
                );
                map.insert(txn, "name", any(name));
                map.insert(txn, "page", any(page));
                if !definition.is_empty() {
                    self.check_definition(txn, &id, &definition)?;
                    map.insert(txn, "props", json_in(definition)?);
                }
                map.insert(
                    txn,
                    "frame",
                    In::Any(serde_json::from_value(serde_json::to_value(frame)?)?),
                );
                self.root.push_back(txn, any(id));
            }
            Op::Insert {
                parent,
                index,
                node,
            } => {
                let parent_map = self.require(txn, &parent)?;
                if Self::string(&parent_map, txn, "tag").as_deref() == Some("instance") {
                    bail!("Cannot insert into an instance; edit its component or set overrides");
                }
                self.validate(txn, &node, &parent, &mut HashSet::new())?;
                let id = self.write(txn, node, &parent, &mut created)?;
                for main in &created {
                    let Some(map) = self.node(txn, main) else {
                        continue;
                    };
                    if Self::string(&map, txn, "kind").as_deref() == Some("component") {
                        self.check_definition(txn, main, &Self::object(&map, txn, "props"))?;
                    }
                }
                let children = Self::children_ref(&parent_map, txn)
                    .ok_or_else(|| anyhow!("`{parent}` has no children list"))?;
                let position = index.unwrap_or(u32::MAX).min(children.len(txn));
                children.insert(txn, position, any(id));
            }
            Op::Update {
                id,
                tag,
                class,
                text,
                attrs,
                style,
                overrides,
                props,
                name,
                frame,
                page,
                kind,
                mode,
                theme,
                section,
            } => {
                let map = self.require(txn, &id)?;
                let root = self.is_root(txn, &id);
                if (frame.is_some()
                    || page.is_some()
                    || kind.is_some()
                    || mode.is_some()
                    || theme.is_some()
                    || section.is_some())
                    && !root
                {
                    bail!(
                        "`frame`, `page`, `kind`, `mode`, `theme` and `section` only apply to root nodes"
                    );
                }
                match section.as_deref() {
                    Some("") => {
                        map.remove(txn, "section");
                    }
                    Some(target) => {
                        let target_map = self.require(txn, target)?;
                        if target == id
                            || !self.is_root(txn, target)
                            || Self::string(&target_map, txn, "kind").as_deref() != Some("section")
                            || Self::string(&target_map, txn, "section").is_some()
                        {
                            bail!("`{target}` is not a section root that can hold frames");
                        }
                        if !self.members(txn, &id).is_empty() {
                            bail!("`{id}` holds frames; sections do not nest");
                        }
                        let page = self.page_of(txn, &target_map);
                        map.insert(txn, "page", any(page));
                        map.insert(txn, "section", any(target.to_string()));
                    }
                    None => {}
                }
                match theme.as_deref() {
                    Some("" | "default") => {
                        map.remove(txn, "theme");
                    }
                    Some(slug) => {
                        if !self.themes(txn).iter().any(|(theme, _)| theme == slug) {
                            bail!(
                                "No theme `{slug}`: create it first with set_tokens {{\"theme:{slug}\": \"Name\"}}"
                            );
                        }
                        map.insert(txn, "theme", any(slug.to_string()));
                    }
                    None => {}
                }
                match mode.as_deref() {
                    Some("dark") => {
                        map.insert(txn, "mode", any("dark"));
                    }
                    Some("light") => {
                        map.remove(txn, "mode");
                    }
                    Some(other) => bail!("Invalid mode `{other}`: use \"light\" or \"dark\""),
                    None => {}
                }
                if let Some(kind) = kind {
                    let current = Self::string(&map, txn, "kind");
                    if kind == RootKind::Component || current.as_deref() == Some("component") {
                        bail!(
                            "A component root keeps its kind, and other roots cannot become components"
                        );
                    }
                    map.insert(
                        txn,
                        "kind",
                        any(serde_json::to_value(kind)?.as_str().unwrap_or("screen")),
                    );
                }
                if let Some(page) = page {
                    self.require_page(txn, &page)?;
                    if section.is_none() {
                        map.remove(txn, "section");
                    }
                    for member in self.members(txn, &id) {
                        if let Some(member) = self.node(txn, &member) {
                            member.insert(txn, "page", any(page.clone()));
                        }
                    }
                    map.insert(txn, "page", any(page));
                }
                let tag = tag.map(|tag| check_tag(&tag)).transpose()?;
                if let Some(tag) = tag {
                    map.insert(txn, "tag", any(tag));
                }
                if let Some(class) = class {
                    map.insert(txn, "class", any(class));
                }
                match text {
                    Some(text) if text.is_empty() => {
                        map.remove(txn, "text");
                    }
                    Some(text) => {
                        map.insert(txn, "text", any(text));
                    }
                    None => {}
                }
                for (key, patch) in [("attrs", attrs), ("style", style)] {
                    let Some(patch) = patch else { continue };
                    let mut current = Self::object(&map, txn, key);
                    for (name, value) in patch {
                        if value.is_null() {
                            current.remove(&name);
                        } else {
                            current.insert(name, value);
                        }
                    }
                    map.insert(txn, key, json_in(current)?);
                }
                if let Some(overrides) = overrides {
                    map.insert(txn, "overrides", json_in(overrides)?);
                }
                if let Some(props) = props {
                    match Self::string(&map, txn, "tag").as_deref() {
                        Some("instance") => {
                            let component =
                                Self::string(&map, txn, "component").unwrap_or_default();
                            self.check_values(txn, &component, &props)?;
                        }
                        _ if Self::string(&map, txn, "kind").as_deref() == Some("component") => {
                            self.check_definition(txn, &id, &props)?;
                        }
                        _ => bail!(
                            "`props` applies to components (the definition) and instances (the values)"
                        ),
                    }
                    if props.is_empty() {
                        map.remove(txn, "props");
                    } else {
                        map.insert(txn, "props", json_in(props)?);
                    }
                }
                if let Some(name) = name {
                    map.insert(txn, "name", any(name));
                }
                if let Some(frame) = frame {
                    map.insert(
                        txn,
                        "frame",
                        In::Any(serde_json::from_value(serde_json::to_value(frame)?)?),
                    );
                }
                created.push(id);
            }
            Op::AddPage { name } => {
                self.materialize_pages(txn);
                let order = self.pages.len(txn) as f64;
                let id = format!("p{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
                self.write_page(txn, &id, name.trim(), order);
                created.push(id);
            }
            Op::RenamePage { id, name } => {
                self.require_page(txn, &id)?;
                self.materialize_pages(txn);
                let order = self
                    .pages(txn)
                    .iter()
                    .position(|(page, _)| page == &id)
                    .unwrap_or(0) as f64;
                self.write_page(txn, &id, name.trim(), order);
                created.push(id);
            }
            Op::DeletePage { id } => {
                self.require_page(txn, &id)?;
                let pages = self.pages(txn);
                if pages.len() == 1 {
                    bail!("A document keeps at least one page");
                }
                let used = Self::ids(&self.root, txn)
                    .iter()
                    .filter_map(|root| self.node(txn, root))
                    .any(|map| self.page_of(txn, &map) == id);
                if used {
                    bail!("Delete or move the frames on page `{id}` first");
                }
                self.pages.remove(txn, &id);
                created.push(id);
            }
            Op::Duplicate {
                id,
                name,
                beside,
                below,
            } => {
                if !self.is_root(txn, &id) {
                    bail!("Only roots can be duplicated; `{id}` is not a root");
                }
                let map = self.require(txn, &id)?;
                let kind: RootKind = serde_json::from_value(Value::String(
                    Self::string(&map, txn, "kind").unwrap_or_else(|| "screen".to_string()),
                ))?;
                let frame = Self::frame(&map, txn);
                let page = self.page_of(txn, &map);
                let mut node = self
                    .node_json(txn, &id)
                    .ok_or_else(|| anyhow!("No node `{id}`"))?;
                renew(&mut node);
                let copy = Op::AddRoot {
                    kind,
                    name: name.unwrap_or_else(|| {
                        format!(
                            "{} copy",
                            Self::string(&map, txn, "name").unwrap_or_default()
                        )
                    }),
                    frame,
                    page: Some(page),
                    beside,
                    below,
                    node: serde_json::from_value(node)?,
                };
                return self.apply_op(txn, copy);
            }
            Op::SetTokens { tokens } => {
                for (name, value) in &tokens {
                    if let Some(family) = name.strip_prefix(GOOGLE_FONT) {
                        let family_ok = !family.trim().is_empty()
                            && family.len() <= 80
                            && family
                                .chars()
                                .all(|c| c.is_ascii_alphanumeric() || c == ' ');
                        let spec_ok = value.is_null()
                            || value.as_str().is_some_and(|spec| {
                                spec.len() <= 200
                                    && spec.starts_with("wght@")
                                    && spec[5..]
                                        .chars()
                                        .all(|c| c.is_ascii_digit() || matches!(c, ';' | '.'))
                            });
                        if !family_ok || !spec_ok {
                            bail!(
                                "Invalid font `{name}`: use `google:<Family>` with a weight spec like `wght@400;500;700` or `wght@100..900`"
                            );
                        }
                        continue;
                    }
                    let (scoped, token) = match name.strip_prefix(THEME) {
                        Some(rest) => match rest.split_once(':') {
                            Some((slug, token)) => (Some(slug), Some(token)),
                            None => (Some(rest), None),
                        },
                        None => (None, Some(name.as_str())),
                    };
                    if let Some(slug) = scoped {
                        let slug_ok = !slug.is_empty()
                            && slug.len() <= 32
                            && slug != "default"
                            && slug
                                .chars()
                                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
                        if !slug_ok {
                            bail!(
                                "Invalid theme `{slug}`: use a short lowercase id such as `theme:brand`"
                            );
                        }
                    }
                    let Some(token) = token else {
                        let label_ok = value.is_null()
                            || value.as_str().is_some_and(|label| {
                                !label.trim().is_empty()
                                    && label.len() <= 60
                                    && !label.contains(['{', '}', ';', '<', '>', ':'])
                            });
                        if !label_ok {
                            bail!(
                                "Theme `{name}` needs a short display name (or null to remove it)"
                            );
                        }
                        continue;
                    };
                    let valid = token
                        .strip_prefix("dark:")
                        .unwrap_or(token)
                        .strip_prefix("--")
                        .is_some_and(|rest| {
                            rest.chars()
                                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
                                && TOKEN_NAMESPACES.iter().any(|space| {
                                    rest == *space || rest.starts_with(&format!("{space}-"))
                                })
                        });
                    if !valid {
                        bail!(
                            "Invalid token `{name}`: use a Tailwind theme variable such as --color-primary, --font-display or --radius-card"
                        );
                    }
                    let plain = value.as_str().is_some_and(|value| {
                        !value.trim().is_empty()
                            && value.len() <= 300
                            && !value.contains(['{', '}', ';', '<', '>'])
                    });
                    if !value.is_null() && !plain {
                        bail!("Token `{name}` needs a plain CSS value (or null to remove it)");
                    }
                }
                for (name, value) in tokens {
                    match value.as_str() {
                        Some(value) => {
                            self.tokens
                                .insert(txn, name.as_str(), any(value.trim().to_string()));
                        }
                        None => {
                            self.tokens.remove(txn, &name);
                        }
                    }
                    created.push(name);
                }
            }
            Op::Group { ids, id, name } => {
                let first = ids
                    .first()
                    .ok_or_else(|| anyhow!("`group` needs at least one root id"))?;
                let first_map = self.require(txn, first)?;
                let page = self.page_of(txn, &first_map);
                let mut boxes = Vec::new();
                for member in &ids {
                    let map = self.require(txn, member)?;
                    if !self.is_root(txn, member) || self.page_of(txn, &map) != page {
                        bail!("`{member}` is not a root on the same page; group takes root ids");
                    }
                    if !self.members(txn, member).is_empty() {
                        bail!("`{member}` already holds frames; sections do not nest");
                    }
                    let frame = self
                        .footprint(txn, member)
                        .ok_or_else(|| anyhow!("`{member}` has no frame"))?;
                    boxes.push((member.clone(), frame));
                }
                boxes.sort_by(|a, b| a.1.y.total_cmp(&b.1.y));
                let mut ordered: Vec<(String, Frame)> = Vec::new();
                let mut row: Vec<(String, Frame)> = Vec::new();
                for item in boxes {
                    if let Some(top) = row.first()
                        && item.1.y >= top.1.y + top.1.height / 2.0
                    {
                        row.sort_by(|a, b| a.1.x.total_cmp(&b.1.x));
                        ordered.append(&mut row);
                    }
                    row.push(item);
                }
                row.sort_by(|a, b| a.1.x.total_cmp(&b.1.x));
                ordered.append(&mut row);
                let left = ordered.iter().map(|(_, f)| f.x).fold(f64::MAX, f64::min);
                let top = ordered.iter().map(|(_, f)| f.y).fold(f64::MAX, f64::min);
                let right = ordered
                    .iter()
                    .map(|(_, f)| f.x + f.width)
                    .fold(f64::MIN, f64::max);
                let bottom = ordered
                    .iter()
                    .map(|(_, f)| f.y + f.height)
                    .fold(f64::MIN, f64::max);
                let components = ordered.iter().all(|(member, _)| {
                    self.node(txn, member)
                        .and_then(|map| Self::string(&map, txn, "kind"))
                        .as_deref()
                        == Some("component")
                });
                let node: NodeInput = serde_json::from_value(serde_json::json!({
                    "id": id,
                    "tag": "div",
                    "class": if components { "bg-white" } else { "bg-neutral-100" },
                }))?;
                self.validate(txn, &node, "", &mut HashSet::new())?;
                let section = self.write(txn, node, "", &mut created)?;
                let map = self.require(txn, &section)?;
                map.insert(txn, "kind", any("section"));
                map.insert(
                    txn,
                    "name",
                    any(name.unwrap_or_else(|| "Section".to_string())),
                );
                map.insert(txn, "page", any(page));
                let frame = Frame {
                    x: left - SECTION_PAD,
                    y: top - SECTION_TOP,
                    width: match components {
                        true => (right - left + 2.0 * SECTION_PAD).max(1440.0),
                        false => right - left + 2.0 * SECTION_PAD,
                    },
                    height: bottom - top + SECTION_TOP + SECTION_PAD,
                };
                map.insert(
                    txn,
                    "frame",
                    In::Any(serde_json::from_value(serde_json::to_value(frame)?)?),
                );
                let roots = Self::ids(&self.root, txn);
                let position = roots
                    .iter()
                    .position(|root| ordered.iter().any(|(member, _)| member == root))
                    .unwrap_or(roots.len()) as u32;
                self.root.insert(txn, position, any(section.clone()));
                for (offset, (member, _)) in ordered.iter().enumerate() {
                    let from = Self::ids(&self.root, txn)
                        .iter()
                        .position(|root| root == member)
                        .unwrap_or(0) as u32;
                    self.root.remove(txn, from);
                    let at = Self::ids(&self.root, txn)
                        .iter()
                        .position(|root| root == &section)
                        .unwrap_or(0) as u32
                        + 1
                        + offset as u32;
                    self.root.insert(txn, at, any(member.clone()));
                    if let Some(member_map) = self.node(txn, member) {
                        member_map.insert(txn, "section", any(section.clone()));
                    }
                }
            }
            Op::Move { id, parent, index } => {
                let map = self.require(txn, &id)?;
                let Some(parent) = parent else {
                    if !self.is_root(txn, &id) {
                        bail!(
                            "Only roots can move to the root list; use add_root to create a new screen, section or component"
                        );
                    }
                    let from = Self::ids(&self.root, txn)
                        .iter()
                        .position(|root| root == &id)
                        .unwrap_or(0) as u32;
                    self.root.remove(txn, from);
                    let position = index.unwrap_or(u32::MAX).min(self.root.len(txn));
                    self.root.insert(txn, position, any(id.clone()));
                    created.push(id);
                    return Ok(created);
                };
                if self.is_root(txn, &id) {
                    bail!("Roots stay at the root; delete it or copy its content instead");
                }
                let parent_map = self.require(txn, &parent)?;
                if Self::string(&parent_map, txn, "tag").as_deref() == Some("instance") {
                    bail!("Cannot move a node into an instance");
                }
                let mut ancestor = Some(parent.clone());
                while let Some(current) = ancestor.filter(|current| !current.is_empty()) {
                    if current == id {
                        bail!("Cannot move `{id}` inside itself");
                    }
                    ancestor = self
                        .node(txn, &current)
                        .and_then(|node| Self::string(&node, txn, "parent"));
                }
                let mut moved = Vec::new();
                self.descendants(txn, &id, &mut moved);
                let around = self.mains_around(txn, &parent);
                if moved.iter().any(|node| {
                    self.node(txn, node)
                        .and_then(|map| Self::string(&map, txn, "component"))
                        .is_some_and(|component| {
                            self.renders_any(txn, &component, &around, &mut HashSet::new())
                        })
                }) {
                    bail!("A component cannot contain an instance of itself");
                }
                let old_parent = Self::string(&map, txn, "parent").unwrap_or_default();
                if let Some(siblings) = self
                    .node(txn, &old_parent)
                    .and_then(|node| Self::children_ref(&node, txn))
                    && let Some(from) = Self::ids(&siblings, txn)
                        .iter()
                        .position(|child| child == &id)
                {
                    siblings.remove(txn, from as u32);
                }
                let children = Self::children_ref(&parent_map, txn)
                    .ok_or_else(|| anyhow!("`{parent}` has no children list"))?;
                let position = index.unwrap_or(u32::MAX).min(children.len(txn));
                children.insert(txn, position, any(id.clone()));
                map.insert(txn, "parent", any(parent));
                created.push(id);
            }
            Op::MakeComponent { id, name, replace } => {
                let map = self.require(txn, &id)?;
                if self.is_root(txn, &id) {
                    bail!("`{id}` is a root; make_component takes an element inside a frame");
                }
                if Self::string(&map, txn, "tag").as_deref() == Some("instance") {
                    bail!("`{id}` is already an instance");
                }
                if Self::string(&map, txn, "kind").as_deref() == Some("component") {
                    bail!("`{id}` is already a component");
                }
                let mut covered = Vec::new();
                self.descendants(txn, &id, &mut covered);
                let mut targets = vec![id.clone()];
                for other in &replace {
                    self.require(txn, other)?;
                    let mut nested = Vec::new();
                    self.descendants(txn, other, &mut nested);
                    if self.is_root(txn, other)
                        || covered.contains(other)
                        || nested.iter().any(|node| targets.contains(node))
                    {
                        bail!(
                            "`{other}` cannot be replaced: pass elements inside frames that do not contain each other or the component"
                        );
                    }
                    covered.extend(nested);
                    targets.push(other.clone());
                }
                let slots: Vec<(String, u32)> = replace
                    .iter()
                    .map(|target| {
                        let parent = self
                            .node(txn, target)
                            .and_then(|map| Self::string(&map, txn, "parent"))
                            .unwrap_or_default();
                        let index = self
                            .node(txn, &parent)
                            .and_then(|map| Self::children_ref(&map, txn))
                            .and_then(|children| {
                                Self::ids(&children, txn)
                                    .iter()
                                    .position(|child| child == target)
                            })
                            .unwrap_or(0) as u32;
                        (parent, index)
                    })
                    .collect();
                for target in &replace {
                    self.apply_op(txn, Op::Delete { id: target.clone() })?;
                }
                map.insert(txn, "kind", any("component"));
                map.insert(txn, "name", any(name));
                for (parent, index) in slots {
                    let instance = serde_json::from_value(
                        serde_json::json!({ "tag": "instance", "component": id }),
                    )?;
                    created.extend(self.apply_op(
                        txn,
                        Op::Insert {
                            parent,
                            index: Some(index),
                            node: instance,
                        },
                    )?);
                }
                created.push(id);
            }
            Op::Delete { id } => {
                let map = self.require(txn, &id)?;
                let mut removed = Vec::new();
                self.descendants(txn, &id, &mut removed);
                let instances = self
                    .nodes
                    .iter(txn)
                    .filter(|(key, value)| {
                        !removed.iter().any(|removed| removed == key)
                            && matches!(value, Out::YMap(node) if removed.iter().any(|removed| Some(removed) == Self::string(node, txn, "component").as_ref()))
                    })
                    .count();
                if instances > 0 {
                    bail!(
                        "{instances} instance(s) still use this component; delete or replace them first"
                    );
                }
                for member in self.members(txn, &id) {
                    if let Some(member) = self.node(txn, &member) {
                        member.remove(txn, "section");
                    }
                }
                if self.is_root(txn, &id) {
                    let from = Self::ids(&self.root, txn)
                        .iter()
                        .position(|root| root == &id)
                        .unwrap_or(0) as u32;
                    self.root.remove(txn, from);
                } else if let Some(siblings) = Self::string(&map, txn, "parent")
                    .and_then(|parent| self.node(txn, &parent))
                    .and_then(|node| Self::children_ref(&node, txn))
                    && let Some(from) = Self::ids(&siblings, txn)
                        .iter()
                        .position(|child| child == &id)
                {
                    siblings.remove(txn, from as u32);
                }
                for node in &removed {
                    self.nodes.remove(txn, node);
                }
                created = removed;
            }
        }
        Ok(created)
    }

    pub fn class(&self, id: &str) -> Option<String> {
        let txn = self.doc.transact();
        self.node(&txn, id)
            .and_then(|map| Self::string(&map, &txn, "class"))
    }

    pub fn outline(&self) -> String {
        let txn = self.doc.transact();
        let roots = Self::ids(&self.root, &txn);
        if roots.is_empty() {
            return "The document is empty. Create screens, sections or components with an add_root op.".to_string();
        }
        let tokens = self.tokens(&txn);
        let fonts = self.fonts(&txn);
        let loaded = match fonts.is_empty() {
            true => String::new(),
            false => format!(
                "\nGoogle Fonts loaded in every frame: {}",
                fonts
                    .iter()
                    .map(|(family, spec)| format!("{family} ({spec})"))
                    .collect::<Vec<_>>()
                    .join(", ")
            ),
        };
        let theme = match tokens.is_empty() {
            true => "No design tokens yet.".to_string(),
            false => format!(
                "Design tokens (Tailwind theme variables; use their classes, e.g. --color-primary → bg-primary, --font-display → font-display, --radius-card → rounded-card):\n{}",
                tokens
                    .iter()
                    .map(|(name, value)| {
                        match self
                            .dark_tokens(&txn)
                            .into_iter()
                            .find(|(dark, _)| dark == name)
                        {
                            Some((_, dark)) => format!("{name}: {value} (dark: {dark})"),
                            None => format!("{name}: {value}"),
                        }
                    })
                    .collect::<Vec<_>>()
                    .join("\n")
            ),
        };
        let themes = self.themes(&txn);
        let named = match themes.is_empty() {
            true => String::new(),
            false => format!(
                "\nThemes (a root with update {{theme}} uses its values instead of the defaults above): {}",
                themes
                    .iter()
                    .map(|(slug, label)| {
                        let values = self
                            .theme_tokens(&txn, slug, false)
                            .into_iter()
                            .map(|(name, value)| format!("{name}: {value}"))
                            .chain(
                                self.theme_tokens(&txn, slug, true)
                                    .into_iter()
                                    .map(|(name, value)| format!("dark {name}: {value}")),
                            )
                            .collect::<Vec<_>>()
                            .join("; ");
                        format!("\n- {slug} \"{label}\": {values}")
                    })
                    .collect::<String>()
            ),
        };
        let theme = format!("{theme}{named}{loaded}");
        let props_of = |map: &MapRef| {
            let props = Self::object(map, &txn, "props")
                .iter()
                .map(
                    |(name, prop)| match prop.get("type").and_then(Value::as_str) {
                        Some("variant") => format!(
                            "{name} ({})",
                            prop.get("options")
                                .and_then(Value::as_array)
                                .map(|options| options
                                    .iter()
                                    .filter_map(Value::as_str)
                                    .collect::<Vec<_>>()
                                    .join("|"))
                                .unwrap_or_default()
                        ),
                        Some(kind) => format!("{name} ({kind})"),
                        None => name.clone(),
                    },
                )
                .collect::<Vec<_>>();
            let props = match props.is_empty() {
                true => String::new(),
                false => format!(", props: {}", props.join(", ")),
            };
            props
        };
        let mains: Vec<(String, String, MapRef)> = self
            .nodes
            .iter(&txn)
            .filter_map(|(id, value)| match value {
                Out::YMap(map)
                    if Self::string(&map, &txn, "kind").as_deref() == Some("component")
                        && Self::string(&map, &txn, "parent")
                            .is_some_and(|parent| !parent.is_empty()) =>
                {
                    Some((id.to_string(), self.root_of(&txn, id), map))
                }
                _ => None,
            })
            .collect();
        let pages = self.pages(&txn);
        let outline = pages
            .iter()
            .map(|(page, page_name)| {
                let lines: Vec<String> = roots
                    .iter()
                    .filter_map(|id| {
                        let map = self.node(&txn, id)?;
                        if &self.page_of(&txn, &map) != page {
                            return None;
                        }
                        let mut count = Vec::new();
                        self.descendants(&txn, id, &mut count);
                        let frame = self.rendered(&txn, id)?;
                        let mobile = match self.is_responsive(&txn, id) {
                            true => format!(
                                ", plus its {MOBILE_WIDTH}x{} mobile view {MOBILE_GAP} px to the right (keep x+{} free)",
                                self.mobile_height(id),
                                frame.width + MOBILE_GAP + MOBILE_WIDTH
                            ),
                            false => String::new(),
                        };
                        let mode = match (self.is_dark(&txn, id), self.root_theme(&txn, id)) {
                            (true, Some(slug)) => format!(", dark mode, theme {slug}"),
                            (true, None) => ", dark mode".to_string(),
                            (false, Some(slug)) => format!(", theme {slug}"),
                            (false, None) => String::new(),
                        };
                        let props = props_of(&map);
                        let section = match Self::string(&map, &txn, "section") {
                            Some(section) => format!(", laid out inside section {section}"),
                            None => String::new(),
                        };
                        Some(format!(
                            "- {id} {} \"{}\" at {},{} size {}x{}{mobile}{mode}{props}{section} ({} nodes)",
                            Self::string(&map, &txn, "kind").unwrap_or_default(),
                            Self::string(&map, &txn, "name").unwrap_or_default(),
                            frame.x,
                            frame.y,
                            frame.width,
                            frame.height,
                            count.len()
                        ))
                    })
                    .collect();
                let mut lines = lines;
                lines.extend(mains.iter().filter_map(|(id, root, map)| {
                    let root_map = self.node(&txn, root)?;
                    if &self.page_of(&txn, &root_map) != page {
                        return None;
                    }
                    Some(format!(
                        "- {id} component \"{}\" in place inside {root}{} (instances use it like a component root)",
                        Self::string(map, &txn, "name").unwrap_or_default(),
                        props_of(map)
                    ))
                }));
                format!(
                    "Page {page} \"{page_name}\":\n{}",
                    match lines.is_empty() {
                        true => "(empty)".to_string(),
                        false => lines.join("\n"),
                    }
                )
            })
            .collect::<Vec<_>>()
            .join("\n\n");
        format!("{theme}\n\n{outline}")
    }

    pub fn roots(&self) -> Vec<(String, String, RootKind)> {
        let txn = self.doc.transact();
        Self::ids(&self.root, &txn)
            .into_iter()
            .filter_map(|id| {
                let map = self.node(&txn, &id)?;
                let kind = serde_json::from_value(Value::String(Self::string(&map, &txn, "kind")?))
                    .ok()?;
                Some((
                    id,
                    Self::string(&map, &txn, "name").unwrap_or_default(),
                    kind,
                ))
            })
            .collect()
    }

    pub fn roots_of(&self, ids: &[String]) -> Vec<String> {
        let txn = self.doc.transact();
        let mut roots: Vec<String> = ids
            .iter()
            .filter(|id| self.node(&txn, id).is_some())
            .map(|id| self.root_of(&txn, id))
            .collect();
        roots.sort();
        roots.dedup();
        roots
    }

    pub fn preview(&self) -> Option<Value> {
        let txn = self.doc.transact();
        let roots = Self::ids(&self.root, &txn);
        let id = roots
            .iter()
            .find(|id| {
                self.node(&txn, id)
                    .and_then(|map| Self::string(&map, &txn, "kind"))
                    .is_some_and(|kind| kind == "screen" || kind == "slide")
            })
            .or(roots.first())?;
        let frame = Self::frame(&self.node(&txn, id)?, &txn)?;
        let mut html = String::new();
        self.write_html(&txn, id, 0, false, None, usize::MAX, &mut html);
        Some(
            serde_json::json!({ "width": frame.width, "height": frame.height, "html": html, "theme": self.theme(&txn), "class": self.root_class(&txn, id) }),
        )
    }

    fn theme<T: ReadTxn>(&self, txn: &T) -> String {
        let declare = |tokens: Vec<(String, String)>| {
            tokens
                .iter()
                .map(|(name, value)| format!("{name}: {value};"))
                .collect::<Vec<_>>()
                .join(" ")
        };
        let dark = self.dark_tokens(txn);
        let mut overrides = match dark.is_empty() {
            true => String::new(),
            false => format!(" .dark {{ {} }}", declare(dark)),
        };
        for (slug, _) in self.themes(txn) {
            let base = self.theme_tokens(txn, &slug, false);
            if !base.is_empty() {
                overrides.push_str(&format!(" .theme-{slug} {{ {} }}", declare(base)));
            }
            let dark = self.theme_tokens(txn, &slug, true);
            if !dark.is_empty() {
                overrides.push_str(&format!(" .theme-{slug}.dark {{ {} }}", declare(dark)));
            }
        }
        let fonts = self.fonts(txn);
        let imports = match fonts.is_empty() {
            true => String::new(),
            false => format!(
                "@import url(\"https://fonts.googleapis.com/css2?{}&display=swap\"); @import \"tailwindcss\"; ",
                fonts
                    .iter()
                    .map(|(family, spec)| format!("family={}:{spec}", family.replace(' ', "+")))
                    .collect::<Vec<_>>()
                    .join("&")
            ),
        };
        format!(
            "{imports}@custom-variant dark (&:where(.dark, .dark *)); @theme {{ {} }}{overrides}",
            declare(self.tokens(txn))
        )
    }

    pub fn layout(&self) -> Value {
        let txn = self.doc.transact();
        let roots = Self::ids(&self.root, &txn);
        self.pages(&txn)
            .into_iter()
            .map(|(page, name)| {
                let frames: Vec<Value> = roots
                    .iter()
                    .filter_map(|id| {
                        let map = self.node(&txn, id)?;
                        if self.page_of(&txn, &map) != page {
                            return None;
                        }
                        let frame = self.rendered(&txn, id)?;
                        let name = Self::string(&map, &txn, "name").unwrap_or_default();
                        let mut entries = vec![serde_json::json!({
                            "id": id,
                            "name": name,
                            "x": frame.x,
                            "y": frame.y,
                            "width": frame.width,
                            "height": frame.height,
                        })];
                        if self.is_responsive(&txn, id) {
                            entries.push(serde_json::json!({
                                "id": id,
                                "name": format!("{name} · Mobile"),
                                "x": frame.x + frame.width + MOBILE_GAP,
                                "y": frame.y,
                                "width": MOBILE_WIDTH,
                                "height": self.mobile_height(id),
                            }));
                        }
                        Some(entries)
                    })
                    .flatten()
                    .collect();
                serde_json::json!({ "id": page, "name": name, "frames": frames })
            })
            .collect()
    }

    pub fn render(&self, id: &str) -> Option<Rendered> {
        let txn = self.doc.transact();
        if !self.is_root(&txn, id) {
            return None;
        }
        let map = self.node(&txn, id)?;
        let frame = Self::frame(&map, &txn);
        let page = self.page_of(&txn, &map);
        let mut sequence: Vec<(f64, f64, String)> = Self::ids(&self.root, &txn)
            .into_iter()
            .filter_map(|other| {
                let node = self.node(&txn, &other)?;
                let kind =
                    Self::string(&node, &txn, "kind").unwrap_or_else(|| "screen".to_string());
                if self.page_of(&txn, &node) != page || (kind != "screen" && kind != "slide") {
                    return None;
                }
                let frame = Self::frame(&node, &txn)?;
                Some((frame.y, frame.x, other))
            })
            .collect();
        sequence.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.total_cmp(&b.1)));
        let position = sequence.iter().position(|(_, _, other)| other == id);
        let neighbor = |step: isize| {
            position
                .and_then(|index| index.checked_add_signed(step))
                .and_then(|index| sequence.get(index))
                .map(|(_, _, other)| other.clone())
        };
        let mut html = String::new();
        self.write_html(&txn, id, 0, false, None, usize::MAX, &mut html);
        Some(Rendered {
            name: Self::string(&map, &txn, "name").unwrap_or_default(),
            width: frame.map_or(1440.0, |frame| frame.width),
            height: frame.map_or(900.0, |frame| frame.height),
            slide: Self::string(&map, &txn, "kind").as_deref() == Some("slide"),
            previous: neighbor(-1),
            next: neighbor(1),
            html,
            theme: self.theme(&txn),
            class: self.root_class(&txn, id),
        })
    }

    pub fn root_page(&self, id: &str) -> Option<String> {
        let txn = self.doc.transact();
        self.node(&txn, id).map(|map| self.page_of(&txn, &map))
    }

    pub fn page_named(&self, name: &str) -> Option<String> {
        let txn = self.doc.transact();
        self.pages(&txn)
            .into_iter()
            .find(|(_, page)| page.eq_ignore_ascii_case(name))
            .map(|(id, _)| id)
    }

    fn node_json<T: ReadTxn>(&self, txn: &T, id: &str) -> Option<Value> {
        let map = self.node(txn, id)?;
        let children: Vec<Value> = Self::children_ref(&map, txn)
            .map(|array| Self::ids(&array, txn))
            .unwrap_or_default()
            .iter()
            .filter_map(|child| self.node_json(txn, child))
            .collect();
        Some(serde_json::json!({
            "id": id,
            "tag": Self::string(&map, txn, "tag").unwrap_or_else(|| "div".to_string()),
            "class": Self::string(&map, txn, "class").unwrap_or_default(),
            "text": Self::string(&map, txn, "text"),
            "attrs": Self::object(&map, txn, "attrs"),
            "style": Self::object(&map, txn, "style"),
            "component": Self::string(&map, txn, "component"),
            "kind": Self::string(&map, txn, "kind").filter(|kind| {
                kind == "component" && Self::string(&map, txn, "parent").is_some_and(|parent| !parent.is_empty())
            }),
            "name": Self::string(&map, txn, "name"),
            "overrides": Self::object(&map, txn, "overrides"),
            "props": Self::object(&map, txn, "props"),
            "children": children,
        }))
    }

    pub fn load(update: &[u8]) -> Result<Self> {
        let document = Self::new();
        document
            .doc
            .transact_mut_with(LOAD)
            .apply_update(Update::decode_v1(update)?)?;
        Ok(document)
    }

    fn values<T: ReadTxn>(map: &MapRef, txn: &T) -> JsonMap<String, Value> {
        map.iter(txn)
            .filter_map(|(key, value)| {
                let value = match value {
                    Out::Any(value) => serde_json::to_value(&value).ok()?,
                    Out::YArray(array) => Value::from(Self::ids(&array, txn)),
                    _ => return None,
                };
                Some((key.to_string(), value))
            })
            .collect()
    }

    fn state_in<T: ReadTxn>(&self, txn: &T) -> State {
        State {
            nodes: self
                .nodes
                .iter(txn)
                .filter_map(|(id, value)| match value {
                    Out::YMap(map) => Some((id.to_string(), Self::values(&map, txn))),
                    _ => None,
                })
                .collect(),
            root: Self::ids(&self.root, txn),
            pages: Self::values(&self.pages, txn),
            tokens: Self::values(&self.tokens, txn),
        }
    }

    pub fn state(&self) -> State {
        self.state_in(&self.doc.transact())
    }

    fn sync_map(
        txn: &mut TransactionMut,
        map: &MapRef,
        current: &JsonMap<String, Value>,
        target: &JsonMap<String, Value>,
    ) -> Result<()> {
        for key in current.keys().filter(|key| !target.contains_key(*key)) {
            map.remove(txn, key);
        }
        for (key, value) in target
            .iter()
            .filter(|(key, value)| current.get(*key) != Some(value))
        {
            map.insert(
                txn,
                key.as_str(),
                In::Any(serde_json::from_value(value.clone())?),
            );
        }
        Ok(())
    }

    fn write_node(
        &self,
        txn: &mut TransactionMut,
        id: &str,
        node: &JsonMap<String, Value>,
    ) -> Result<()> {
        let mut fields: Vec<(String, In)> = Vec::new();
        for (key, value) in node {
            let field = match (key.as_str(), value) {
                ("children", Value::Array(ids)) => In::Array(ArrayPrelim::from_iter(
                    ids.iter().filter_map(|id| id.as_str().map(any)),
                )),
                _ => In::Any(serde_json::from_value(value.clone())?),
            };
            fields.push((key.clone(), field));
        }
        self.nodes.insert(txn, id, MapPrelim::from_iter(fields));
        Ok(())
    }

    pub fn restore(
        &self,
        txn: &mut TransactionMut,
        old: &State,
        root: Option<&str>,
    ) -> Result<Vec<String>> {
        let current = self.state_in(txn);
        let Some(root) = root else {
            for id in current
                .nodes
                .keys()
                .filter(|id| !old.nodes.contains_key(*id))
            {
                self.nodes.remove(txn, id);
            }
            for (id, node) in &old.nodes {
                if current.nodes.get(id) != Some(node) {
                    self.write_node(txn, id, node)?;
                }
            }
            if current.root != old.root {
                self.root.remove_range(txn, 0, self.root.len(txn));
                for id in &old.root {
                    self.root.push_back(txn, any(id.as_str()));
                }
            }
            Self::sync_map(txn, &self.pages, &current.pages, &old.pages)?;
            Self::sync_map(txn, &self.tokens, &current.tokens, &old.tokens)?;
            return Ok(old.root.clone());
        };
        if !old.root.iter().any(|id| id == root) {
            bail!("This frame did not exist at that point");
        }
        let mut restored: Vec<String> = Vec::new();
        let mut pending = vec![root.to_string()];
        while let Some(root) = pending.pop() {
            let wanted = old.subtree(&root);
            let present = match current.root.contains(&root) {
                true => current.subtree(&root),
                false => Vec::new(),
            };
            if let Some(moved) = wanted
                .iter()
                .find(|id| current.nodes.contains_key(*id) && !present.contains(id))
            {
                bail!("`{moved}` now belongs to another frame; restore the whole turn instead");
            }
            for id in present.iter().filter(|id| !wanted.contains(id)) {
                self.nodes.remove(txn, id);
            }
            for id in &wanted {
                let node = &old.nodes[id];
                if current.nodes.get(id) != Some(node) {
                    self.write_node(txn, id, node)?;
                }
                if let Some(Value::String(component)) = node.get("component")
                    && !current.nodes.contains_key(component)
                    && old.root.contains(component)
                    && !restored.contains(component)
                    && !pending.contains(component)
                {
                    pending.push(component.clone());
                }
            }
            if !current.root.contains(&root) {
                self.root.push_back(txn, any(root.as_str()));
            }
            restored.push(root);
        }
        Ok(restored)
    }

    pub fn copy_ops(&self, ids: &[String], fresh: bool) -> Vec<Value> {
        let txn = self.doc.transact();
        ids.iter()
            .filter(|id| {
                self.is_root(&txn, id)
                    || self.node(&txn, id).and_then(|map| Self::string(&map, &txn, "kind")).as_deref() == Some("component")
            })
            .filter_map(|id| {
                let map = self.node(&txn, id)?;
                let mut node = self.node_json(&txn, id)?;
                if fresh {
                    renew(&mut node);
                }
                Some(serde_json::json!({
                    "op": "add_root",
                    "kind": Self::string(&map, &txn, "kind").unwrap_or_else(|| "screen".to_string()),
                    "name": Self::string(&map, &txn, "name").unwrap_or_default(),
                    "frame": Self::frame(&map, &txn),
                    "node": node,
                }))
            })
            .collect()
    }

    pub fn components_used(&self, ids: &[String]) -> Vec<String> {
        let txn = self.doc.transact();
        let mut found: Vec<String> = Vec::new();
        let mut pending: Vec<String> = ids.to_vec();
        while let Some(id) = pending.pop() {
            let mut nodes = Vec::new();
            self.descendants(&txn, &id, &mut nodes);
            for node in nodes {
                let main = node != id
                    && self
                        .node(&txn, &node)
                        .and_then(|map| Self::string(&map, &txn, "kind"))
                        .as_deref()
                        == Some("component");
                let component = match main {
                    true => Some(node.clone()),
                    false => self
                        .node(&txn, &node)
                        .and_then(|map| Self::string(&map, &txn, "component")),
                };
                if let Some(component) = component.filter(|component| !found.contains(component)) {
                    found.push(component.clone());
                    pending.push(component);
                }
            }
        }
        found.reverse();
        found
    }

    pub fn design_system(&self) -> Value {
        let txn = self.doc.transact();
        let tokens: JsonMap<String, Value> = self
            .all_tokens(&txn)
            .into_iter()
            .map(|(name, value)| (name, Value::String(value)))
            .collect();
        let mut ids = Self::ids(&self.root, &txn);
        ids.extend(self.nodes.iter(&txn).filter_map(|(id, value)| {
            match value {
                Out::YMap(map)
                    if Self::string(&map, &txn, "kind").as_deref() == Some("component")
                        && Self::string(&map, &txn, "parent")
                            .is_some_and(|parent| !parent.is_empty()) =>
                {
                    Some(id.to_string())
                }
                _ => None,
            }
        }));
        let components: Vec<Value> = ids
            .iter()
            .filter_map(|id| {
                let map = self.node(&txn, id)?;
                if Self::string(&map, &txn, "kind").as_deref() != Some("component") {
                    return None;
                }
                Some(serde_json::json!({
                    "name": Self::string(&map, &txn, "name").unwrap_or_default(),
                    "width": Self::frame(&map, &txn).map(|frame| frame.width).unwrap_or(480.0),
                    "height": self.rendered(&txn, id).map(|frame| frame.height).unwrap_or(0.0),
                    "node": self.node_json(&txn, id)?,
                }))
            })
            .collect();
        serde_json::json!({ "tokens": tokens, "components": components })
    }

    pub fn html(&self, id: &str, ids: bool) -> Result<String> {
        let txn = self.doc.transact();
        self.require(&txn, id)?;
        let mut out = String::new();
        self.write_html(&txn, id, 0, ids, None, usize::MAX, &mut out);
        for collapse in (2..=8).rev() {
            if out.len() <= HTML_BUDGET {
                break;
            }
            out = format!(
                "<!-- This subtree is too large to show whole, so elements deeper than {collapse} levels are collapsed. Call get_document with a collapsed element's data-id to read its content. -->\n"
            );
            self.write_html(&txn, id, 0, ids, None, collapse, &mut out);
        }
        Ok(out)
    }

    fn write_html<T: ReadTxn>(
        &self,
        txn: &T,
        id: &str,
        depth: usize,
        ids: bool,
        overrides: Option<&JsonMap<String, Value>>,
        collapse: usize,
        out: &mut String,
    ) {
        let Some(map) = self.node(txn, id).filter(|_| depth < 64) else {
            return;
        };
        let indent = "  ".repeat(depth);
        let tag = Self::string(&map, txn, "tag").unwrap_or_else(|| "div".to_string());
        let patch = overrides
            .and_then(|overrides| overrides.get(id))
            .and_then(Value::as_object);
        let props = Self::object(&map, txn, "props");
        if tag == "instance" {
            let values = props;
            let component = Self::string(&map, txn, "component").unwrap_or_default();
            let own = Self::object(&map, txn, "overrides");
            if ids {
                let attr = match values.is_empty() {
                    true => String::new(),
                    false => format!(" props=\"{}\"", escape(&Value::Object(values).to_string())),
                };
                out.push_str(&format!(
                    "{indent}<instance data-id=\"{id}\" component=\"{component}\"{attr} overrides=\"{}\"></instance>\n",
                    escape(&Value::Object(own).to_string())
                ));
            } else {
                let definition = self
                    .node(txn, &component)
                    .map(|root| Self::object(&root, txn, "props"))
                    .unwrap_or_default();
                let resolved = resolve(&component, &definition, &values, &own);
                self.write_html(txn, &component, depth, ids, Some(&resolved), collapse, out);
            }
            return;
        }
        if overrides.is_none() && !ids && !props.is_empty() {
            let resolved = resolve(id, &props, &JsonMap::new(), &JsonMap::new());
            self.write_html(txn, id, depth, ids, Some(&resolved), collapse, out);
            return;
        }
        if patch.and_then(|patch| patch.get("hidden")) == Some(&Value::Bool(true)) {
            return;
        }
        let mut attrs = Self::object(&map, txn, "attrs");
        if !ids && hidden_attr(&attrs) {
            return;
        }
        let class = patch
            .and_then(|patch| patch.get("class"))
            .and_then(Value::as_str)
            .map(str::to_string)
            .or_else(|| Self::string(&map, txn, "class"))
            .unwrap_or_default();
        let text = patch
            .and_then(|patch| patch.get("text"))
            .and_then(Value::as_str)
            .map(str::to_string)
            .or_else(|| Self::string(&map, txn, "text"));
        if let Some(extra) = patch
            .and_then(|patch| patch.get("attrs"))
            .and_then(Value::as_object)
        {
            attrs.extend(extra.clone());
        }
        out.push_str(&format!("{indent}<{tag}"));
        if ids {
            out.push_str(&format!(" data-id=\"{id}\""));
            if let Some(name) = Self::string(&map, txn, "name").filter(|_| {
                Self::string(&map, txn, "parent").is_some_and(|parent| !parent.is_empty())
            }) {
                out.push_str(&format!(" data-name=\"{}\"", escape(&name)));
            }
            if Self::string(&map, txn, "kind").as_deref() == Some("component")
                && Self::string(&map, txn, "parent").is_some_and(|parent| !parent.is_empty())
            {
                out.push_str(" kind=\"component\"");
            }
            if !props.is_empty() {
                out.push_str(&format!(
                    " props=\"{}\"",
                    escape(&Value::Object(props).to_string())
                ));
            }
        }
        if !class.is_empty() {
            out.push_str(&format!(" class=\"{}\"", escape(&class)));
        }
        let style = Self::object(&map, txn, "style");
        if !style.is_empty() {
            let css = style
                .iter()
                .map(|(key, value)| {
                    format!(
                        "{key}: {}",
                        value
                            .as_str()
                            .map(str::to_string)
                            .unwrap_or_else(|| value.to_string())
                    )
                })
                .collect::<Vec<_>>()
                .join("; ");
            out.push_str(&format!(" style=\"{}\"", escape(&css)));
        }
        for (key, value) in &attrs {
            if key.to_ascii_lowercase().starts_with("on") || (!ids && key == "data-locked") {
                continue;
            }
            match value {
                Value::Bool(true) => out.push_str(&format!(" {key}")),
                Value::Bool(false) | Value::Null => {}
                Value::String(value) => out.push_str(&format!(" {key}=\"{}\"", escape(value))),
                other => out.push_str(&format!(" {key}=\"{}\"", escape(&other.to_string()))),
            }
        }
        if VOID_TAGS.contains(&tag.as_str()) {
            out.push_str(" />\n");
            return;
        }
        let children = Self::children(&map, txn);
        let inline = text.is_none()
            && !children.is_empty()
            && children.iter().all(|child| {
                self.node(txn, child).is_some_and(|node| {
                    Self::children(&node, txn).is_empty()
                        && Self::string(&node, txn, "tag")
                            .is_some_and(|tag| INLINE_TAGS.contains(&tag.as_str()))
                })
            });
        if inline {
            out.push('>');
            for child in children {
                let mut part = String::new();
                self.write_html(txn, &child, 0, ids, overrides, collapse, &mut part);
                out.push_str(part.trim_end_matches('\n'));
            }
            out.push_str(&format!("</{tag}>\n"));
            return;
        }
        match (&text, children.is_empty()) {
            (Some(text), true) => out.push_str(&format!(">{}</{tag}>\n", escape(text))),
            (None, true) => out.push_str(&format!("></{tag}>\n")),
            _ => {
                out.push_str(">\n");
                if let Some(text) = &text {
                    out.push_str(&format!("{indent}  {}\n", escape(text)));
                }
                if depth + 1 >= collapse {
                    let mut inside = Vec::new();
                    self.descendants(txn, id, &mut inside);
                    out.push_str(&format!(
                        "{indent}  <!-- collapsed: {} nodes inside -->\n",
                        inside.len() - 1
                    ));
                } else {
                    for child in children {
                        self.write_html(txn, &child, depth + 1, ids, overrides, collapse, out);
                    }
                }
                out.push_str(&format!("{indent}</{tag}>\n"));
            }
        }
    }
}

pub(crate) fn hidden_attr(attrs: &JsonMap<String, Value>) -> bool {
    attrs
        .get("data-hidden")
        .is_some_and(|value| !matches!(value, Value::Bool(false) | Value::Null))
}
