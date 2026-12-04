use std::collections::HashMap;
use std::fmt::Write;

use base64::Engine;
use roxmltree::{Document, Node};

use super::attribute;

const EMU_PER_PT: f64 = 12700.0;

pub struct Theme {
    colors: HashMap<String, String>,
    major: String,
    minor: String,
}

pub struct Part<'a, 'input> {
    pub doc: &'a Document<'input>,
    pub rels: &'a HashMap<String, String>,
}

pub struct Slide<'a, 'input> {
    pub slide: Part<'a, 'input>,
    pub layout: Option<Part<'a, 'input>>,
    pub master: Option<Part<'a, 'input>>,
    pub theme: &'a Theme,
    pub size: (f64, f64),
    pub width: f64,
}

#[derive(Clone, Copy)]
struct Map {
    sx: f64,
    tx: f64,
    sy: f64,
    ty: f64,
}

impl Map {
    fn x(&self, value: f64) -> f64 {
        self.sx * value + self.tx
    }
    fn y(&self, value: f64) -> f64 {
        self.sy * value + self.ty
    }
}

pub fn theme(xml: Option<&str>) -> Theme {
    let mut theme = Theme {
        colors: HashMap::new(),
        major: String::new(),
        minor: String::new(),
    };
    let Some(document) = xml.and_then(|xml| Document::parse(xml).ok()) else {
        return theme;
    };
    if let Some(scheme) = document
        .descendants()
        .find(|node| node.has_tag_name("clrScheme"))
    {
        for entry in scheme.children().filter(Node::is_element) {
            let value = entry
                .children()
                .find(Node::is_element)
                .and_then(|color| attribute(color, "lastClr").or_else(|| attribute(color, "val")));
            if let Some(value) = value {
                theme
                    .colors
                    .insert(entry.tag_name().name().to_string(), format!("#{value}"));
            }
        }
    }
    let face = |name: &str| {
        document
            .descendants()
            .find(|node| node.has_tag_name(name))
            .and_then(|font| child(font, "latin"))
            .and_then(|latin| attribute(latin, "typeface"))
            .unwrap_or_default()
            .to_string()
    };
    theme.major = face("majorFont");
    theme.minor = face("minorFont");
    theme
}

fn child<'a, 'input>(node: Node<'a, 'input>, name: &str) -> Option<Node<'a, 'input>> {
    node.children().find(|child| child.has_tag_name(name))
}

fn path<'a, 'input>(node: Node<'a, 'input>, names: &[&str]) -> Option<Node<'a, 'input>> {
    names.iter().try_fold(node, |node, name| child(node, name))
}

fn number(node: Option<Node>, name: &str) -> Option<f64> {
    node.and_then(|node| attribute(node, name))
        .and_then(|value| value.parse().ok())
}

fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn rgb(hex: &str) -> Option<(f64, f64, f64)> {
    let hex = hex.trim_start_matches('#');
    if hex.len() != 6 {
        return None;
    }
    let part = |index: usize| {
        u8::from_str_radix(&hex[index..index + 2], 16)
            .ok()
            .map(|value| value as f64 / 255.0)
    };
    Some((part(0)?, part(2)?, part(4)?))
}

fn to_hsl((r, g, b): (f64, f64, f64)) -> (f64, f64, f64) {
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let light = (max + min) / 2.0;
    if max == min {
        return (0.0, 0.0, light);
    }
    let delta = max - min;
    let saturation = match light > 0.5 {
        true => delta / (2.0 - max - min),
        false => delta / (max + min),
    };
    let hue = match max {
        value if value == r => ((g - b) / delta + if g < b { 6.0 } else { 0.0 }) / 6.0,
        value if value == g => ((b - r) / delta + 2.0) / 6.0,
        _ => ((r - g) / delta + 4.0) / 6.0,
    };
    (hue, saturation, light)
}

