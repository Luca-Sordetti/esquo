use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::PathBuf;
use std::sync::OnceLock;

use anyhow::Result;
use tauri::{AppHandle, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

use crate::Paths;
use crate::doc::store::Project;
use crate::doc::store::Projects;

pub const TAILWIND: &str =
    include_str!("../../node_modules/@tailwindcss/browser/dist/index.global.js");

pub const SHADERS: &str = include_str!("shaders.js");

const SEQUENCE: &str = r#"if (sequence.slide) {
	const fit = () => document.documentElement.style.setProperty("--fit", Math.min(innerWidth / sequence.width, innerHeight / sequence.height));
	fit();
	addEventListener("resize", fit);
}
document.addEventListener("keydown", (event) => {
	if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.target.closest?.("input, textarea, select, [contenteditable]")) return;
	const forward = ["ArrowRight", ...(sequence.slide ? ["ArrowDown", "PageDown", " "] : [])];
	const backward = ["ArrowLeft", ...(sequence.slide ? ["ArrowUp", "PageUp"] : [])];
	let target = null;
	if (forward.includes(event.key)) target = sequence.next;
	if (backward.includes(event.key)) target = sequence.previous;
	if (!target) return;
	event.preventDefault();
	location.href = target;
});"#;

const LINKS: &str = r#"for (const link of document.querySelectorAll("a[data-link]")) if (link.dataset.link !== "back") link.setAttribute("href", link.dataset.link);
document.addEventListener("click", (event) => {
	const target = event.target.closest("[data-link]");
	if (!target || (target.tagName === "A" && (event.metaKey || event.ctrlKey || event.shiftKey))) return;
	event.preventDefault();
	if (target.dataset.link === "back") history.back();
	else location.href = target.dataset.link;
});
document.addEventListener("submit", (event) => event.preventDefault());
document.addEventListener("click", (event) => {
	const summary = event.target.closest("summary");
	const details = summary?.parentElement;
	if (!details || details.tagName !== "DETAILS" || details.dataset.animating || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
	event.preventDefault();
	const closing = details.open;
	const start = details.offsetHeight;
	details.open = !closing;
	const end = details.offsetHeight;
	if (closing) details.open = true;
	details.dataset.animating = "true";
	details.style.overflow = "hidden";
	details.animate({ height: [`${start}px`, `${end}px`] }, { duration: 250, easing: "cubic-bezier(0.2, 0, 0, 1)" }).onfinish = () => {
		if (closing) details.open = false;
		details.style.overflow = "";
		delete details.dataset.animating;
	};
});
const carousel = (track) => {
	const items = [...track.children];
	const start = items[0]?.offsetLeft ?? 0;
	let active = 0;
	items.forEach((item, index) => {
		if (Math.abs(item.offsetLeft - start - track.scrollLeft) < Math.abs(items[active].offsetLeft - start - track.scrollLeft)) active = index;
	});
	const dots = [...(track.closest("[data-carousel]")?.querySelectorAll("[data-carousel-dot]") ?? [])];
	dots.forEach((dot, index) => (index === active ? dot.setAttribute("aria-current", "true") : dot.removeAttribute("aria-current")));
	return { items, start, active };
};
for (const track of document.querySelectorAll("[data-carousel-track]")) carousel(track);
document.addEventListener("scroll", (event) => event.target.matches?.("[data-carousel-track]") && carousel(event.target), true);
const closeMenus = (except) => {
	for (const menu of document.querySelectorAll("[data-menu][data-open]")) {
		if (menu === except || menu.contains(except)) continue;
		menu.removeAttribute("data-open");
		menu.querySelector("[data-menu-content]")?.setAttribute("hidden", "");
		menu.querySelector("[data-menu-trigger]")?.setAttribute("aria-expanded", "false");
	}
};
document.addEventListener("keydown", (event) => event.key === "Escape" && closeMenus(null));
document.addEventListener("click", (event) => {
	const control = event.target.closest("[data-carousel-prev], [data-carousel-next], [data-carousel-dot]");
	const track = control?.closest("[data-carousel]")?.querySelector("[data-carousel-track]");
	if (control && track) {
		event.preventDefault();
		const { items, start, active } = carousel(track);
		const dots = [...control.closest("[data-carousel]").querySelectorAll("[data-carousel-dot]")];
		let target = dots.indexOf(control);
		if (control.hasAttribute("data-carousel-next")) target = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2 ? 0 : active + 1;
		if (control.hasAttribute("data-carousel-prev")) target = track.scrollLeft <= 2 ? items.length - 1 : active - 1;
		const item = items[Math.max(0, Math.min(items.length - 1, target))];
		if (item) track.scrollTo({ left: item.offsetLeft - start, behavior: "smooth" });
	}
	const tab = event.target.closest("[data-tab]");
	const tabs = tab?.closest("[data-tabs]");
	if (tab && tabs) {
		const own = (selector) => [...tabs.querySelectorAll(selector)].filter((element) => element.closest("[data-tabs]") === tabs);
		const index = own("[data-tab]").indexOf(tab);
		own("[data-tab]").forEach((item, position) => item.setAttribute("aria-selected", String(position === index)));
		own("[data-tab-panel]").forEach((panel, position) => (panel.hidden = position !== index));
	}
	const trigger = event.target.closest("[data-menu-trigger]");
	const menu = trigger?.closest("[data-menu]");
	if (menu) {
		event.preventDefault();
		const open = !menu.hasAttribute("data-open");
		closeMenus(menu);
		menu.toggleAttribute("data-open", open);
		menu.querySelector("[data-menu-content]")?.toggleAttribute("hidden", !open);
		trigger.setAttribute("aria-expanded", String(open));
	} else {
		closeMenus(event.target.closest("[data-menu-content]") && !event.target.closest("a, button") ? event.target : null);
	}
	const opener = event.target.closest("[data-dialog-open]");
	if (opener) document.querySelector(`dialog[data-dialog="${CSS.escape(opener.dataset.dialogOpen)}"]`)?.showModal();
	const dialog = event.target.closest("dialog");
	if (dialog && (event.target === dialog || event.target.closest("[data-dialog-close]"))) dialog.close();
});
if (window.top === window) {
	const back = document.createElement("a");
	back.href = "index";
	back.textContent = "All frames";
	back.setAttribute("style", "position:fixed;left:16px;bottom:16px;z-index:2147483647;padding:8px 14px;border-radius:999px;background:rgba(24,24,27,.85);color:#fff;font:500 13px/1.2 system-ui,-apple-system,sans-serif;text-decoration:none;box-shadow:0 4px 16px rgba(0,0,0,.2);backdrop-filter:blur(8px)");
	document.body.append(back);
}"#;

const OVERVIEW_STYLE: &str = r#":root{--bg:#f4f4f5;--fg:#18181b;--muted:#71717a;--bar:#fff;--line:#e4e4e7;--dot:#d4d4d8;--accent:#2563eb}
@media (prefers-color-scheme:dark){:root{--bg:#0a0a0a;--fg:#fafafa;--muted:#a1a1aa;--bar:#171717;--line:#27272a;--dot:#262626;--accent:#60a5fa}}
*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:hidden;font:13px/1.4 system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--fg)}
header{position:fixed;inset:0 0 auto;height:48px;display:flex;align-items:center;gap:16px;padding:0 16px;background:var(--bar);border-bottom:1px solid var(--line);z-index:1}
h1{flex:none;max-width:40%;margin:0;font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
nav{display:flex;gap:2px;min-width:0;overflow-x:auto;scrollbar-width:none}
nav button{border:0;background:none;color:var(--muted);font:inherit;padding:6px 10px;border-radius:6px;cursor:pointer;white-space:nowrap}
nav button:hover{color:var(--fg)}nav button[aria-current=true]{background:var(--bg);color:var(--fg);font-weight:500}
#canvas{position:fixed;inset:48px 0 0;overflow:hidden;cursor:grab;touch-action:none;background-image:radial-gradient(var(--dot) 1px,transparent 1px)}
#canvas.dragging{cursor:grabbing}#world{position:absolute;left:0;top:0;transform-origin:0 0}
.frame{position:absolute;display:block;color:inherit;text-decoration:none}
.frame span{position:absolute;left:0;bottom:100%;padding-bottom:6px;color:var(--muted);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transform-origin:0 100%}
.frame:hover span{color:var(--accent)}
.frame iframe{display:block;width:100%;height:100%;border:0;background:#fff;pointer-events:none}
.frame:hover iframe{box-shadow:0 0 0 2px var(--accent)}
.empty{position:absolute;inset:0;display:grid;place-items:center;color:var(--muted)}"#;

const OVERVIEW_SCRIPT: &str = r#"const canvas = document.getElementById("canvas");
const world = document.getElementById("world");
const nav = document.querySelector("nav");
const view = { x: 0, y: 0, zoom: 1 };
let labels = [];
function paint() {
	world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
	let grid = 20 * view.zoom;
	while (grid < 10) grid *= 4;
	canvas.style.backgroundSize = `${grid}px ${grid}px`;
	canvas.style.backgroundPosition = `${view.x}px ${view.y}px`;
	for (const { label, width } of labels) {
		label.style.transform = `scale(${1 / view.zoom})`;
		label.style.maxWidth = `${width * view.zoom}px`;
	}
}
function zoomTo(zoom, x, y) {
	zoom = Math.min(4, Math.max(0.05, zoom));
	view.x = x - ((x - view.x) * zoom) / view.zoom;
	view.y = y - ((y - view.y) * zoom) / view.zoom;
	view.zoom = zoom;
	paint();
}
const easing = { pending: 0, x: 0, y: 0, frame: 0 };
function zoomAt(factor, x, y) {
	easing.pending += Math.log(factor);
	easing.x = x;
	easing.y = y;
	if (easing.frame) return;
	const step = () => {
		const amount = Math.abs(easing.pending) < 0.002 ? easing.pending : easing.pending * 0.3;
		easing.pending -= amount;
		const before = view.zoom;
		zoomTo(view.zoom * Math.exp(amount), easing.x, easing.y);
		if (view.zoom === before) easing.pending = 0;
		easing.frame = easing.pending === 0 ? 0 : requestAnimationFrame(step);
	};
	easing.frame = requestAnimationFrame(step);
}
let current = "";
function show(page) {
	current = page.id;
	history.replaceState(null, "", `#${page.id}`);
	for (const button of nav.children) button.setAttribute("aria-current", String(button.dataset.id === page.id));
	world.replaceChildren();
	labels = [];
	canvas.querySelector(".empty")?.remove();
	if (page.frames.length === 0) {
		const empty = document.createElement("p");
		empty.className = "empty";
		empty.textContent = "This page is empty.";
		canvas.append(empty);
		return;
	}
	for (const frame of page.frames) {
		const link = document.createElement("a");
		link.className = "frame";
		link.href = frame.id;
		link.setAttribute("style", `left:${frame.x}px;top:${frame.y}px;width:${frame.width}px;height:${frame.height}px`);
		const label = document.createElement("span");
		label.textContent = frame.name || "Untitled";
		const preview = document.createElement("iframe");
		preview.src = frame.id;
		preview.loading = "lazy";
		preview.tabIndex = -1;
		preview.title = frame.name;
		preview.setAttribute("scrolling", "no");
		preview.addEventListener("load", () => {
			const doc = preview.contentDocument;
			const screen = doc?.getElementById("screen");
			if (!screen) return;
			const match = () => {
				const design = screen.firstElementChild;
				const color = design ? doc.defaultView.getComputedStyle(design).backgroundColor : "";
				if (!color || color === "rgba(0, 0, 0, 0)") return;
				preview.style.background = color;
				screen.style.background = color;
			};
			match();
			new doc.defaultView.MutationObserver(match).observe(doc.head, { childList: true, subtree: true, characterData: true });
		});
		link.append(label, preview);
		world.append(link);
		labels.push({ label, width: frame.width });
	}
	const left = Math.min(...page.frames.map((frame) => frame.x));
	const top = Math.min(...page.frames.map((frame) => frame.y));
	const width = Math.max(...page.frames.map((frame) => frame.x + frame.width)) - left;
	const height = Math.max(...page.frames.map((frame) => frame.y + frame.height)) - top;
	const pad = 56;
	cancelAnimationFrame(easing.frame);
	easing.frame = 0;
	easing.pending = 0;
	view.zoom = Math.min(1, (canvas.clientWidth - pad * 2) / width, (canvas.clientHeight - pad * 2) / height);
	view.x = (canvas.clientWidth - width * view.zoom) / 2 - left * view.zoom;
	view.y = (canvas.clientHeight - height * view.zoom) / 2 - top * view.zoom;
	paint();
}
for (const page of pages) {
	const button = document.createElement("button");
	button.type = "button";
	button.dataset.id = page.id;
	button.textContent = page.name;
	button.addEventListener("click", () => show(page));
	nav.append(button);
}
if (pages.length < 2) nav.hidden = true;
let saved = null;
try {
	saved = JSON.parse(sessionStorage.getItem("overview") ?? "null");
	sessionStorage.removeItem("overview");
} catch {}
const initial =
	pages.find((page) => page.id === saved?.page) ??
	pages.find((page) => `#${page.id}` === location.hash) ??
	pages.find((page) => page.frames.length > 0) ??
	pages[0];
show(initial);
if (saved?.page === initial.id && saved.view) {
	Object.assign(view, saved.view);
	paint();
}
const known = {};
setInterval(async () => {
	if (document.hidden) return;
	const versions = await fetch("versions.json", { cache: "no-store" })
		.then((response) => (response.ok ? response.json() : null))
		.catch(() => null);
	if (!versions) return;
	if (versions.index && versions.index !== version) {
		try {
			sessionStorage.setItem("overview", JSON.stringify({ page: current, view }));
		} catch {}
		location.reload();
		return;
	}
	for (const preview of world.querySelectorAll("iframe")) {
		const id = preview.getAttribute("src");
		if (known[id] && versions[id] && known[id] !== versions[id]) preview.contentWindow?.location.reload();
	}
	Object.assign(known, versions);
}, 4000);
canvas.addEventListener(
	"wheel",
	(event) => {
		event.preventDefault();
		const rect = canvas.getBoundingClientRect();
		if (event.ctrlKey || event.metaKey) return zoomAt(Math.exp(-Math.max(-40, Math.min(40, event.deltaY)) * (event.ctrlKey ? 0.01 : 0.0025)), event.clientX - rect.left, event.clientY - rect.top);
		view.x -= event.deltaX;
		view.y -= event.deltaY;
		paint();
	},
	{ passive: false },
);
const pointers = new Map();
let moved = false;
let start = { x: 0, y: 0 };
canvas.addEventListener("pointerdown", (event) => {
	pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
	if (pointers.size === 1) {
		moved = false;
		start = { x: event.clientX, y: event.clientY };
	}
	canvas.classList.add("dragging");
});
window.addEventListener("pointermove", (event) => {
	const last = pointers.get(event.pointerId);
	if (!last) return;
	const rect = canvas.getBoundingClientRect();
	if (pointers.size === 2) {
		const [a, b] = [...pointers.values()];
		const other = a === last ? b : a;
		const before = Math.hypot(last.x - other.x, last.y - other.y);
		const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
		if (before > 0) zoomTo((view.zoom * after) / before, (event.clientX + other.x) / 2 - rect.left, (event.clientY + other.y) / 2 - rect.top);
	} else {
		view.x += event.clientX - last.x;
		view.y += event.clientY - last.y;
		paint();
	}
	moved ||= pointers.size > 1 || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4;
	pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
});
const release = (event) => {
	pointers.delete(event.pointerId);
	if (pointers.size === 0) canvas.classList.remove("dragging");
};
window.addEventListener("pointerup", release);
window.addEventListener("pointercancel", release);
canvas.addEventListener("click", (event) => moved && event.preventDefault(), true);
canvas.addEventListener("dragstart", (event) => event.preventDefault());"#;

const SHARED: &str = r#"if (window.top === window)
	setInterval(async () => {
		if (document.hidden) return;
		const versions = await fetch("versions.json", { cache: "no-store" })
			.then((response) => (response.ok ? response.json() : null))
			.catch(() => null);
		const current = versions?.[decodeURIComponent(location.pathname.split("/").pop())];
		if (current && current !== version) location.reload();
	}, 4000);"#;

const LIVE: &str = r#"setInterval(async () => {
	if (document.hidden) return;
	const response = await fetch(location.pathname + "/version").catch(() => null);
	if (response?.ok && (await response.text()) !== version) location.reload();
}, 1000);"#;

pub fn mime(path: &std::path::Path) -> &'static str {
    match crate::agent::extension(path).as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "avif" => "image/avif",
        "png" => "image/png",
        "mp4" | "m4v" => "video/mp4",
        "mov" => "video/quicktime",
        "webm" => "video/webm",
        "woff2" => "font/woff2",
        _ => "application/octet-stream",
    }
}

