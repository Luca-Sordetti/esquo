use super::kiwi::Message;
use serde_json::{Map, Value, json};
use std::collections::{BTreeSet, HashMap};

pub struct Root {
    pub name: String,
    pub kind: &'static str,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub node: Value,
}

pub struct Page {
    pub name: String,
    pub roots: Vec<Root>,
}

#[derive(Default, Clone)]
struct Scope {
    overrides: HashMap<String, Map<String, Value>>,
    derived: HashMap<String, Map<String, Value>>,
    props: HashMap<String, Value>,
}

#[derive(Clone, Copy)]
struct Parent {
    root: bool,
    stack: Option<bool>,
    dx: f64,
    dy: f64,
}

pub struct Converter<'a> {
    nodes: HashMap<String, &'a Map<String, Value>>,
    children: HashMap<String, Vec<String>>,
    blobs: Vec<&'a [u8]>,
    bytes: &'a [Vec<u8>],
    prefix: String,
    count: usize,
    depth: usize,
    assets: String,
    extensions: HashMap<String, String>,
    pub images: BTreeSet<String>,
    pub fonts: BTreeSet<String>,
}

fn guid(value: &Value) -> Option<String> {
    Some(format!(
        "{}:{}",
        value.get("sessionID")?.as_u64()?,
        value.get("localID")?.as_u64()?
    ))
}

fn number(value: f64) -> String {
    let rounded = (value * 100.0).round() / 100.0;
    if rounded == rounded.trunc() {
        format!("{}", rounded as i64)
    } else {
        format!("{rounded}")
    }
}

fn spacing(prefix: &str, value: f64) -> String {
    let rounded = (value * 100.0).round() / 100.0;
    if rounded.fract() != 0.0 {
        return format!("{prefix}-[{}px]", number(rounded));
    }
    match rounded < 0.0 {
        true => format!("-{prefix}-{}", number(-rounded / 4.0)),
        false => format!("{prefix}-{}", number(rounded / 4.0)),
    }
}

fn at<'v>(map: &'v Map<String, Value>, key: &str) -> &'v Value {
    map.get(key).unwrap_or(&Value::Null)
}

fn float(map: &Map<String, Value>, key: &str) -> Option<f64> {
    map.get(key).and_then(Value::as_f64)
}

fn text(map: &Map<String, Value>, key: &str) -> Option<String> {
    map.get(key).and_then(Value::as_str).map(str::to_string)
}

fn hex(color: &Value, opacity: f64) -> String {
    let channel =
        |key: &str| (color[key].as_f64().unwrap_or(0.0).clamp(0.0, 1.0) * 255.0).round() as u8;
    let alpha = color["a"].as_f64().unwrap_or(1.0) * opacity;
    let rgb = format!(
        "#{:02x}{:02x}{:02x}",
        channel("r"),
        channel("g"),
        channel("b")
    );
    match alpha >= 0.999 {
        true => rgb,
        false => format!("{rgb}{:02x}", (alpha.clamp(0.0, 1.0) * 255.0).round() as u8),
    }
}

fn visible_paints(map: &Map<String, Value>, key: &str) -> Vec<Value> {
    map.get(key)
        .and_then(Value::as_array)
        .map(|paints| {
            paints
                .iter()
                .filter(|paint| {
                    paint["visible"].as_bool() != Some(false)
                        && paint["opacity"].as_f64().unwrap_or(1.0) > 0.0
                })
                .cloned()
                .collect()
        })
        .unwrap_or_default()
}

fn matrix(value: &Value) -> [f64; 6] {
    let get = |key: &str, fallback: f64| value[key].as_f64().unwrap_or(fallback);
    [
        get("m00", 1.0),
        get("m01", 0.0),
        get("m02", 0.0),
        get("m10", 0.0),
        get("m11", 1.0),
        get("m12", 0.0),
    ]
}

fn gradient_points(paint: &Value, width: f64, height: f64) -> Option<[(f64, f64); 4]> {
    let [a, b, c, d, e, f] = matrix(&paint["transform"]);
    let det = a * e - b * d;
    if det.abs() < 1e-9 {
        return None;
    }
    let (ia, ib, ic, id) = (e / det, -b / det, -d / det, a / det);
    let (tx, ty) = (-(ia * c + ib * f), -(ic * c + id * f));
    let map = |x: f64, y: f64| {
        (
            (ia * x + ib * y + tx) * width,
            (ic * x + id * y + ty) * height,
        )
    };
    Some([map(0.0, 0.5), map(1.0, 0.5), map(0.5, 1.0), map(0.5, 0.5)])
}

fn stops(paint: &Value, positions: impl Fn(f64) -> f64) -> String {
    let opacity = paint["opacity"].as_f64().unwrap_or(1.0);
    paint["stops"]
        .as_array()
        .map(|stops| {
            stops
                .iter()
                .map(|stop| {
                    format!(
                        "{} {}%",
                        hex(&stop["color"], opacity),
                        number(positions(stop["position"].as_f64().unwrap_or(0.0)) * 100.0)
                    )
                })
                .collect::<Vec<_>>()
                .join(", ")
        })
        .unwrap_or_default()
}

fn css_gradient(paint: &Value, width: f64, height: f64) -> Option<String> {
    let kind = paint["type"].as_str()?;
    let [start, end, side, center] = gradient_points(paint, width, height)?;
    match kind {
        "GRADIENT_LINEAR" => {
            let (dx, dy) = (end.0 - start.0, end.1 - start.1);
            let angle = dx.atan2(-dy);
            let (sin, cos) = angle.sin_cos();
            let length = (width * sin).abs() + (height * cos).abs();
            if length < 1e-6 {
                return None;
            }
            let (cx, cy) = (width / 2.0, height / 2.0);
            let project = |p: f64| {
                let (x, y) = (start.0 + p * dx, start.1 + p * dy);
                ((x - cx) * sin - (y - cy) * cos) / length + 0.5
            };
            Some(format!(
                "linear-gradient({}deg, {})",
                number(angle.to_degrees()),
                stops(paint, project)
            ))
        }
        "GRADIENT_RADIAL" | "GRADIENT_DIAMOND" => {
            let rx = ((end.0 - center.0).powi(2) + (end.1 - center.1).powi(2)).sqrt();
            let ry = ((side.0 - center.0).powi(2) + (side.1 - center.1).powi(2)).sqrt();
            Some(format!(
                "radial-gradient({}px {}px at {}px {}px, {})",
                number(rx),
                number(ry),
                number(center.0),
                number(center.1),
                stops(paint, |p| p)
            ))
        }
        "GRADIENT_ANGULAR" => {
            let angle = (end.0 - center.0).atan2(-(end.1 - center.1)).to_degrees();
            Some(format!(
                "conic-gradient(from {}deg at {}px {}px, {})",
                number(angle),
                number(center.0),
                number(center.1),
                stops(paint, |p| p)
            ))
        }
        _ => None,
    }
}