fn from_hsl((hue, saturation, light): (f64, f64, f64)) -> (f64, f64, f64) {
    if saturation == 0.0 {
        return (light, light, light);
    }
    let q = match light < 0.5 {
        true => light * (1.0 + saturation),
        false => light + saturation - light * saturation,
    };
    let p = 2.0 * light - q;
    let channel = |mut t: f64| {
        if t < 0.0 {
            t += 1.0;
        }
        if t > 1.0 {
            t -= 1.0;
        }
        match t {
            t if t < 1.0 / 6.0 => p + (q - p) * 6.0 * t,
            t if t < 0.5 => q,
            t if t < 2.0 / 3.0 => p + (q - p) * (2.0 / 3.0 - t) * 6.0,
            _ => p,
        }
    };
    (
        channel(hue + 1.0 / 3.0),
        channel(hue),
        channel(hue - 1.0 / 3.0),
    )
}

impl Slide<'_, '_> {
    fn scale(&self) -> f64 {
        self.width / self.size.0
    }

    fn color(&self, holder: Option<Node>) -> Option<String> {
        let node = holder?.children().find(|node| {
            node.is_element()
                && matches!(
                    node.tag_name().name(),
                    "srgbClr" | "schemeClr" | "sysClr" | "prstClr"
                )
        })?;
        let base = match node.tag_name().name() {
            "srgbClr" => format!("#{}", attribute(node, "val")?),
            "sysClr" => format!(
                "#{}",
                attribute(node, "lastClr").unwrap_or(match attribute(node, "val") {
                    Some("window") => "FFFFFF",
                    _ => "000000",
                })
            ),
            "prstClr" => match attribute(node, "val")? {
                "white" => "#FFFFFF".to_string(),
                "black" => "#000000".to_string(),
                "red" => "#FF0000".to_string(),
                _ => "#808080".to_string(),
            },
            _ => {
                let name = match attribute(node, "val")? {
                    "tx1" => "dk1",
                    "tx2" => "dk2",
                    "bg1" => "lt1",
                    "bg2" => "lt2",
                    name => name,
                };
                self.theme.colors.get(name)?.clone()
            }
        };
        let (mut r, mut g, mut b) = rgb(&base)?;
        let mut alpha = 1.0;
        for modifier in node.children().filter(Node::is_element) {
            let value = number(Some(modifier), "val").unwrap_or(100000.0) / 100000.0;
            match modifier.tag_name().name() {
                "lumMod" | "lumOff" => {
                    let (hue, saturation, light) = to_hsl((r, g, b));
                    let light = match modifier.tag_name().name() {
                        "lumMod" => light * value,
                        _ => light + value,
                    };
                    (r, g, b) = from_hsl((hue, saturation, light.clamp(0.0, 1.0)));
                }
                "shade" => (r, g, b) = (r * value, g * value, b * value),
                "tint" => {
                    (r, g, b) = (
                        1.0 - (1.0 - r) * value,
                        1.0 - (1.0 - g) * value,
                        1.0 - (1.0 - b) * value,
                    )
                }
                "alpha" => alpha = value,
                _ => {}
            }
        }
        Some(format!(
            "rgba({},{},{},{alpha:.3})",
            (r * 255.0).round(),
            (g * 255.0).round(),
            (b * 255.0).round()
        ))
    }