pub fn assets(html: &str) -> Vec<String> {
    let mut paths: Vec<String> = Vec::new();
    for (index, _) in html.match_indices("assets/") {
        if !matches!(
            html[..index].chars().last(),
            Some('"' | '\'' | '(' | ' ' | ',')
        ) {
            continue;
        }
        let path: String = html[index..]
            .chars()
            .take_while(|c| {
                !matches!(c, '"' | '\'' | '(' | ')' | ',' | '&' | '<' | '>' | '?')
                    && !c.is_whitespace()
            })
            .collect();
        if !paths.contains(&path) {
            paths.push(path);
        }
    }
    paths
}

pub fn page(project: &Project, root: &str, live: bool) -> Option<(String, u64)> {
    render_page(&project.document, &project.dir, root, live)
}

fn render_page(
    document: &crate::doc::Document,
    dir: &std::path::Path,
    root: &str,
    live: bool,
) -> Option<(String, u64)> {
    let rendered = document.render(root)?;
    let mut html = rendered.html;
    for path in assets(&html) {
        let Ok(modified) = std::fs::metadata(dir.join(&path)).and_then(|meta| meta.modified())
        else {
            continue;
        };
        let stamp = modified
            .duration_since(std::time::UNIX_EPOCH)
            .map(|elapsed| elapsed.as_millis())
            .unwrap_or_default();
        html = html.replace(&format!("\"{path}\""), &format!("\"{path}?v={stamp}\""));
    }
    let (width, height) = (rendered.width, rendered.height);
    let layout = match (rendered.slide, width < 768.0) {
        (true, _) => format!(
            "html,body{{height:100%;overflow:hidden;background:#000}}#screen{{position:absolute;left:50%;top:50%;width:{width}px;height:{height}px;min-height:0;transform:translate(-50%,-50%) scale(var(--fit,1))}}"
        ),
        (false, true) => {
            format!("body{{background:#e4e4e7}}#screen{{max-width:{width}px;margin:0 auto}}")
        }
        (false, false) => String::new(),
    };
    let page = format!(
        "<!doctype html><html{}><head><meta charset=\"utf-8\" /><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" /><title>{}</title><script src=\"tailwind.js\"></script><script src=\"shaders.js\" defer></script><style type=\"text/tailwindcss\">{}</style><style>body{{margin:0}}#screen{{display:flex;flex-direction:column;min-height:100vh;background:#fff}}#screen>*{{flex:1 0 auto}}{layout}[data-link]{{cursor:pointer}}</style></head><body><div id=\"screen\">{html}</div>",
        match rendered.class.is_empty() {
            true => String::new(),
            false => format!(" class=\"{}\"", rendered.class),
        },
        escape(&rendered.name),
        rendered.theme,
    );
    let sequence = serde_json::json!({
        "previous": rendered.previous,
        "next": rendered.next,
        "slide": rendered.slide,
        "width": width,
        "height": height,
    });
    let mut hasher = DefaultHasher::new();
    page.hash(&mut hasher);
    sequence.to_string().hash(&mut hasher);
    let version = hasher.finish();
    let refresh = match live {
        true => LIVE,
        false => SHARED,
    };
    Some((
        format!(
            "{page}<script>{LINKS}\nconst sequence = {sequence};\n{SEQUENCE}\nconst version = \"{version}\";\n{refresh}</script></body></html>"
        ),
        version,
    ))
}

