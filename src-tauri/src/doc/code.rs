use std::collections::HashMap;

use anyhow::Result;
use serde::{Deserialize, Serialize};
use serde_json::{Map as JsonMap, Value};
use yrs::{ReadTxn, Transact};

use super::{Document, VOID_TAGS, escape, resolve};

#[derive(Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Format {
    Html,
    React,
    Vue,
}

#[derive(Serialize)]
pub struct File {
    pub path: String,
    pub content: String,
}

const JSX_ATTRS: [(&str, &str); 14] = [
    ("class", "className"),
    ("for", "htmlFor"),
    ("tabindex", "tabIndex"),
    ("readonly", "readOnly"),
    ("maxlength", "maxLength"),
    ("minlength", "minLength"),
    ("colspan", "colSpan"),
    ("rowspan", "rowSpan"),
    ("autocomplete", "autoComplete"),
    ("autofocus", "autoFocus"),
    ("crossorigin", "crossOrigin"),
    ("srcset", "srcSet"),
    ("enterkeyhint", "enterKeyHint"),
    ("contenteditable", "contentEditable"),
];

const SHADERS: [&str; 20] = [
    "mesh-gradient",
    "static-mesh-gradient",
    "static-radial-gradient",
    "grain-gradient",
    "smoke-ring",
    "neuro-noise",
    "dot-orbit",
    "dot-grid",
    "simplex-noise",
    "metaballs",
    "perlin-noise",
    "voronoi",
    "waves",
    "warp",
    "god-rays",
    "spiral",
    "swirl",
    "dithering",
    "pulsing-border",
    "color-panels",
];

fn pascal(name: &str) -> String {
    let words: String = name
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|word| !word.is_empty())
        .map(|word| {
            let mut chars = word.chars();
            chars
                .next()
                .map(|first| first.to_ascii_uppercase().to_string() + chars.as_str())
                .unwrap_or_default()
        })
        .collect();
    match words.chars().next() {
        Some(first) if first.is_ascii_alphabetic() => words,
        Some(_) => format!("Screen{words}"),
        None => "Screen".to_string(),
    }
}

fn camel(name: &str) -> String {
    let mut out = String::new();
    let mut upper = false;
    for c in name.chars() {
        match (c, upper) {
            ('-', _) => upper = true,
            (c, true) => {
                out.push(c.to_ascii_uppercase());
                upper = false;
            }
            (c, false) => out.push(c),
        }
    }
    out
}

fn jsx_string(value: &str) -> String {
    match value.contains(['"', '{', '}', '\\']) {
        true => format!("{{{}}}", Value::String(value.to_string())),
        false => format!("\"{value}\""),
    }
}

struct Writer<'a, T: ReadTxn> {
    document: &'a Document,
    txn: &'a T,
    format: Format,
    split: bool,
    names: HashMap<String, String>,
    used: Vec<String>,
    root_class: Option<(String, String)>,
    shaders: Vec<String>,
}