    fn fill(
        &self,
        properties: Option<Node>,
        part: &Part,
        images: &mut dyn FnMut(&str) -> Option<String>,
    ) -> Option<String> {
        let properties = properties?;
        if child(properties, "noFill").is_some() {
            return Some("transparent".to_string());
        }
        if let Some(solid) = child(properties, "solidFill") {
            return self.color(Some(solid));
        }
        if let Some(gradient) = child(properties, "gradFill") {
            let mut stops: Vec<(f64, String)> = path(gradient, &["gsLst"])
                .map(|list| {
                    list.children()
                        .filter(|node| node.has_tag_name("gs"))
                        .filter_map(|stop| {
                            Some((number(Some(stop), "pos")? / 1000.0, self.color(Some(stop))?))
                        })
                        .collect()
                })
                .unwrap_or_default();
            stops.sort_by(|a, b| a.0.total_cmp(&b.0));
            if stops.is_empty() {
                return None;
            }
            let angle = number(child(gradient, "lin"), "ang").unwrap_or(0.0) / 60000.0 + 90.0;
            let stops = stops
                .iter()
                .map(|(position, color)| format!("{color} {position:.1}%"))
                .collect::<Vec<_>>()
                .join(",");
            return Some(format!("linear-gradient({angle}deg,{stops})"));
        }
        if let Some(blip) = child(properties, "blipFill").and_then(|fill| child(fill, "blip")) {
            let target = attribute(blip, "embed").and_then(|id| part.rels.get(id))?;
            return Some(format!(
                "center/cover no-repeat url(\"{}\")",
                images(target)?
            ));
        }
        None
    }

    fn placeholder<'b, 'input>(doc: &'b Document<'input>, ph: Node) -> Option<Node<'b, 'input>> {
        let kind = attribute(ph, "type").unwrap_or("body");
        let index = attribute(ph, "idx");
        let shapes = || {
            doc.descendants()
                .filter(|node| node.has_tag_name("sp"))
                .filter_map(|shape| Some((shape, path(shape, &["nvSpPr", "nvPr", "ph"])?)))
        };
        let by_index = index.and_then(|index| {
            shapes()
                .find(|(_, other)| attribute(*other, "idx") == Some(index))
                .map(|(shape, _)| shape)
        });
        by_index.or_else(|| {
            shapes()
                .find(|(_, other)| attribute(*other, "type").unwrap_or("body") == kind)
                .map(|(shape, _)| shape)
        })
    }