static SERVER: OnceLock<(String, String)> = OnceLock::new();

pub fn bind() -> Result<std::net::TcpListener> {
    let listener = std::net::TcpListener::bind("127.0.0.1:0")?;
    listener.set_nonblocking(true)?;
    let token = uuid::Uuid::new_v4().simple().to_string();
    let _ = SERVER.set((listener.local_addr()?.to_string(), token));
    Ok(listener)
}

pub fn url(project: &str, root: &str) -> String {
    let (address, token) = SERVER.get().cloned().unwrap_or_default();
    format!("http://{address}/{token}/{project}/{root}")
}

static LAN: std::sync::Mutex<Option<(std::net::IpAddr, String)>> = std::sync::Mutex::new(None);

pub fn lan_url(app: &AppHandle, project: &str, root: &str) -> Result<String> {
    let socket = std::net::UdpSocket::bind("0.0.0.0:0")?;
    let ip = socket
        .connect("8.8.8.8:80")
        .and_then(|_| socket.local_addr())
        .map(|address| address.ip())
        .ok()
        .filter(|ip| !ip.is_loopback() && !ip.is_unspecified())
        .ok_or_else(|| {
            anyhow::anyhow!("Connect this computer to a Wi-Fi or local network first")
        })?;
    let mut lan = LAN.lock().expect("lan poisoned");
    let address = match lan.as_ref() {
        Some((bound, address)) if *bound == ip => address.clone(),
        _ => {
            let listener = std::net::TcpListener::bind((ip, 0))?;
            listener.set_nonblocking(true)?;
            let address = listener.local_addr()?.to_string();
            tauri::async_runtime::spawn(listen(app.clone(), listener));
            *lan = Some((ip, address.clone()));
            address
        }
    };
    let token = SERVER
        .get()
        .map(|(_, token)| token.as_str())
        .unwrap_or_default();
    Ok(format!("http://{address}/{token}/{project}/{root}"))
}