fn image_filter(paint: &Value) -> Option<String> {
    let filter = &paint["paintFilter"];
    let parts: Vec<String> = [
        ("brightness", "exposure"),
        ("contrast", "contrast"),
        ("saturate", "vibrance"),
    ]
    .iter()
    .filter_map(|(css, field)| {
        let value = filter[*field].as_f64().filter(|value| value.abs() > 1e-3)?;
        Some(format!("{css}({})", number((1.0 + value).max(0.0))))
    })
    .collect();
    (!parts.is_empty()).then(|| parts.join(" "))
}

fn path(blob: &[u8]) -> String {
    let mut out = String::new();
    let mut at = 0;
    while at < blob.len() {
        let command = blob[at];
        at += 1;
        let (letter, count) = match command {
            0 => ("Z", 0),
            1 => ("M", 2),
            2 => ("L", 2),
            3 => ("Q", 4),
            4 => ("C", 6),
            _ => break,
        };
        if at + count * 4 > blob.len() {
            break;
        }
        out.push_str(letter);
        for index in 0..count {
            let value = f32::from_le_bytes(
                blob[at + index * 4..at + index * 4 + 4]
                    .try_into()
                    .unwrap_or_default(),
            );
            if index > 0 {
                out.push(' ');
            }
            out.push_str(&number(f64::from(value)));
        }
        at += count * 4;
    }
    out
}

fn weight(style: &str) -> (u32, bool) {
    let style = style.to_lowercase().replace([' ', '-', '_'], "");
    let weight = [
        ("thin", 100),
        ("hairline", 100),
        ("extralight", 200),
        ("ultralight", 200),
        ("light", 300),
        ("medium", 500),
        ("semibold", 600),
        ("demibold", 600),
        ("extrabold", 800),
        ("ultrabold", 800),
        ("bold", 700),
        ("black", 900),
        ("heavy", 900),
    ]
    .iter()
    .find(|(name, _)| style.contains(name))
    .map_or(400, |(_, weight)| *weight);
    (weight, style.contains("italic"))
}

impl<'a> Converter<'a> {
    pub fn new(message: &'a Message, assets: String, extensions: HashMap<String, String>) -> Self {
        let mut nodes = HashMap::new();
        let mut children: HashMap<String, Vec<(String, String)>> = HashMap::new();
        for node in message.root["nodeChanges"].as_array().into_iter().flatten() {
            let (Some(map), Some(key)) = (node.as_object(), guid(&node["guid"])) else {
                continue;
            };
            if let Some(parent) = guid(&node["parentIndex"]["guid"]) {
                let position = node["parentIndex"]["position"]
                    .as_str()
                    .unwrap_or_default()
                    .to_string();
                children
                    .entry(parent)
                    .or_default()
                    .push((position, key.clone()));
            }
            nodes.insert(key, map);
        }
        let children = children
            .into_iter()
            .map(|(parent, mut list)| {
                list.sort();
                (parent, list.into_iter().map(|(_, key)| key).collect())
            })
            .collect();
        let blobs = message.root["blobs"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|blob| {
                blob["bytes"]
                    .as_u64()
                    .and_then(|index| message.bytes.get(index as usize))
                    .map_or(&[][..], Vec::as_slice)
            })
            .collect();
        Self {
            nodes,
            children,
            blobs,
            bytes: &message.bytes,
            prefix: format!("fg{}-", &uuid::Uuid::new_v4().simple().to_string()[..4]),
            count: 0,
            depth: 0,
            assets,
            extensions,
            images: BTreeSet::new(),
            fonts: BTreeSet::new(),
        }
    }

    fn id(&mut self) -> String {
        self.count += 1;
        format!("{}{}", self.prefix, self.count)
    }