impl<T: ReadTxn> Writer<'_, T> {
    fn name(&mut self, component: &str) -> String {
        if let Some(name) = self.names.get(component) {
            return name.clone();
        }
        let base = pascal(
            &self
                .document
                .node(self.txn, component)
                .and_then(|map| Document::string(&map, self.txn, "name"))
                .unwrap_or_default(),
        );
        let name = (1..)
            .map(|n| match n {
                1 => base.clone(),
                n => format!("{base}{n}"),
            })
            .find(|name| !self.names.values().any(|taken| taken == name))
            .unwrap_or(base);
        self.names.insert(component.to_string(), name.clone());
        name
    }

    fn node(
        &mut self,
        id: &str,
        depth: usize,
        overrides: Option<&JsonMap<String, Value>>,
        out: &mut String,
    ) {
        let Some(map) = self.document.node(self.txn, id).filter(|_| depth < 64) else {
            return;
        };
        let indent = "  ".repeat(depth);
        let tag = Document::string(&map, self.txn, "tag").unwrap_or_else(|| "div".to_string());
        if tag == "instance" {
            let component = Document::string(&map, self.txn, "component").unwrap_or_default();
            let own = Document::object(&map, self.txn, "overrides");
            let values = Document::object(&map, self.txn, "props");
            if self.split && own.is_empty() && values.is_empty() && self.format != Format::Html {
                let name = self.name(&component);
                if !self.used.contains(&component) {
                    self.used.push(component);
                }
                out.push_str(&format!("{indent}<{name} />\n"));
            } else {
                let definition = self
                    .document
                    .node(self.txn, &component)
                    .map(|root| Document::object(&root, self.txn, "props"))
                    .unwrap_or_default();
                let resolved = resolve(&component, &definition, &values, &own);
                self.node(&component, depth, Some(&resolved), out);
            }
            return;
        }
        let definition = Document::object(&map, self.txn, "props");
        if overrides.is_none() && !definition.is_empty() {
            let resolved = resolve(id, &definition, &JsonMap::new(), &JsonMap::new());
            self.node(id, depth, Some(&resolved), out);
            return;
        }
        let patch = overrides
            .and_then(|overrides| overrides.get(id))
            .and_then(Value::as_object);
        if patch.and_then(|patch| patch.get("hidden")) == Some(&Value::Bool(true)) {
            return;
        }
        let field = |key: &str| {
            patch
                .and_then(|patch| patch.get(key))
                .and_then(Value::as_str)
                .map(str::to_string)
                .or_else(|| Document::string(&map, self.txn, key))
        };
        let mut class = field("class").unwrap_or_default();
        if let Some((root, extra)) = &self.root_class
            && root == id
            && self.format != Format::Html
        {
            class = format!("{extra} {class}").trim().to_string();
        }
        let text = field("text");
        let mut attrs = Document::object(&map, self.txn, "attrs");
        if super::hidden_attr(&attrs) {
            return;
        }
        if let Some(extra) = patch
            .and_then(|patch| patch.get("attrs"))
            .and_then(Value::as_object)
        {
            attrs.extend(extra.clone());
        }
        let style = Document::object(&map, self.txn, "style");
        let jsx = self.format == Format::React;
        let shader = attrs
            .get("data-shader")
            .and_then(Value::as_str)
            .filter(|name| SHADERS.contains(name))
            .map(pascal);
        if let Some(name) = &shader
            && !self.shaders.contains(name)
        {
            self.shaders.push(name.clone());
        }
        let shader = shader.filter(|_| jsx).map(|name| {
            let props = attrs
                .get("data-shader-props")
                .and_then(Value::as_str)
                .and_then(|json| serde_json::from_str::<JsonMap<String, Value>>(json).ok())
                .unwrap_or_default();
            let props: String = props
                .iter()
                .map(|(key, value)| match value {
                    Value::String(text) => format!(" {key}={}", jsx_string(text)),
                    other => format!(" {key}={{{other}}}"),
                })
                .collect();
            format!(
                "{indent}  <{name} className=\"pointer-events-none absolute inset-0 -z-10 rounded-[inherit]\"{props} />\n"
            )
        });
        if shader.is_some() {
            attrs.remove("data-shader");
            attrs.remove("data-shader-props");
            let positioned = class
                .split_whitespace()
                .any(|name| ["relative", "absolute", "fixed", "sticky"].contains(&name));
            class = format!(
                "{class} isolate{}",
                if positioned { "" } else { " relative" }
            )
            .trim()
            .to_string();
        }
        out.push_str(&format!("{indent}<{tag}"));
        if !class.is_empty() {
            match jsx {
                true => out.push_str(&format!(" className={}", jsx_string(&class))),
                false => out.push_str(&format!(" class=\"{}\"", escape(&class))),
            }
        }
        if !style.is_empty() {
            let value = |value: &Value| {
                value
                    .as_str()
                    .map(str::to_string)
                    .unwrap_or_else(|| value.to_string())
            };
            match jsx {
                true => {
                    let entries: Vec<String> = style
                        .iter()
                        .map(|(key, item)| {
                            format!("{}: {}", camel(key), Value::String(value(item)))
                        })
                        .collect();
                    out.push_str(&format!(" style={{{{ {} }}}}", entries.join(", ")));
                }
                false => {
                    let css: Vec<String> = style
                        .iter()
                        .map(|(key, item)| format!("{key}: {}", value(item)))
                        .collect();
                    out.push_str(&format!(" style=\"{}\"", escape(&css.join("; "))));
                }
            }
        }
        for (key, value) in &attrs {
            let lower = key.to_ascii_lowercase();
            if lower.starts_with("on") || lower == "data-link" || lower == "data-locked" {
                continue;
            }
            let key = match jsx {
                true => JSX_ATTRS
                    .iter()
                    .find(|(html, _)| *html == lower)
                    .map(|(_, react)| react.to_string())
                    .unwrap_or_else(|| {
                        match lower.starts_with("data-") || lower.starts_with("aria-") {
                            true => key.clone(),
                            false => camel(key),
                        }
                    }),
                false => key.clone(),
            };
            match (value, jsx) {
                (Value::Bool(true), _) => out.push_str(&format!(" {key}")),
                (Value::Bool(false) | Value::Null, _) => {}
                (Value::String(value), true) => {
                    out.push_str(&format!(" {key}={}", jsx_string(value)))
                }
                (Value::String(value), false) => {
                    out.push_str(&format!(" {key}=\"{}\"", escape(value)))
                }
                (other, true) => {
                    out.push_str(&format!(" {key}={}", jsx_string(&other.to_string())))
                }
                (other, false) => {
                    out.push_str(&format!(" {key}=\"{}\"", escape(&other.to_string())))
                }
            }
        }
        if VOID_TAGS.contains(&tag.as_str()) {
            out.push_str(" />\n");
            return;
        }
        let text = text.map(|text| match jsx && text.contains(['{', '}', '<', '>']) {
            true => format!("{{{}}}", Value::String(text)),
            false => escape(&text),
        });
        let children = Document::children(&map, self.txn);
        match (&text, children.is_empty() && shader.is_none()) {
            (Some(text), true) => out.push_str(&format!(">{text}</{tag}>\n")),
            (None, true) => out.push_str(&format!("></{tag}>\n")),
            _ => {
                out.push_str(">\n");
                if let Some(shader) = &shader {
                    out.push_str(shader);
                }
                if let Some(text) = &text {
                    out.push_str(&format!("{indent}  {text}\n"));
                }
                for child in children {
                    self.node(&child, depth + 1, overrides, out);
                }
                out.push_str(&format!("{indent}</{tag}>\n"));
            }
        }
    }

    fn file(&mut self, id: &str, name: &str) -> File {
        let mut markup = String::new();
        let first = self.used.len();
        let shaders = std::mem::take(&mut self.shaders);
        self.node(id, 2, None, &mut markup);
        let used_shaders = std::mem::replace(&mut self.shaders, shaders);
        for name in &used_shaders {
            if !self.shaders.contains(name) {
                self.shaders.push(name.clone());
            }
        }
        let imports: Vec<String> = self.used[first..]
            .iter()
            .map(|component| self.names[component].clone())
            .collect();
        match self.format {
            Format::React => {
                let mut imports: String = imports
                    .iter()
                    .map(|name| format!("import {{ {name} }} from \"./{name}\";\n"))
                    .collect();
                if !used_shaders.is_empty() {
                    imports = format!(
                        "import {{ {} }} from \"@paper-design/shaders-react\";\n{imports}",
                        used_shaders.join(", ")
                    );
                }
                let gap = if imports.is_empty() { "" } else { "\n" };
                File {
                    path: format!("{name}.tsx"),
                    content: format!(
                        "{imports}{gap}export function {name}() {{\n  return (\n{}  );\n}}\n",
                        markup
                    ),
                }
            }
            Format::Vue => {
                let mut lines: String = imports
                    .iter()
                    .map(|name| format!("import {name} from \"./{name}.vue\";\n"))
                    .collect();
                if !used_shaders.is_empty() {
                    lines = format!("import \"./shaders.js\";\n{lines}");
                }
                let script = match lines.is_empty() {
                    true => String::new(),
                    false => format!("<script setup lang=\"ts\">\n{lines}</script>\n\n"),
                };
                let markup: String = markup
                    .lines()
                    .map(|line| format!("{}\n", line.strip_prefix("  ").unwrap_or(line)))
                    .collect();
                File {
                    path: format!("{name}.vue"),
                    content: format!("{script}<template>\n{markup}</template>\n"),
                }
            }
            Format::Html => File {
                path: format!("{name}.html"),
                content: markup,
            },
        }
    }
}