pub fn qr_svg(text: &str) -> Result<String> {
    Ok(qrcode::QrCode::new(text.as_bytes())
        .map_err(|error| anyhow::anyhow!("{error}"))?
        .render::<qrcode::render::svg::Color>()
        .quiet_zone(false)
        .dark_color(qrcode::render::svg::Color("#000"))
        .light_color(qrcode::render::svg::Color("#fff"))
        .build())
}

pub async fn listen(app: AppHandle, listener: std::net::TcpListener) {
    let Ok(listener) = tokio::net::TcpListener::from_std(listener) else {
        return;
    };
    loop {
        let Ok((stream, _)) = listener.accept().await else {
            continue;
        };
        let app = app.clone();
        tokio::spawn(async move {
            let _ = serve(app, stream).await;
        });
    }
}

pub fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

async fn serve(app: AppHandle, mut stream: TcpStream) -> Result<()> {
    let mut request = Vec::new();
    let mut buffer = [0; 4096];
    while !request.windows(4).any(|window| window == b"\r\n\r\n") && request.len() < 16384 {
        let read = stream.read(&mut buffer).await?;
        if read == 0 {
            break;
        }
        request.extend_from_slice(&buffer[..read]);
    }
    let head = String::from_utf8_lossy(&request);
    let mut line = head.lines().next().unwrap_or_default().split(' ');
    let (status, mime, cache, body) = match (line.next(), line.next()) {
        (Some("GET"), Some(target)) => route(&app, target),
        _ => (
            "405 Method Not Allowed",
            "text/plain",
            false,
            b"Method not allowed".to_vec(),
        ),
    };
    let cache = match cache {
        true => "public, max-age=86400",
        false => "no-store",
    };
    stream
        .write_all(
            format!(
                "HTTP/1.1 {status}\r\nContent-Type: {mime}\r\nContent-Length: {}\r\nCache-Control: {cache}\r\nConnection: close\r\n\r\n",
                body.len()
            )
            .as_bytes(),
        )
        .await?;
    stream.write_all(&body).await?;
    Ok(())
}