    fn blob(&self, value: &Value) -> Option<&'a [u8]> {
        value
            .as_u64()
            .and_then(|index| self.blobs.get(index as usize))
            .copied()
    }

    pub fn pages(&mut self) -> Vec<Page> {
        let Some(document) = self
            .nodes
            .iter()
            .find(|(_, node)| node.get("type").and_then(Value::as_str) == Some("DOCUMENT"))
            .map(|(key, _)| key.clone())
        else {
            return Vec::new();
        };
        let canvases = self.children.get(&document).cloned().unwrap_or_default();
        let mut pages = Vec::new();
        for canvas in canvases {
            let Some(node) = self.nodes.get(&canvas).copied() else {
                continue;
            };
            if text(node, "type").as_deref() != Some("CANVAS")
                || node.get("internalOnly").and_then(Value::as_bool) == Some(true)
            {
                continue;
            }
            let mut roots = Vec::new();
            self.collect(&canvas, 0.0, 0.0, &mut roots);
            if roots.is_empty() {
                continue;
            }
            let name = text(node, "name")
                .map(|name| name.trim().to_string())
                .filter(|name| !name.is_empty())
                .unwrap_or_else(|| "Page".to_string());
            pages.push(Page { name, roots });
        }
        pages
    }

    fn collect(&mut self, parent: &str, dx: f64, dy: f64, roots: &mut Vec<Root>) {
        for key in self.children.get(parent).cloned().unwrap_or_default() {
            let Some(node) = self.nodes.get(&key).copied() else {
                continue;
            };
            if node.get("visible").and_then(Value::as_bool) == Some(false) {
                continue;
            }
            let [_, _, x, _, _, y] = matrix(&at(&node, "transform"));
            let kind = text(node, "type").unwrap_or_default();
            if kind == "SECTION" {
                self.collect(&key, dx + x, dy + y, roots);
                continue;
            }
            let width = at(&node, "size")["x"].as_f64().unwrap_or(0.0);
            let height = at(&node, "size")["y"].as_f64().unwrap_or(0.0);
            if width < 1.0 || height < 1.0 {
                continue;
            }
            let parent = Parent {
                root: true,
                stack: None,
                dx: 0.0,
                dy: 0.0,
            };
            let Some(converted) = self.convert(&key, &Scope::default(), None, parent) else {
                continue;
            };
            let kind = match (
                width >= 960.0 && (width / height - 16.0 / 9.0).abs() < 0.02,
                width < 1024.0,
            ) {
                (true, _) => "slide",
                (false, true) => "screen",
                (false, false) => "section",
            };
            roots.push(Root {
                name: text(node, "name").unwrap_or_else(|| "Frame".to_string()),
                kind,
                x: dx + x,
                y: dy + y,
                width,
                height,
                node: converted,
            });
        }
    }

    fn resolve(&self, key: &str, scope: &Scope, path: Option<&str>) -> Option<Map<String, Value>> {
        let mut node = (*self.nodes.get(key)?).clone();
        for reference in node
            .get("componentPropRefs")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default()
        {
            let Some(value) = guid(&reference["defID"]).and_then(|id| scope.props.get(&id)) else {
                continue;
            };
            match reference["componentPropNodeField"].as_str() {
                Some("VISIBLE") if value["boolValue"].is_boolean() => {
                    node.insert("visible".into(), value["boolValue"].clone());
                }
                Some("TEXT_DATA") if value["textValue"].is_object() => {
                    node.insert("textData".into(), value["textValue"].clone());
                }
                Some("OVERRIDDEN_SYMBOL_ID") if value["guidValue"].is_object() => {
                    node.insert("overriddenSymbolID".into(), value["guidValue"].clone());
                }
                _ => {}
            }
        }
        if let Some(path) = path {
            for source in [scope.overrides.get(path), scope.derived.get(path)]
                .into_iter()
                .flatten()
            {
                for (field, value) in source {
                    if field != "guidPath" {
                        node.insert(field.clone(), value.clone());
                    }
                }
            }
        }
        Some(node)
    }

    fn convert(
        &mut self,
        key: &str,
        scope: &Scope,
        prefix: Option<&str>,
        parent: Parent,
    ) -> Option<Value> {
        let base = self.nodes.get(key).copied()?;
        let local = base
            .get("overrideKey")
            .and_then(guid)
            .unwrap_or_else(|| key.to_string());
        let path = prefix.map(|prefix| format!("{prefix}{local}"));
        let node = self.resolve(key, scope, path.as_deref())?;
        if node.get("visible").and_then(Value::as_bool) == Some(false) || self.depth > 48 {
            return None;
        }
        let kind = text(&node, "type").unwrap_or_default();
        let width = at(&node, "size")["x"].as_f64().unwrap_or(0.0);
        let height = at(&node, "size")["y"].as_f64().unwrap_or(0.0);
        let transform = matrix(&at(&node, "transform"));
        let flow = parent.stack.is_some()
            && text(&node, "stackPositioning").as_deref() != Some("ABSOLUTE");
        let [a, b, _, c, d, _] = transform;
        if flow && ((a - 1.0).abs() > 1e-3 || b.abs() > 1e-3 || c.abs() > 1e-3) {
            let corners = [(0.0, 0.0), (width, 0.0), (0.0, height), (width, height)]
                .map(|(x, y)| (a * x + b * y, c * x + d * y));
            let left = corners
                .iter()
                .map(|corner| corner.0)
                .fold(f64::INFINITY, f64::min);
            let top = corners
                .iter()
                .map(|corner| corner.1)
                .fold(f64::INFINITY, f64::min);
            let right = corners
                .iter()
                .map(|corner| corner.0)
                .fold(f64::NEG_INFINITY, f64::max);
            let bottom = corners
                .iter()
                .map(|corner| corner.1)
                .fold(f64::NEG_INFINITY, f64::max);
            let inner = Parent {
                root: false,
                stack: None,
                dx: -left - transform[2],
                dy: -top - transform[5],
            };
            let child = self.convert(key, scope, prefix, inner)?;
            return Some(json!({
                "id": self.id(),
                "tag": "div",
                "class": format!("relative shrink-0 {} {}", spacing("w", right - left), spacing("h", bottom - top)),
                "children": [child],
            }));
        }
        let mut classes: Vec<String> = Vec::new();
        let mut style = Map::new();

        if !parent.root {
            match flow {
                true => {}
                false => {
                    classes.push("absolute".into());
                    classes.push(spacing("left", transform[2] + parent.dx));
                    classes.push(spacing("top", transform[5] + parent.dy));
                }
            }
            let rotated = (transform[0] - 1.0).abs() > 1e-3
                || transform[1].abs() > 1e-3
                || transform[3].abs() > 1e-3;
            if rotated {
                style.insert(
                    "transform".into(),
                    json!(format!(
                        "matrix({}, {}, {}, {}, 0, 0)",
                        transform[0], transform[3], transform[1], transform[4]
                    )),
                );
                style.insert("transform-origin".into(), json!("0 0"));
            }
        }

        let own_stack = match text(&node, "stackMode").as_deref() {
            Some("HORIZONTAL") => Some(false),
            Some("VERTICAL") => Some(true),
            _ => None,
        };
        let hug =
            |field: &str| text(&node, field).is_some_and(|mode| mode.starts_with("RESIZE_TO_FIT"));
        let (mut hug_width, mut hug_height) = match own_stack {
            Some(true) => (hug("stackCounterSizing"), hug("stackPrimarySizing")),
            Some(false) => (hug("stackPrimarySizing"), hug("stackCounterSizing")),
            None => (false, false),
        };
        if kind == "TEXT" {
            match text(&node, "textAutoResize").as_deref() {
                Some("WIDTH_AND_HEIGHT") => (hug_width, hug_height) = (true, true),
                Some("HEIGHT") => hug_height = true,
                _ => {}
            }
        }
        let grow = flow && float(&node, "stackChildPrimaryGrow").unwrap_or(0.0) > 0.0;
        let stretch = flow && text(&node, "stackChildAlignSelf").as_deref() == Some("STRETCH");
        let vertical_parent = parent.stack == Some(true);
        let skip_width = hug_width || (grow && !vertical_parent) || (stretch && vertical_parent);
        let skip_height = hug_height || (grow && vertical_parent) || (stretch && !vertical_parent);
        if grow {
            classes.push("min-w-0 flex-1".into());
        }
        if stretch {
            classes.push("self-stretch".into());
        }
        if flow && !grow {
            classes.push("shrink-0".into());
        }
        if !skip_width {
            classes.push(spacing("w", width));
        }
        if !skip_height {
            classes.push(spacing("h", height));
        }

        let opacity = float(&node, "opacity").unwrap_or(1.0);
        if opacity < 0.999 {
            classes.push(format!("opacity-{}", number(opacity * 100.0)));
        }
        if let Some(mode) = text(&node, "blendMode").filter(|mode| {
            !matches!(mode.as_str(), "PASS_THROUGH" | "NORMAL") && !mode.starts_with("LINEAR")
        }) {
            style.insert(
                "mix-blend-mode".into(),
                json!(mode.to_lowercase().replace('_', "-")),
            );
        }

        match kind.as_str() {
            "TEXT" => return Some(self.text(&node, classes, style)),
            "VECTOR" | "BOOLEAN_OPERATION" | "STAR" | "REGULAR_POLYGON" | "LINE" => {
                return self.vector(&node, classes, style, width, height);
            }
            "ELLIPSE" => {
                let arc = &at(&node, "arcData");
                let full = arc.is_null()
                    || (arc["startingAngle"].as_f64().unwrap_or(0.0).abs() < 1e-3
                        && (arc["endingAngle"].as_f64().unwrap_or(std::f64::consts::TAU)
                            - std::f64::consts::TAU)
                            .abs()
                            < 1e-3
                        && arc["innerRadius"].as_f64().unwrap_or(0.0) < 1e-3);
                if !full {
                    return self.vector(&node, classes, style, width, height);
                }
                classes.push("rounded-full".into());
            }
            "FRAME" | "SYMBOL" | "INSTANCE" | "SECTION" | "ROUNDED_RECTANGLE" | "RECTANGLE" => {}
            _ => return None,
        }

        if kind != "ELLIPSE" {
            self.radius(&node, &mut classes);
        }
        self.strokes(&node, &mut classes, &mut style);
        self.effects(&node, &mut style, false);

        let paints = visible_paints(&node, "fillPaints");
        let images: Vec<&Value> = paints
            .iter()
            .filter(|paint| paint["type"] == "IMAGE")
            .collect();
        let is_container = matches!(kind.as_str(), "FRAME" | "SYMBOL" | "INSTANCE" | "SECTION");
        if !is_container
            && images.len() == 1
            && paints.len() == 1
            && images[0]["imageScaleMode"] != "STRETCH"
        {
            if let Some(src) = self.image_src(images[0]) {
                let fit = if images[0]["imageScaleMode"] == "FIT" {
                    "object-contain"
                } else {
                    "object-cover"
                };
                classes.push(format!("max-w-none {fit}"));
                if let Some(filter) = image_filter(images[0]) {
                    style.insert("filter".into(), json!(filter));
                }
                return Some(json!({
                    "id": self.id(),
                    "tag": "img",
                    "class": classes.join(" "),
                    "attrs": { "src": src, "alt": text(&node, "name").unwrap_or_default() },
                    "style": style,
                }));
            }
        }
        let mut layers: Vec<Value> = Vec::new();
        let mut backgrounds = Vec::new();
        for paint in paints.iter().rev() {
            match paint["type"].as_str() {
                Some("SOLID") => backgrounds.push(format!(
                    "linear-gradient({0}, {0})",
                    hex(&paint["color"], paint["opacity"].as_f64().unwrap_or(1.0))
                )),
                Some("IMAGE") => {
                    if let Some(src) = self.image_src(paint) {
                        let mut class = format!(
                            "pointer-events-none {}",
                            self.image_box(paint, width, height)
                        );
                        let image_opacity = paint["opacity"].as_f64().unwrap_or(1.0);
                        if image_opacity < 0.999 {
                            class.push_str(&format!(" opacity-{}", number(image_opacity * 100.0)));
                        }
                        let filter = image_filter(paint)
                            .map(|filter| json!({ "filter": filter }))
                            .unwrap_or(json!({}));
                        layers.insert(0, json!({ "id": self.id(), "tag": "img", "class": class, "style": filter, "attrs": { "src": src, "alt": "" } }));
                    }
                }
                _ => {
                    if let Some(gradient) = css_gradient(paint, width, height) {
                        backgrounds.push(gradient);
                    }
                }
            }
        }
        let solid_only = paints.len() == 1 && paints[0]["type"] == "SOLID";
        if solid_only {
            classes.push(format!(
                "bg-[{}]",
                hex(
                    &paints[0]["color"],
                    paints[0]["opacity"].as_f64().unwrap_or(1.0)
                )
            ));
        } else if !backgrounds.is_empty() {
            style.insert("background-image".into(), json!(backgrounds.join(", ")));
        }

        let clips = is_container
            && node.get("frameMaskDisabled").and_then(Value::as_bool) != Some(true)
            && node.get("resizeToFit").and_then(Value::as_bool) != Some(true);
        if clips || (!layers.is_empty() && classes.iter().any(|class| class.starts_with("rounded")))
        {
            classes.push("overflow-hidden".into());
        }
        if !classes.iter().any(|class| class == "absolute") {
            classes.push("relative".into());
        }
        if let Some(vertical) = own_stack {
            self.stack(&node, vertical, &mut classes);
        }

        let mut children = layers;
        if is_container {
            let (source, child_scope, child_prefix) = match kind.as_str() {
                "INSTANCE" => {
                    let symbol = node
                        .get("overriddenSymbolID")
                        .and_then(guid)
                        .or_else(|| guid(&at(&node, "symbolData")["symbolID"]))?;
                    let child_prefix = match &path {
                        Some(path) => format!("{path}/"),
                        None => String::new(),
                    };
                    (
                        symbol,
                        self.instance_scope(&node, scope, &child_prefix),
                        Some(child_prefix),
                    )
                }
                _ => (key.to_string(), scope.clone(), prefix.map(str::to_string)),
            };
            self.depth += 1;
            let kids = self.children.get(&source).cloned().unwrap_or_default();
            let mut index = 0;
            while index < kids.len() {
                let child = &kids[index];
                let masking = self
                    .nodes
                    .get(child)
                    .is_some_and(|child| child.get("mask").and_then(Value::as_bool) == Some(true));
                if masking {
                    if own_stack.is_none() {
                        if let Some(group) = self.mask(
                            child,
                            &kids[index + 1..],
                            &child_scope,
                            child_prefix.as_deref(),
                        ) {
                            children.push(group);
                        }
                        break;
                    }
                    index += 1;
                    continue;
                }
                let child_parent = Parent {
                    root: false,
                    stack: own_stack,
                    dx: 0.0,
                    dy: 0.0,
                };
                if let Some(converted) =
                    self.convert(child, &child_scope, child_prefix.as_deref(), child_parent)
                {
                    children.push(converted);
                }
                index += 1;
            }
            self.depth -= 1;
        }

        Some(json!({
            "id": self.id(),
            "tag": "div",
            "class": classes.join(" "),
            "style": style,
            "children": children,
        }))
    }

    fn instance_scope(&self, node: &Map<String, Value>, outer: &Scope, prefix: &str) -> Scope {
        let mut scope = Scope::default();
        let relative = |entry: &Value| -> Option<String> {
            let keys: Vec<String> = entry["guidPath"]["guids"]
                .as_array()?
                .iter()
                .filter_map(guid)
                .collect();
            (!keys.is_empty()).then(|| format!("{prefix}{}", keys.join("/")))
        };
        for (field, target) in [
            ("symbolOverrides", &mut scope.overrides),
            ("derived", &mut scope.derived),
        ] {
            let entries = match field {
                "symbolOverrides" => at(&node, "symbolData")["symbolOverrides"].as_array(),
                _ => at(&node, "derivedSymbolData").as_array(),
            };
            for entry in entries.into_iter().flatten() {
                if let (Some(path), Some(map)) = (relative(entry), entry.as_object()) {
                    target.entry(path).or_default().extend(map.clone());
                }
            }
        }
        for (target, source) in [
            (&mut scope.overrides, &outer.overrides),
            (&mut scope.derived, &outer.derived),
        ] {
            for (path, map) in source {
                if path.starts_with(prefix) || prefix.is_empty() {
                    target.entry(path.clone()).or_default().extend(map.clone());
                }
            }
        }
        scope.props = outer.props.clone();
        for assignment in node
            .get("componentPropAssignments")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            if let Some(id) = guid(&assignment["defID"]) {
                scope.props.insert(id, assignment["value"].clone());
            }
        }
        scope
    }

    fn mask(
        &mut self,
        mask: &str,
        masked: &[String],
        scope: &Scope,
        prefix: Option<&str>,
    ) -> Option<Value> {
        let local = self
            .nodes
            .get(mask)
            .copied()?
            .get("overrideKey")
            .and_then(guid)
            .unwrap_or_else(|| mask.to_string());
        let key_path = prefix.map(|prefix| format!("{prefix}{local}"));
        let node = self.resolve(mask, scope, key_path.as_deref())?;
        let [a, b, x, c, d, y] = matrix(&at(&node, "transform"));
        let width = at(&node, "size")["x"].as_f64().unwrap_or(0.0);
        let height = at(&node, "size")["y"].as_f64().unwrap_or(0.0);
        let corners = [(0.0, 0.0), (width, 0.0), (0.0, height), (width, height)]
            .map(|(px, py)| (a * px + b * py + x, c * px + d * py + y));
        let left = corners
            .iter()
            .map(|corner| corner.0)
            .fold(f64::INFINITY, f64::min);
        let top = corners
            .iter()
            .map(|corner| corner.1)
            .fold(f64::INFINITY, f64::min);
        let right = corners
            .iter()
            .map(|corner| corner.0)
            .fold(f64::NEG_INFINITY, f64::max);
        let bottom = corners
            .iter()
            .map(|corner| corner.1)
            .fold(f64::NEG_INFINITY, f64::max);
        let rotated = (a - 1.0).abs() > 1e-3 || b.abs() > 1e-3 || c.abs() > 1e-3;
        let mut classes = vec![
            "absolute".to_string(),
            spacing("left", left),
            spacing("top", top),
            spacing("w", right - left),
            spacing("h", bottom - top),
        ];
        let mut style = Map::new();
        let kind = text(&node, "type").unwrap_or_default();
        let simple = !rotated
            && matches!(
                kind.as_str(),
                "ELLIPSE" | "ROUNDED_RECTANGLE" | "RECTANGLE" | "FRAME"
            );
        if simple {
            classes.push("overflow-hidden".into());
            match kind.as_str() {
                "ELLIPSE" => classes.push("rounded-full".into()),
                _ => self.radius(&node, &mut classes),
            }
        } else {
            let mut paths: Vec<String> = node
                .get("fillGeometry")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(|geometry| self.blob(&geometry["commandsBlob"]).map(path))
                .collect();
            if paths.is_empty() {
                paths.push(format!("M0 0H{}V{}H0Z", number(width), number(height)));
            }
            let svg = format!(
                "<svg xmlns='http://www.w3.org/2000/svg' viewBox='{} {} {} {}'><g transform='matrix({a} {c} {b} {d} {x} {y})'>{}</g></svg>",
                number(left),
                number(top),
                number(right - left),
                number(bottom - top),
                paths
                    .iter()
                    .map(|d| format!("<path d='{d}'/>"))
                    .collect::<String>()
            );
            let url = format!(
                "url(\"data:image/svg+xml,{}\")",
                svg.replace('%', "%25")
                    .replace('#', "%23")
                    .replace('"', "'")
            );
            for prefix in ["", "-webkit-"] {
                style.insert(format!("{prefix}mask-image"), json!(url));
                style.insert(format!("{prefix}mask-size"), json!("100% 100%"));
                style.insert(format!("{prefix}mask-repeat"), json!("no-repeat"));
            }
        }
        let (x, y) = (left, top);
        let mut children = Vec::new();
        self.depth += 1;
        for key in masked {
            let parent = Parent {
                root: false,
                stack: None,
                dx: -x,
                dy: -y,
            };
            if let Some(converted) = self.convert(key, scope, prefix, parent) {
                children.push(converted);
            }
        }
        self.depth -= 1;
        Some(
            json!({ "id": self.id(), "tag": "div", "class": classes.join(" "), "style": style, "children": children }),
        )
    }

    fn stack(&self, node: &Map<String, Value>, vertical: bool, classes: &mut Vec<String>) {
        classes.push(if vertical { "flex flex-col" } else { "flex" }.into());
        let primary = text(node, "stackPrimaryAlignItems");
        let gap = float(node, "stackSpacing").unwrap_or(0.0);
        if gap.abs() > 1e-3 && primary.as_deref() != Some("SPACE_BETWEEN") {
            classes.push(spacing("gap", gap));
        }
        if text(node, "stackWrap").as_deref() == Some("WRAP") {
            classes.push("flex-wrap".into());
            if let Some(counter) =
                float(node, "stackCounterSpacing").filter(|value| value.abs() > 1e-3)
            {
                classes.push(spacing(if vertical { "gap-x" } else { "gap-y" }, counter));
            }
        }
        let left = float(node, "stackHorizontalPadding").unwrap_or(0.0);
        let right = float(node, "stackPaddingRight").unwrap_or(left);
        let top = float(node, "stackVerticalPadding").unwrap_or(0.0);
        let bottom = float(node, "stackPaddingBottom").unwrap_or(top);
        if left == right && top == bottom && left == top {
            if left > 0.0 {
                classes.push(spacing("p", left));
            }
        } else {
            for (prefix, value) in [("pl", left), ("pr", right), ("pt", top), ("pb", bottom)] {
                if value > 0.0 {
                    classes.push(spacing(prefix, value));
                }
            }
        }
        match primary.as_deref() {
            Some("CENTER") => classes.push("justify-center".into()),
            Some("MAX") => classes.push("justify-end".into()),
            Some("SPACE_BETWEEN") => classes.push("justify-between".into()),
            Some("SPACE_EVENLY") => classes.push("justify-evenly".into()),
            _ => {}
        }
        classes.push(
            match text(node, "stackCounterAlignItems").as_deref() {
                Some("CENTER") => "items-center",
                Some("MAX") => "items-end",
                Some("BASELINE") => "items-baseline",
                _ => "items-start",
            }
            .into(),
        );
    }

    fn radius(&self, node: &Map<String, Value>, classes: &mut Vec<String>) {
        let corners = [
            ("tl", "rectangleTopLeftCornerRadius"),
            ("tr", "rectangleTopRightCornerRadius"),
            ("br", "rectangleBottomRightCornerRadius"),
            ("bl", "rectangleBottomLeftCornerRadius"),
        ];
        let values: Vec<f64> = corners
            .iter()
            .map(|(_, field)| float(node, field).unwrap_or(0.0))
            .collect();
        let independent = node
            .get("rectangleCornerRadiiIndependent")
            .and_then(Value::as_bool)
            == Some(true);
        if independent && values.iter().any(|value| (value - values[0]).abs() > 1e-3) {
            for ((corner, _), value) in corners.iter().zip(values) {
                if value > 0.0 {
                    classes.push(format!("rounded-{corner}-[{}px]", number(value)));
                }
            }
            return;
        }
        let radius = float(node, "cornerRadius").unwrap_or(0.0);
        if radius > 0.0 {
            classes.push(format!("rounded-[{}px]", number(radius)));
        }
    }

    fn strokes(
        &self,
        node: &Map<String, Value>,
        classes: &mut Vec<String>,
        style: &mut Map<String, Value>,
    ) {
        let paints = visible_paints(node, "strokePaints");
        let Some(paint) = paints.iter().find(|paint| paint["type"] == "SOLID") else {
            return;
        };
        let color = hex(&paint["color"], paint["opacity"].as_f64().unwrap_or(1.0));
        let weight = float(node, "strokeWeight").unwrap_or(1.0);
        let dashed = node
            .get("dashPattern")
            .and_then(Value::as_array)
            .is_some_and(|pattern| !pattern.is_empty());
        if text(node, "strokeAlign").as_deref() == Some("OUTSIDE") {
            style.insert(
                "outline".into(),
                json!(format!(
                    "{}px {} {color}",
                    number(weight),
                    if dashed { "dashed" } else { "solid" }
                )),
            );
            return;
        }
        let width = |side: &str, value: f64| match side {
            "" => format!("border-[{}px]", number(value)),
            side => format!("border-{side}-[{}px]", number(value)),
        };
        if node
            .get("borderStrokeWeightsIndependent")
            .and_then(Value::as_bool)
            == Some(true)
        {
            for (side, field) in [
                ("t", "borderTopWeight"),
                ("r", "borderRightWeight"),
                ("b", "borderBottomWeight"),
                ("l", "borderLeftWeight"),
            ] {
                let value = float(node, field).unwrap_or(0.0);
                if value > 0.0 {
                    classes.push(width(side, value));
                }
            }
        } else if weight > 0.0 {
            classes.push(width("", weight));
        }
        classes.push(format!("border-[{color}]"));
        if dashed {
            classes.push("border-dashed".into());
        }
    }

    fn effects(&self, node: &Map<String, Value>, style: &mut Map<String, Value>, filter: bool) {
        let mut shadows = Vec::new();
        let mut filters = Vec::new();
        for effect in node
            .get("effects")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            if effect["visible"].as_bool() == Some(false) {
                continue;
            }
            let radius = effect["radius"].as_f64().unwrap_or(0.0);
            let x = effect["offset"]["x"].as_f64().unwrap_or(0.0);
            let y = effect["offset"]["y"].as_f64().unwrap_or(0.0);
            let color = hex(&effect["color"], 1.0);
            match effect["type"].as_str() {
                Some("DROP_SHADOW") if filter => filters.push(format!(
                    "drop-shadow({}px {}px {}px {color})",
                    number(x),
                    number(y),
                    number(radius / 2.0)
                )),
                Some("DROP_SHADOW") => shadows.push(format!(
                    "{}px {}px {}px {}px {color}",
                    number(x),
                    number(y),
                    number(radius),
                    number(effect["spread"].as_f64().unwrap_or(0.0))
                )),
                Some("INNER_SHADOW") if !filter => shadows.push(format!(
                    "inset {}px {}px {}px {}px {color}",
                    number(x),
                    number(y),
                    number(radius),
                    number(effect["spread"].as_f64().unwrap_or(0.0))
                )),
                Some("LAYER_BLUR" | "FOREGROUND_BLUR") => {
                    filters.push(format!("blur({}px)", number(radius / 2.0)))
                }
                Some("BACKGROUND_BLUR" | "GLASS") => {
                    style.insert(
                        "backdrop-filter".into(),
                        json!(format!("blur({}px)", number(radius / 2.0))),
                    );
                }
                _ => {}
            }
        }
        if !shadows.is_empty() {
            style.insert("box-shadow".into(), json!(shadows.join(", ")));
        }
        if !filters.is_empty() {
            style.insert("filter".into(), json!(filters.join(" ")));
        }
    }

    fn image_src(&mut self, paint: &Value) -> Option<String> {
        let bytes = self.bytes.get(paint["image"]["hash"].as_u64()? as usize)?;
        let hash: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();
        let extension = self.extensions.get(&hash)?.clone();
        self.images.insert(hash.clone());
        Some(format!("{}/{hash}.{extension}", self.assets))
    }

    fn image_box(&self, paint: &Value, width: f64, height: f64) -> String {
        if paint["imageScaleMode"] == "STRETCH" {
            let [sx, _, tx, _, sy, ty] = matrix(&paint["transform"]);
            if sx.abs() > 1e-6 && sy.abs() > 1e-6 {
                return format!(
                    "absolute max-w-none {} {} {} {}",
                    spacing("left", -tx / sx * width),
                    spacing("top", -ty / sy * height),
                    spacing("w", width / sx),
                    spacing("h", height / sy)
                );
            }
        }
        let fit = if paint["imageScaleMode"] == "FIT" {
            "object-contain"
        } else {
            "object-cover"
        };
        format!("absolute inset-0 size-full max-w-none {fit}")
    }

    fn vector(
        &mut self,
        node: &Map<String, Value>,
        mut classes: Vec<String>,
        mut style: Map<String, Value>,
        width: f64,
        height: f64,
    ) -> Option<Value> {
        let mut children = Vec::new();
        let mut defs = Vec::new();
        let fills = visible_paints(node, "fillPaints");
        let fill = fills.iter().rev().find_map(|paint| match paint["type"].as_str() {
            Some("SOLID") => Some((hex(&paint["color"], paint["opacity"].as_f64().unwrap_or(1.0)), None)),
            Some("GRADIENT_LINEAR") => {
                let [start, end, _, _] = gradient_points(paint, width, height)?;
                let id = self.id();
                let opacity = paint["opacity"].as_f64().unwrap_or(1.0);
                let stops: Vec<Value> = paint["stops"]
                    .as_array()?
                    .iter()
                    .map(|stop| {
                        json!({ "tag": "stop", "attrs": { "offset": number(stop["position"].as_f64().unwrap_or(0.0)), "stop-color": hex(&stop["color"], opacity) } })
                    })
                    .collect();
                Some((
                    format!("url(#{id})"),
                    Some(json!({
                        "tag": "linearGradient",
                        "attrs": { "id": id, "gradientUnits": "userSpaceOnUse", "x1": number(start.0), "y1": number(start.1), "x2": number(end.0), "y2": number(end.1) },
                        "children": stops,
                    })),
                ))
            }
            _ => fills.iter().find_map(|paint| paint["stops"][0]["color"].as_object().map(|_| (hex(&paint["stops"][0]["color"], 1.0), None))),
        });
        if let Some((_, Some(gradient))) = &fill {
            defs.push(gradient.clone());
        }
        if let Some((color, _)) = &fill {
            for geometry in node
                .get("fillGeometry")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
            {
                let Some(d) = self
                    .blob(&geometry["commandsBlob"])
                    .map(path)
                    .filter(|d| !d.is_empty())
                else {
                    continue;
                };
                let rule = if geometry["windingRule"] == "EVENODD" {
                    "evenodd"
                } else {
                    "nonzero"
                };
                children.push(
                    json!({ "tag": "path", "attrs": { "d": d, "fill": color, "fill-rule": rule } }),
                );
            }
        }
        let strokes = visible_paints(node, "strokePaints");
        if let Some(stroke) = strokes.iter().find(|paint| paint["type"] == "SOLID") {
            let color = hex(&stroke["color"], stroke["opacity"].as_f64().unwrap_or(1.0));
            for geometry in node
                .get("strokeGeometry")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
            {
                let Some(d) = self
                    .blob(&geometry["commandsBlob"])
                    .map(path)
                    .filter(|d| !d.is_empty())
                else {
                    continue;
                };
                children.push(json!({ "tag": "path", "attrs": { "d": d, "fill": color } }));
            }
        }
        if children.is_empty() {
            return None;
        }
        if !defs.is_empty() {
            children.insert(0, json!({ "tag": "defs", "children": defs }));
        }
        self.effects(node, &mut style, true);
        classes.push("overflow-visible".into());
        let mut assign = |value: &mut Value| {
            if value.get("id").is_none() {
                value["id"] = json!(self.id());
            }
        };
        fn walk(value: &mut Value, assign: &mut dyn FnMut(&mut Value)) {
            assign(value);
            if let Some(children) = value.get_mut("children").and_then(Value::as_array_mut) {
                for child in children {
                    walk(child, assign);
                }
            }
        }
        let mut svg = json!({
            "tag": "svg",
            "class": classes.join(" "),
            "style": style,
            "attrs": { "viewBox": format!("0 0 {} {}", number(width.max(0.01)), number(height.max(0.01))), "fill": "none", "xmlns": "http://www.w3.org/2000/svg" },
            "children": children,
        });
        walk(&mut svg, &mut assign);
        Some(svg)
    }

    fn text_style(
        &mut self,
        map: &Map<String, Value>,
        base_size: f64,
        line_metric: Option<f64>,
    ) -> (Vec<String>, Map<String, Value>) {
        let mut classes = Vec::new();
        let mut style = Map::new();
        if let Some(font) = map.get("fontName").and_then(Value::as_object) {
            if let Some(family) = text(font, "family") {
                style.insert(
                    "font-family".into(),
                    json!(format!("'{family}', system-ui, sans-serif")),
                );
                self.fonts.insert(family);
            }
            let (weight, italic) = weight(&text(font, "style").unwrap_or_default());
            if weight != 400 {
                classes.push(format!("font-[{weight}]"));
            }
            if italic {
                classes.push("italic".into());
            }
        }
        let size = float(map, "fontSize").unwrap_or(base_size);
        if map.contains_key("fontSize") {
            classes.push(format!("text-[{}px]", number(size)));
        }
        if let Some(line) = map.get("lineHeight").and_then(Value::as_object) {
            let value = float(line, "value").unwrap_or(100.0);
            match text(line, "units").as_deref() {
                Some("PIXELS") => classes.push(format!("leading-[{}px]", number(value))),
                Some("RAW") => classes.push(format!("leading-[{}]", number(value))),
                _ if (value - 100.0).abs() < 1e-3 => match line_metric {
                    Some(metric) => classes.push(format!("leading-[{}]", number(metric))),
                    None => classes.push("leading-normal".into()),
                },
                _ => classes.push(format!("leading-[{}]", number(value / 100.0))),
            }
        }
        if let Some(spacing) = map.get("letterSpacing").and_then(Value::as_object) {
            let value = float(spacing, "value").unwrap_or(0.0);
            if value.abs() > 1e-3 {
                match text(spacing, "units").as_deref() {
                    Some("PIXELS") => classes.push(format!("tracking-[{}px]", number(value))),
                    _ => classes.push(format!("tracking-[{}em]", number(value / 100.0))),
                }
            }
        }
        match text(map, "textCase").as_deref() {
            Some("UPPER") => classes.push("uppercase".into()),
            Some("LOWER") => classes.push("lowercase".into()),
            Some("TITLE") => classes.push("capitalize".into()),
            _ => {}
        }
        match text(map, "textDecoration").as_deref() {
            Some("UNDERLINE") => classes.push("underline".into()),
            Some("STRIKETHROUGH") => classes.push("line-through".into()),
            _ => {}
        }
        if map.contains_key("fillPaints") {
            let paints = visible_paints(map, "fillPaints");
            match paints.last() {
                Some(paint) if paint["type"] == "SOLID" => classes.push(format!(
                    "text-[{}]",
                    hex(&paint["color"], paint["opacity"].as_f64().unwrap_or(1.0))
                )),
                Some(paint) => {
                    if let Some(gradient) = css_gradient(paint, 1.0, 1.0) {
                        style.insert(
                            "background-image".into(),
                            json!(gradient.replace("px", "%")),
                        );
                        classes.push("bg-clip-text text-transparent".into());
                    }
                }
                None => classes.push("text-transparent".into()),
            }
        }
        (classes, style)
    }

    fn text(
        &mut self,
        node: &Map<String, Value>,
        mut classes: Vec<String>,
        mut style: Map<String, Value>,
    ) -> Value {
        let characters = at(&node, "textData")["characters"]
            .as_str()
            .unwrap_or_default()
            .replace(['\u{2028}', '\u{2029}'], "\n");
        let base_size = float(node, "fontSize").unwrap_or(16.0);
        let metric = at(&node, "derivedTextData")["fontMetaData"][0]["fontLineHeight"].as_f64();
        let (base_classes, base_style) = self.text_style(node, base_size, metric);
        classes.extend(base_classes);
        style.extend(base_style);
        match text(node, "textAlignHorizontal").as_deref() {
            Some("CENTER") => classes.push("text-center".into()),
            Some("RIGHT") => classes.push("text-right".into()),
            Some("JUSTIFIED") => classes.push("text-justify".into()),
            _ => {}
        }
        if text(node, "leadingTrim").as_deref() == Some("CAP_HEIGHT") {
            style.insert("text-box".into(), json!("trim-both cap alphabetic"));
        }
        let auto_width = text(node, "textAutoResize").as_deref() == Some("WIDTH_AND_HEIGHT");
        classes.push(
            if auto_width {
                "whitespace-pre"
            } else {
                "whitespace-pre-wrap"
            }
            .into(),
        );
        self.effects_text(node, &mut style);

        let ids: Vec<u64> = at(&node, "textData")["characterStyleIDs"]
            .as_array()
            .map(|ids| ids.iter().filter_map(Value::as_u64).collect())
            .unwrap_or_default();
        let table: HashMap<u64, Map<String, Value>> = at(&node, "textData")["styleOverrideTable"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|entry| Some((entry["styleID"].as_u64()?, entry.as_object()?.clone())))
            .collect();
        let mut runs: Vec<(u64, String)> = Vec::new();
        let mut unit = 0;
        for character in characters.chars() {
            let id = ids.get(unit).copied().unwrap_or(0);
            unit += character.len_utf16();
            match runs.last_mut() {
                Some((last, run)) if *last == id => run.push(character),
                _ => runs.push((id, character.to_string())),
            }
        }
        let single = runs.len() <= 1;
        if single {
            if let Some(overrides) = runs.first().and_then(|(id, _)| table.get(id)) {
                let (extra, extra_style) = self.text_style(overrides, base_size, metric);
                classes.extend(extra);
                style.extend(extra_style);
            }
            let fixed_height = !matches!(
                text(node, "textAutoResize").as_deref(),
                Some("WIDTH_AND_HEIGHT" | "HEIGHT")
            );
            match text(node, "textAlignVertical").as_deref() {
                Some("CENTER") if fixed_height => {
                    classes.push("flex flex-col justify-center".into())
                }
                Some("BOTTOM") if fixed_height => classes.push("flex flex-col justify-end".into()),
                _ => {}
            }
        }
        if text(node, "textTruncation").as_deref() == Some("ENDING") {
            match node.get("maxLines").and_then(Value::as_u64) {
                Some(lines) if lines > 1 => classes.push(format!("line-clamp-{lines}")),
                _ => classes.push("truncate".into()),
            }
        }
        let tag = if base_size >= 40.0 { "h2" } else { "p" };
        let mut element =
            json!({ "id": self.id(), "tag": tag, "class": classes.join(" "), "style": style });
        if single {
            element["text"] = json!(characters);
            return element;
        }
        let mut spans = Vec::new();
        for (id, run) in runs {
            let (span_classes, span_style) = match table.get(&id) {
                Some(overrides) => self.text_style(overrides, base_size, metric),
                None => (Vec::new(), Map::new()),
            };
            spans.push(json!({ "id": self.id(), "tag": "span", "class": span_classes.join(" "), "style": span_style, "text": run }));
        }
        element["children"] = json!(spans);
        element
    }

    fn effects_text(&self, node: &Map<String, Value>, style: &mut Map<String, Value>) {
        let shadows: Vec<String> = node
            .get("effects")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter(|effect| {
                effect["visible"].as_bool() != Some(false) && effect["type"] == "DROP_SHADOW"
            })
            .map(|effect| {
                format!(
                    "{}px {}px {}px {}",
                    number(effect["offset"]["x"].as_f64().unwrap_or(0.0)),
                    number(effect["offset"]["y"].as_f64().unwrap_or(0.0)),
                    number(effect["radius"].as_f64().unwrap_or(0.0)),
                    hex(&effect["color"], 1.0)
                )
            })
            .collect();
        if !shadows.is_empty() {
            style.insert("text-shadow".into(), json!(shadows.join(", ")));
        }
    }
}