    fn chain<'b>(&'b self, shape: Node<'b, 'b>) -> Vec<Node<'b, 'b>> {
        let mut chain = vec![shape];
        let Some(ph) = path(shape, &["nvSpPr", "nvPr", "ph"]) else {
            return chain;
        };
        for part in [&self.layout, &self.master].into_iter().flatten() {
            if let Some(inherited) = Self::placeholder(part.doc, ph) {
                chain.push(inherited);
            }
        }
        chain
    }

    pub fn render(&self, images: &mut dyn FnMut(&str) -> Option<String>) -> String {
        let scale = self.scale();
        let height = self.size.1 * scale;
        let background = [
            Some(&self.slide),
            self.layout.as_ref(),
            self.master.as_ref(),
        ]
        .into_iter()
        .flatten()
        .find_map(|part| {
            let background = part
                .doc
                .descendants()
                .find(|node| node.has_tag_name("bg"))?;
            match child(background, "bgPr") {
                Some(properties) => self.fill(Some(properties), part, images),
                None => self.color(child(background, "bgRef")),
            }
        })
        .unwrap_or_else(|| "#FFFFFF".to_string());
        let mut html = format!(
            "<div style=\"position:relative;overflow:hidden;width:{}px;height:{height:.0}px;background:{background};font-family:'{}',Arial,sans-serif\">",
            self.width,
            escape(&self.theme.minor)
        );
        let map = Map {
            sx: scale,
            tx: 0.0,
            sy: scale,
            ty: 0.0,
        };
        let hidden = |part: &Part| part.doc.root_element().attribute("showMasterSp") == Some("0");
        let master_shapes = !hidden(&self.slide) && !self.layout.as_ref().is_some_and(hidden);
        if master_shapes && let Some(master) = &self.master {
            self.tree(master, map, false, images, &mut html);
        }
        if !hidden(&self.slide)
            && let Some(layout) = &self.layout
        {
            self.tree(layout, map, false, images, &mut html);
        }
        self.tree(&self.slide, map, true, images, &mut html);
        html.push_str("</div>");
        html
    }

    fn tree(
        &self,
        part: &Part,
        map: Map,
        placeholders: bool,
        images: &mut dyn FnMut(&str) -> Option<String>,
        html: &mut String,
    ) {
        let Some(tree) = part
            .doc
            .descendants()
            .find(|node| node.has_tag_name("spTree"))
        else {
            return;
        };
        self.children(tree, part, map, placeholders, images, html);
    }

    fn children(
        &self,
        parent: Node,
        part: &Part,
        map: Map,
        placeholders: bool,
        images: &mut dyn FnMut(&str) -> Option<String>,
        html: &mut String,
    ) {
        for node in parent.children().filter(Node::is_element) {
            match node.tag_name().name() {
                "grpSp" => {
                    let transform = path(node, &["grpSpPr", "xfrm"]);
                    let offset = transform.and_then(|xfrm| child(xfrm, "off"));
                    let extent = transform.and_then(|xfrm| child(xfrm, "ext"));
                    let child_offset = transform.and_then(|xfrm| child(xfrm, "chOff"));
                    let child_extent = transform.and_then(|xfrm| child(xfrm, "chExt"));
                    let ratio = |extent: Option<f64>, child: Option<f64>| match (extent, child) {
                        (Some(extent), Some(child)) if child != 0.0 => extent / child,
                        _ => 1.0,
                    };
                    let kx = ratio(number(extent, "cx"), number(child_extent, "cx"));
                    let ky = ratio(number(extent, "cy"), number(child_extent, "cy"));
                    let inner = Map {
                        sx: map.sx * kx,
                        tx: map.x(number(offset, "x").unwrap_or(0.0)
                            - number(child_offset, "x").unwrap_or(0.0) * kx),
                        sy: map.sy * ky,
                        ty: map.y(number(offset, "y").unwrap_or(0.0)
                            - number(child_offset, "y").unwrap_or(0.0) * ky),
                    };
                    self.children(node, part, inner, placeholders, images, html);
                }
                "sp" | "pic" | "graphicFrame" | "cxnSp" => {
                    let ph = node.descendants().find(|child| child.has_tag_name("ph"));
                    if ph.is_some() && !placeholders {
                        continue;
                    }
                    if ph
                        .and_then(|ph| attribute(ph, "type"))
                        .is_some_and(|kind| matches!(kind, "sldNum" | "dt" | "ftr"))
                    {
                        continue;
                    }
                    self.shape(node, part, map, images, html);
                }
                _ => {}
            }
        }
    }

    fn shape(
        &self,
        node: Node,
        part: &Part,
        map: Map,
        images: &mut dyn FnMut(&str) -> Option<String>,
        html: &mut String,
    ) {
        let chain = match node.has_tag_name("sp") {
            true => self.chain(node),
            false => vec![node],
        };
        let transform = chain.iter().find_map(|shape| {
            shape
                .children()
                .find(|child| {
                    child.has_tag_name("spPr")
                        || child.has_tag_name("xfrm")
                        || child.has_tag_name("grpSpPr")
                })
                .and_then(|properties| match properties.has_tag_name("xfrm") {
                    true => Some(properties),
                    false => child(properties, "xfrm"),
                })
        });
        let Some(transform) = transform else { return };
        let offset = child(transform, "off");
        let extent = child(transform, "ext");
        let left = map.x(number(offset, "x").unwrap_or(0.0));
        let top = map.y(number(offset, "y").unwrap_or(0.0));
        let width = number(extent, "cx").unwrap_or(0.0) * map.sx;
        let height = number(extent, "cy").unwrap_or(0.0) * map.sy;
        let rotation = number(Some(transform), "rot").unwrap_or(0.0) / 60000.0;
        let flip = match (attribute(transform, "flipH"), attribute(transform, "flipV")) {
            (Some("1"), Some("1")) => " scale(-1,-1)",
            (Some("1"), _) => " scale(-1,1)",
            (_, Some("1")) => " scale(1,-1)",
            _ => "",
        };
        let mut style = format!(
            "position:absolute;left:{left:.1}px;top:{top:.1}px;width:{width:.1}px;height:{height:.1}px;box-sizing:border-box;transform:rotate({rotation}deg){flip};"
        );
        let properties = child(node, "spPr");
        let geometry = properties
            .and_then(|properties| child(properties, "prstGeom"))
            .and_then(|geometry| attribute(geometry, "prst"));
        match geometry {
            Some("ellipse") => style.push_str("border-radius:50%;"),
            Some("roundRect") => {
                let adjust = properties
                    .and_then(|properties| path(properties, &["prstGeom", "avLst", "gd"]))
                    .and_then(|guide| attribute(guide, "fmla"))
                    .and_then(|formula| formula.strip_prefix("val "))
                    .and_then(|value| value.parse::<f64>().ok())
                    .unwrap_or(16667.0);
                let _ = write!(
                    style,
                    "border-radius:{:.1}px;",
                    width.min(height) * adjust / 100000.0
                );
            }
            _ => {}
        }
        if node.has_tag_name("pic") {
            let target = node
                .descendants()
                .find(|child| child.has_tag_name("blip"))
                .and_then(|blip| attribute(blip, "embed"))
                .and_then(|id| part.rels.get(id));
            if let Some(source) = target.and_then(|target| images(target)) {
                let _ = write!(
                    html,
                    "<img src=\"{source}\" style=\"{style}object-fit:fill;overflow:hidden\" />"
                );
            }
            return;
        }
        let style_fill = path(node, &["style", "fillRef"])
            .filter(|reference| number(Some(*reference), "idx").unwrap_or(0.0) > 0.0)
            .and_then(|reference| self.color(Some(reference)));
        let has_fill = properties.is_some_and(|properties| {
            ["noFill", "solidFill", "gradFill", "blipFill"]
                .iter()
                .any(|name| child(properties, name).is_some())
        });
        let fill = match has_fill {
            true => self.fill(properties, part, images),
            false => style_fill,
        };
        if let Some(fill) = fill {
            let _ = write!(style, "background:{fill};");
        }
        if let Some(line) = properties.and_then(|properties| child(properties, "ln"))
            && child(line, "noFill").is_none()
            && let Some(color) = self.color(child(line, "solidFill"))
        {
            let weight = (number(Some(line), "w").unwrap_or(9525.0) * map.sx).max(1.0);
            match node.has_tag_name("cxnSp") {
                true => {
                    let _ = write!(style, "border-top:{weight:.1}px solid {color};height:0;");
                }
                false => {
                    let _ = write!(style, "border:{weight:.1}px solid {color};");
                }
            }
        }
        if let Some(table) = node.descendants().find(|child| child.has_tag_name("tbl")) {
            let _ = write!(
                html,
                "<table style=\"{style}border-collapse:collapse;table-layout:fixed\">"
            );
            for row in table.children().filter(|child| child.has_tag_name("tr")) {
                html.push_str("<tr>");
                for cell in row.children().filter(|child| child.has_tag_name("tc")) {
                    let fill = self
                        .fill(child(cell, "tcPr"), part, images)
                        .unwrap_or_else(|| "transparent".to_string());
                    let _ = write!(
                        html,
                        "<td style=\"background:{fill};padding:{:.1}px;vertical-align:top;border:1px solid rgba(0,0,0,0.15)\">",
                        91440.0 * map.sx
                    );
                    if let Some(body) = child(cell, "txBody") {
                        self.paragraphs(body, &[], false, map.sx, html);
                    }
                    html.push_str("</td>");
                }
                html.push_str("</tr>");
            }
            html.push_str("</table>");
            return;
        }
        let Some(body) = child(node, "txBody") else {
            let _ = write!(html, "<div style=\"{style}\"></div>");
            return;
        };
        let bodies: Vec<Node> = chain
            .iter()
            .filter_map(|shape| path(*shape, &["txBody", "bodyPr"]))
            .collect();
        let body_attribute = |name: &str| bodies.iter().find_map(|body| attribute(*body, name));
        let inset = |name: &str, fallback: f64| {
            body_attribute(name)
                .and_then(|value| value.parse::<f64>().ok())
                .unwrap_or(fallback)
                * map.sx
        };
        let justify = match body_attribute("anchor") {
            Some("ctr") => "center",
            Some("b") => "flex-end",
            _ => "flex-start",
        };
        let _ = write!(
            style,
            "display:flex;flex-direction:column;justify-content:{justify};padding:{:.1}px {:.1}px {:.1}px {:.1}px;",
            inset("tIns", 45720.0),
            inset("rIns", 91440.0),
            inset("bIns", 45720.0),
            inset("lIns", 91440.0)
        );
        if body_attribute("vert").is_some_and(|vert| vert.starts_with("vert")) {
            style.push_str("writing-mode:vertical-rl;");
        }
        let _ = write!(html, "<div style=\"{style}\">");
        let title = path(node, &["nvSpPr", "nvPr", "ph"])
            .and_then(|ph| attribute(ph, "type"))
            .is_some_and(|kind| matches!(kind, "title" | "ctrTitle"));
        let font_scale = bodies
            .iter()
            .find_map(|body| child(*body, "normAutofit"))
            .and_then(|fit| number(Some(fit), "fontScale"))
            .map_or(1.0, |scale| scale / 100000.0);
        self.paragraphs(body, &chain, title, map.sx * font_scale, html);
        html.push_str("</div>");
    }

    fn paragraphs(&self, body: Node, chain: &[Node], title: bool, scale: f64, html: &mut String) {
        let placeholder = chain
            .first()
            .and_then(|shape| path(*shape, &["nvSpPr", "nvPr", "ph"]));
        let styles = self.master.as_ref().and_then(|master| {
            master
                .doc
                .descendants()
                .find(|node| node.has_tag_name("txStyles"))
        });
        let master_style = styles.and_then(|styles| {
            let name = match (title, placeholder.is_some()) {
                (true, _) => "titleStyle",
                (false, true) => "bodyStyle",
                (false, false) => "otherStyle",
            };
            child(styles, name)
        });
        for paragraph in body.children().filter(|child| child.has_tag_name("p")) {
            let properties = child(paragraph, "pPr");
            let level = number(properties, "lvl").unwrap_or(0.0) as usize + 1;
            let level_name = format!("lvl{level}pPr");
            let mut levels: Vec<Node> = properties.into_iter().collect();
            levels.extend(
                chain
                    .iter()
                    .filter_map(|shape| path(*shape, &["txBody", "lstStyle", level_name.as_str()])),
            );
            levels.extend(master_style.and_then(|style| child(style, &level_name)));
            let level_value = |name: &str| levels.iter().find_map(|level| attribute(*level, name));
            let align = match level_value("algn") {
                Some("ctr") => "center",
                Some("r") => "right",
                Some("just") => "justify",
                _ => "left",
            };
            let defaults: Vec<Node> = levels
                .iter()
                .filter_map(|level| child(*level, "defRPr"))
                .collect();
            let line = levels.iter().find_map(|level| {
                path(*level, &["lnSpc", "spcPct"]).and_then(|spacing| number(Some(spacing), "val"))
            });
            let before = levels.iter().find_map(|level| {
                path(*level, &["spcBef", "spcPts"]).and_then(|spacing| number(Some(spacing), "val"))
            });
            let bullet = levels.iter().find_map(|level| {
                if child(*level, "buNone").is_some() {
                    return Some(None);
                }
                child(*level, "buChar").map(|bullet| attribute(bullet, "char").map(str::to_string))
            });
            let margin = level_value("marL")
                .and_then(|value| value.parse::<f64>().ok())
                .unwrap_or(0.0)
                * scale;
            let _ = write!(
                html,
                "<p style=\"margin:{:.1}px 0 0 0;padding-left:{margin:.1}px;text-align:{align};line-height:{:.2};white-space:pre-wrap;overflow-wrap:break-word\">",
                before.unwrap_or(0.0) / 100.0 * EMU_PER_PT * scale,
                line.map_or(1.1, |line| line / 100000.0 * 1.1)
            );
            let runs: Vec<Node> = paragraph
                .children()
                .filter(|child| {
                    child.has_tag_name("r") || child.has_tag_name("fld") || child.has_tag_name("br")
                })
                .collect();
            let mut first = true;
            let size_of = |properties: Option<Node>| {
                properties
                    .into_iter()
                    .chain(defaults.iter().copied())
                    .find_map(|properties| number(Some(properties), "sz"))
                    .unwrap_or(1800.0)
            };
            if runs.is_empty() {
                let size = size_of(child(paragraph, "endParaRPr")) / 100.0 * EMU_PER_PT * scale;
                let _ = write!(html, "<span style=\"font-size:{size:.1}px\">&#8203;</span>");
            }
            for run in runs {
                if run.has_tag_name("br") {
                    html.push_str("<br />");
                    continue;
                }
                let properties = child(run, "rPr");
                let all: Vec<Node> = properties
                    .into_iter()
                    .chain(defaults.iter().copied())
                    .collect();
                let size = size_of(properties) / 100.0 * EMU_PER_PT * scale;
                let bold = all
                    .iter()
                    .find_map(|node| attribute(*node, "b"))
                    .is_some_and(|value| value == "1" || value == "true");
                let italic = all
                    .iter()
                    .find_map(|node| attribute(*node, "i"))
                    .is_some_and(|value| value == "1" || value == "true");
                let underline = all
                    .iter()
                    .find_map(|node| attribute(*node, "u"))
                    .is_some_and(|value| value != "none");
                let color = all
                    .iter()
                    .find_map(|node| self.color(child(*node, "solidFill")))
                    .or_else(|| self.theme.colors.get("dk1").cloned())
                    .unwrap_or_else(|| "#000000".to_string());
                let face = all
                    .iter()
                    .find_map(|node| {
                        child(*node, "latin").and_then(|latin| attribute(latin, "typeface"))
                    })
                    .map(|face| match face {
                        "+mj-lt" => self.theme.major.as_str(),
                        "+mn-lt" => self.theme.minor.as_str(),
                        face => face,
                    })
                    .unwrap_or(match title {
                        true => self.theme.major.as_str(),
                        false => self.theme.minor.as_str(),
                    });
                let text: String = run
                    .descendants()
                    .filter(|node| node.has_tag_name("t"))
                    .filter_map(|node| node.text())
                    .collect();
                let mut prefix = String::new();
                if first && let Some(Some(bullet)) = &bullet {
                    prefix = format!("{bullet} ");
                }
                first = false;
                let _ = write!(
                    html,
                    "<span style=\"font-size:{size:.1}px;color:{color};font-family:'{}',Arial,sans-serif;font-weight:{};font-style:{};text-decoration:{}\">{}{}</span>",
                    escape(face),
                    if bold { 700 } else { 400 },
                    if italic { "italic" } else { "normal" },
                    if underline { "underline" } else { "none" },
                    escape(&prefix),
                    escape(&text)
                );
            }
            html.push_str("</p>");
        }
    }
}

pub fn data_url(target: &str, bytes: &[u8]) -> Option<String> {
    let kind = match target.rsplit('.').next()?.to_ascii_lowercase().as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        _ => return None,
    };
    Some(format!(
        "data:{kind};base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    ))
}