impl Document {
    pub fn code(&self, root: &str, format: Format, split: bool) -> Result<Vec<File>> {
        let txn = self.doc.transact();
        self.require(&txn, root)?;
        let theme = self.theme(&txn);
        let mut writer = Writer {
            document: self,
            txn: &txn,
            format,
            split,
            names: HashMap::new(),
            used: Vec::new(),
            root_class: Some(self.root_class(&txn, root))
                .filter(|class| !class.is_empty())
                .map(|class| (root.to_string(), class)),
            shaders: Vec::new(),
        };
        let name = writer.name(root);
        let mut files = vec![writer.file(root, &name)];
        let mut done = 0;
        while done < writer.used.len() {
            let component = writer.used[done].clone();
            let name = writer.name(&component);
            files.push(writer.file(&component, &name));
            done += 1;
        }
        if format == Format::Html {
            let body: String = files[0]
                .content
                .lines()
                .map(|line| format!("{}\n", line.strip_prefix("  ").unwrap_or(line)))
                .collect();
            let title = escape(
                &Document::string(&self.require(&txn, root)?, &txn, "name").unwrap_or_default(),
            );
            files[0].content = format!(
                "<!doctype html>\n<html lang=\"en\"{}>\n<head>\n  <meta charset=\"utf-8\" />\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />\n  <title>{title}</title>\n  <script src=\"https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4\"></script>{}\n  <style type=\"text/tailwindcss\">\n    {theme}\n  </style>\n</head>\n<body>\n{body}{}</body>\n</html>\n",
                match self.root_class(&txn, root) {
                    class if class.is_empty() => String::new(),
                    class => format!(" class=\"{class}\""),
                },
                match !writer.shaders.is_empty() && split {
                    true => "\n  <script src=\"shaders.js\" defer></script>",
                    false => "",
                },
                match !writer.shaders.is_empty() && !split {
                    true => format!(
                        "<script>\n{}\n</script>\n",
                        crate::preview::SHADERS.replace("</script", "<\\/script")
                    ),
                    false => String::new(),
                }
            );
        }
        if !writer.shaders.is_empty() && split && format != Format::React {
            files.push(File {
                path: "shaders.js".to_string(),
                content: crate::preview::SHADERS.to_string(),
            });
        }
        if split && format != Format::Html {
            files.push(File {
                path: "theme.css".to_string(),
                content: match theme.contains("@import \"tailwindcss\"") {
                    true => format!("{theme}\n"),
                    false => format!("@import \"tailwindcss\";\n\n{theme}\n"),
                },
            });
        }
        Ok(files)
    }
}