fn route(app: &AppHandle, target: &str) -> (&'static str, &'static str, bool, Vec<u8>) {
    let not_found = ("404 Not Found", "text/plain", false, b"Not found".to_vec());
    let path = target.split(['?', '#']).next().unwrap_or_default();
    let segments: Vec<String> = path
        .split('/')
        .skip(1)
        .map(|segment| {
            let bytes = segment.as_bytes();
            let mut decoded = Vec::with_capacity(bytes.len());
            let mut index = 0;
            while index < bytes.len() {
                let hex = bytes
                    .get(index + 1..index + 3)
                    .and_then(|hex| std::str::from_utf8(hex).ok())
                    .and_then(|hex| u8::from_str_radix(hex, 16).ok());
                match (bytes[index], hex) {
                    (b'%', Some(byte)) => {
                        decoded.push(byte);
                        index += 3;
                    }
                    (byte, _) => {
                        decoded.push(byte);
                        index += 1;
                    }
                }
            }
            String::from_utf8_lossy(&decoded).into_owned()
        })
        .collect();
    let token = SERVER.get().map(|(_, token)| token.as_str());
    let [first, rest @ ..] = segments.as_slice() else {
        return not_found;
    };
    if Some(first.as_str()) != token {
        return not_found;
    }
    let [project_id, rest @ ..] = rest else {
        return not_found;
    };
    let paths = app.state::<Paths>();
    let Ok(project) = app.state::<Projects>().get(&paths.data, project_id) else {
        return not_found;
    };
    match rest {
        [file] if file == "tailwind.js" => (
            "200 OK",
            "text/javascript",
            true,
            TAILWIND.as_bytes().to_vec(),
        ),
        [file] if file == "shaders.js" => (
            "200 OK",
            "text/javascript",
            true,
            SHADERS.as_bytes().to_vec(),
        ),
        [assets, file @ ..] if assets == "assets" && !file.is_empty() => {
            let Ok(dir) = project.dir.join("assets").canonicalize() else {
                return not_found;
            };
            let Ok(path) = dir.join(file.iter().collect::<PathBuf>()).canonicalize() else {
                return not_found;
            };
            if !path.starts_with(&dir) {
                return not_found;
            }
            match std::fs::read(&path) {
                Ok(bytes) => ("200 OK", mime(&path), false, bytes),
                Err(_) => not_found,
            }
        }
        [root, rest @ ..]
            if !root.is_empty() && root != "index" && (rest.is_empty() || rest == ["version"]) =>
        {
            let rendered = match root.split_once('@') {
                Some((root, checkpoint)) => project
                    .checkpoint_document(checkpoint)
                    .ok()
                    .and_then(|document| render_page(&document, &project.dir, root, true)),
                None => page(&project, root, true),
            };
            let Some((html, version)) = rendered else {
                return not_found;
            };
            match rest.is_empty() {
                true => (
                    "200 OK",
                    "text/html; charset=utf-8",
                    false,
                    html.into_bytes(),
                ),
                false => (
                    "200 OK",
                    "text/plain",
                    false,
                    version.to_string().into_bytes(),
                ),
            }
        }
        _ => (
            "200 OK",
            "text/html; charset=utf-8",
            false,
            overview(&project).0.into_bytes(),
        ),
    }
}

pub fn overview(project: &Project) -> (String, u64) {
    let name = project.meta.lock().expect("meta poisoned").name.clone();
    let pages = project.document.layout().to_string().replace("</", "<\\/");
    let mut hasher = DefaultHasher::new();
    (&name, &pages).hash(&mut hasher);
    let version = hasher.finish();
    let html = format!(
        "<!doctype html><html><head><meta charset=\"utf-8\" /><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" /><title>{}</title><style>{OVERVIEW_STYLE}</style></head><body><header><h1>{}</h1><nav aria-label=\"Pages\"></nav></header><main id=\"canvas\"><div id=\"world\"></div></main><script>const pages = {pages};\nconst version = \"{version}\";\n{OVERVIEW_SCRIPT}</script></body></html>",
        escape(&name),
        escape(&name)
    );
    (html, version)
}
