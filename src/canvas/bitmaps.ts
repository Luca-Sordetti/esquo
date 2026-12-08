import { build, contentSignature, isFixed, isResponsive, MOBILE_GAP, MOBILE_HEIGHT, MOBILE_WIDTH, paintedFrames } from "@/canvas/frame";
import { designCss, shadowSheet } from "@/canvas/styles";
import type { Snapshot } from "@/lib/store";

type View = { x: number; y: number; zoom: number };

type Entry = {
	key: string;
	id: string;
	mobile: boolean;
	x: number;
	y: number;
	width: number;
	height: number;
	name: string;
	component: boolean;
	dark: boolean;
	fixed: boolean;
	signature: string;
};

type Cached = {
	signature: string;
	css: string;
	fonts: number;
	width: number;
	height: number;
	pixels: number;
	dark: boolean;
	image: ImageBitmap;
	used: number;
};

type Moving = { base: Record<string, { x: number; y: number }>; dx: number; dy: number } | null;

const MAX_BITMAP_DIM = 8192;
const MAX_BITMAP_AREA = 2_400_000;
const TARGET_BITMAP_SCALE = 0.6;
const BITMAP_LIMIT = 140;
const MAX_CACHE_PIXELS = 48_000_000;
const IMAGE_CACHE_LIMIT = 400;

const BASE_CSS = `html,body{margin:0;overflow:hidden}textarea{overflow:clip!important}[class*="overflow-auto"],[class*="overflow-scroll"]{overflow:clip!important}[class*="overflow-x-auto"],[class*="overflow-x-scroll"]{overflow-x:clip!important}[class*="overflow-y-auto"],[class*="overflow-y-scroll"]{overflow-y:clip!important}.h-screen,.h-svh,.h-dvh,.h-lvh{height:var(--screen-h)}.min-h-screen,.min-h-svh,.min-h-dvh,.min-h-lvh{min-height:var(--screen-h)}.max-h-screen,.max-h-svh,.max-h-dvh,.max-h-lvh{max-height:var(--screen-h)}[data-screen] #root{display:flex;flex-direction:column;min-height:var(--screen-h)}[data-screen] #root>*{flex:1 0 auto}.w-screen{width:var(--screen-w)}.min-w-screen{min-width:var(--screen-w)}`;

const serializer = new XMLSerializer();
const cache = new Map<string, Cached>();
const inlinedImages = new Map<string, Promise<string | null>>();
const inlinedFontFiles = new Map<string, Promise<string | null>>();
const inlinedFontSheets = new Map<string, Promise<string>>();
export const measuredHeights = new Map<string, number>();

const state: {
	canvas: HTMLCanvasElement | null;
	snapshot: Snapshot | null;
	path: string;
	versions: Record<string, number>;
	css: string | null;
	cleanCss: string;
	cleanCssSource: string;
	fontCss: string;
	fontCssSource: string;
	fontVersion: number;
	entries: Entry[];
	byKey: Map<string, Entry>;
	selection: string[];
	moving: Moving;
	mounted: Set<string>;
	live: Set<string>;
	warm: Set<string>;
	overview: boolean;
	active: boolean;
	interacting: boolean;
	view: View;
	size: { width: number; height: number };
	frame: number;
	timer: number;
	busy: boolean;
	drawn: number;
	primary: string;
	frameEdge: string;
	muted: string;
	cleared: boolean;
} = {
	canvas: null,
	snapshot: null,
	path: "",
	versions: {},
	css: null,
	cleanCss: "",
	cleanCssSource: "",
	fontCss: "",
	fontCssSource: "",
	fontVersion: 0,
	entries: [],
	byKey: new Map(),
	selection: [],
	moving: null,
	mounted: new Set(),
	live: new Set(),
	warm: new Set(),
	overview: false,
	active: false,
	interacting: false,
	view: { x: 0, y: 0, zoom: 1 },
	size: { width: 0, height: 0 },
	frame: 0,
	timer: 0,
	busy: false,
	drawn: 0,
	primary: "#2f7cf6",
	frameEdge: "transparent",
	muted: "#a1a1aa",
	cleared: true,
};

let themeObserver: MutationObserver | null = null;

function readTheme() {
	if (!state.canvas) return;
	const style = getComputedStyle(state.canvas);
	const primary = style.getPropertyValue("--primary").trim();
	const edge = style.getPropertyValue("--frame-edge").trim();
	const muted = style.getPropertyValue("--muted-foreground").trim();
	if (primary) state.primary = primary;
	state.frameEdge = edge || "transparent";
	if (muted) state.muted = muted;
}

function inlineImage(src: string): Promise<string | null> {
	if (!src || src.startsWith("data:")) return Promise.resolve(src || null);
	const cached = inlinedImages.get(src);
	if (cached) return cached;
	const promise = fetch(src)
		.then((response) => (response.ok ? response.blob() : null))
		.then(
			(blob) =>
				blob &&
				new Promise<string | null>((resolve) => {
					const reader = new FileReader();
					reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
					reader.onerror = () => resolve(null);
					reader.readAsDataURL(blob);
				}),
		)
		.catch(() => null);
	inlinedImages.set(src, promise);
	if (inlinedImages.size > IMAGE_CACHE_LIMIT) {
		const oldest = inlinedImages.keys().next().value;
		if (oldest !== undefined) inlinedImages.delete(oldest);
	}
	return promise;
}

function inlineFontFile(src: string): Promise<string | null> {
	if (!src || src.startsWith("data:")) return Promise.resolve(src || null);
	const cached = inlinedFontFiles.get(src);
	if (cached) return cached;
	const promise = fetch(src)
		.then((response) => (response.ok ? response.blob() : null))
		.then(
			(blob) =>
				blob &&
				new Promise<string | null>((resolve) => {
					const reader = new FileReader();
					reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
					reader.onerror = () => resolve(null);
					reader.readAsDataURL(blob);
				}),
		)
		.catch(() => null);
	inlinedFontFiles.set(src, promise);
	return promise;
}

function inlineFontSheet(url: string): Promise<string> {
	const cached = inlinedFontSheets.get(url);
	if (cached) return cached;
	const promise = fetch(url)
		.then((response) => (response.ok ? response.text() : ""))
		.then(async (sheet) => {
			if (!sheet) return "";
			// Keep latin and latin-ext subsets (or unlabelled @font-face blocks) so SVG stays compact and fast.
			const blocks = sheet.match(/(?:\/\*[^*]*\*\/\s*)?@font-face\s*\{[^}]*\}/g) ?? [];
			const kept = blocks.filter((block) => {
				const comment = block
					.match(/^\/\*\s*([^*]+?)\s*\*\//)?.[1]
					?.trim()
					.toLowerCase();
				return !comment || comment === "latin" || comment === "latin-ext";
			});
			const source = kept.length > 0 ? kept.join("\n") : sheet;
			const urls = new Set<string>();
			for (const match of source.matchAll(/url\(\s*(?:"([^"]+)"|'([^']+)'|([^)]+))\s*\)/g)) {
				const raw = (match[1] ?? match[2] ?? match[3] ?? "").trim();
				if (raw && !raw.startsWith("data:")) urls.add(raw);
			}
			const resolved = new Map<string, string>();
			await Promise.all(
				[...urls].map(async (raw) => {
					let absolute = raw;
					try {
						absolute = new URL(raw, url).href;
					} catch {
						// Keep raw URL if relative resolution fails.
					}
					const data = await inlineFontFile(absolute);
					if (data) resolved.set(raw, data);
				}),
			);
			return source.replace(/url\(\s*(?:"([^"]+)"|'([^']+)'|([^)]+))\s*\)/g, (full, a?: string, b?: string, c?: string) => {
				const raw = (a ?? b ?? c ?? "").trim();
				const data = resolved.get(raw);
				return data ? `url("${data}")` : full;
			});
		})
		.catch(() => "");
	inlinedFontSheets.set(url, promise);
	return promise;
}

function loadFontsForCss(css: string) {
	const urls: string[] = [];
	for (const match of css.matchAll(/@import\s+url\(\s*(?:"([^"]+)"|'([^']+)'|([^)]+))\s*\)[^;]*;/g)) {
		const raw = (match[1] ?? match[2] ?? match[3] ?? "").trim();
		if (raw) urls.push(raw);
	}
	const key = urls.join("\n");
	if (key === state.fontCssSource) return;
	state.fontCssSource = key;
	if (urls.length === 0) {
		if (state.fontCss) {
			state.fontCss = "";
			state.fontVersion++;
			state.cleanCssSource = "";
		}
		return;
	}
	Promise.all(urls.map(inlineFontSheet)).then((sheets) => {
		if (state.fontCssSource !== key) return;
		const next = sheets.filter(Boolean).join("\n").replaceAll("]]>", "");
		if (next !== state.fontCss) {
			state.fontCss = next;
			state.fontVersion++;
			state.cleanCssSource = "";
			if (!state.interacting) scheduleWork(state.active ? 16 : 200);
		}
	});
}

function getCleanCss(css: string) {
	if (state.cleanCssSource === css) return state.cleanCss;
	state.cleanCssSource = css;
	const stripped = `${BASE_CSS}\n${css}`.replace(/@import url\([^)]*\)[^;]*;/g, "").replaceAll("]]>", "");
	state.cleanCss = state.fontCss ? `${state.fontCss}\n${stripped}` : stripped;
	return state.cleanCss;
}

async function rasterize(
	entry: Entry,
	snapshot: Snapshot,
	css: string,
	path: string,
	versions: Record<string, number>,
): Promise<{ image: ImageBitmap; width: number; height: number } | null> {
	if (state.interacting) return null;
	const root = snapshot.nodes.get(entry.id);
	if (!root?.frame) return null;
	const element = build(document, entry.id, {
		snapshot,
		selected: null,
		selection: [],
		part: null,
		assets: path,
		versions,
		svg: false,
		depth: 0,
		thumb: 512,
	});
	if (!element) return null;

	const images = [...element.querySelectorAll("img")];
	if (images.length > 0) {
		await Promise.all(
			images.map(async (img) => {
				img.removeAttribute("loading");
				const src = img.getAttribute("src") ?? "";
				if (!src || src.startsWith("data:")) return;
				const data = await inlineImage(src);
				if (data) img.setAttribute("src", data);
			}),
		);
		if (state.interacting) return null;
	}

	const width = entry.width;
	const needsMeasure = entry.mobile || entry.component || root.frame.height <= 0;
	const hasLiveMeasure = (measuredHeights.get(entry.key) ?? 0) > 0;
	if (!entry.fixed && needsMeasure && !hasLiveMeasure) {
		const host = document.createElement("div");
		host.style.cssText = `position:fixed;left:-100000px;top:0;width:${width}px;visibility:hidden;pointer-events:none`;
		const shadow = host.attachShadow({ mode: "open" });
		shadow.adoptedStyleSheets = [shadowSheet(css)];
		const mount = document.createElement("div");
		mount.id = "root";
		mount.className = entry.dark ? "dark" : "";
		mount.style.cssText = `container-type:inline-size;width:${width}px;--screen-h:${entry.mobile ? MOBILE_HEIGHT : 900}px;--screen-w:${width}px`;
		mount.append(element.cloneNode(true));
		shadow.append(mount);
		document.body.append(host);
		const measured = Math.ceil(mount.offsetHeight);
		host.remove();
		if (measured > 0) {
			const nextHeight = entry.mobile ? Math.max(measured, MOBILE_HEIGHT) : entry.component ? measured : Math.max(root.frame.height, measured);
			measuredHeights.set(entry.key, nextHeight);
			entry.height = nextHeight;
		}
	}
	const height = entry.height;
	const screenHeight = entry.mobile ? MOBILE_HEIGHT : entry.fixed ? root.frame.height : 900;
	const xhtml = serializer.serializeToString(element);
	const cleanCss = getCleanCss(css);
	const darkAttr = entry.dark ? ' class="dark"' : "";
	const screenAttr = entry.fixed ? ' data-screen=""' : "";
	const bg = entry.component ? "transparent" : entry.dark ? "#0d0d0f" : "#ffffff";
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><style><![CDATA[${cleanCss}]]></style><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml"${darkAttr}${screenAttr} style="--screen-h:${screenHeight}px;--screen-w:${width}px;width:${width}px;height:${height}px;overflow:hidden;background:${bg}"><div id="root">${xhtml}</div></div></foreignObject></svg>`;

	const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
	const url = URL.createObjectURL(blob);
	try {
		const img = new Image();
		await new Promise<void>((resolve, reject) => {
			img.onload = () => resolve();
			img.onerror = () => reject(new Error("svg load failed"));
			img.src = url;
		});
		await img.decode().catch(() => undefined);
		if (state.interacting) return null;
		const areaScale = Math.sqrt(MAX_BITMAP_AREA / Math.max(1, width * height));
		const scale = Math.min(1, TARGET_BITMAP_SCALE, MAX_BITMAP_DIM / width, MAX_BITMAP_DIM / height, areaScale);
		const targetW = Math.max(1, Math.round(width * scale));
		const targetH = Math.max(1, Math.round(height * scale));
		const offscreen = document.createElement("canvas");
		offscreen.width = targetW;
		offscreen.height = targetH;
		const ctx = offscreen.getContext("2d");
		if (!ctx) return null;
		ctx.imageSmoothingQuality = "high";
		ctx.drawImage(img, 0, 0, targetW, targetH);
		if (images.length > 0) {
			// WebKit decodes embedded data: images inside SVG <foreignObject> asynchronously after the first drawImage.
			// Note: blob: SVG <foreignObject> taints the 2D canvas in WebKit, so do not read back with getImageData.
			for (let pass = 0; pass < 3; pass++) {
				await new Promise((resolve) => setTimeout(resolve, 120));
				if (state.interacting) {
					offscreen.width = 0;
					offscreen.height = 0;
					return null;
				}
				ctx.clearRect(0, 0, targetW, targetH);
				ctx.drawImage(img, 0, 0, targetW, targetH);
			}
		}
		const bitmap = await createImageBitmap(offscreen);
		offscreen.width = 0;
		offscreen.height = 0;
		return { image: bitmap, width, height };
	} catch {
		return null;
	} finally {
		URL.revokeObjectURL(url);
	}
}

function cacheKey(entry: Entry) {
	return `${state.path}:${entry.key}`;
}

function isFresh(entry: Entry, css: string) {
	const existing = cache.get(cacheKey(entry));
	return (
		existing !== undefined &&
		existing.signature === entry.signature &&
		existing.css === css &&
		existing.fonts === state.fontVersion &&
		existing.width === entry.width &&
		existing.height === entry.height &&
		existing.dark === entry.dark
	);
}

function pickNext(): Entry | null {
	const css = state.css;
	if (!css || state.entries.length === 0) return null;
	const { view, size } = state;
	const cssWidth = size.width || state.canvas?.clientWidth || 0;
	const cssHeight = size.height || state.canvas?.clientHeight || 0;
	const centerX = cssWidth > 0 ? (cssWidth / 2 - view.x) / view.zoom : 0;
	const centerY = cssHeight > 0 ? (cssHeight / 2 - view.y) / view.zoom : 0;
	const padX = cssWidth * (state.active ? 0.5 : 0.25);
	const padY = cssHeight * (state.active ? 0.5 : 0.25);
	let bestVisible: Entry | null = null;
	let bestVisibleDist = Infinity;
	let bestNear: Entry | null = null;
	let bestNearDist = Infinity;
	for (const entry of state.entries) {
		if (isFresh(entry, css)) continue;
		const left = entry.x * view.zoom + view.x;
		const top = entry.y * view.zoom + view.y;
		const right = left + entry.width * view.zoom;
		const bottom = top + entry.height * view.zoom;
		const onScreen = cssWidth > 0 && left < cssWidth && right > 0 && top < cssHeight && bottom > 0;
		const nearScreen = cssWidth > 0 && left < cssWidth + padX && right > -padX && top < cssHeight + padY && bottom > -padY;
		if (!onScreen && !nearScreen) continue;
		const dx = Math.max(0, entry.x - centerX, centerX - (entry.x + entry.width));
		const dy = Math.max(0, entry.y - centerY, centerY - (entry.y + entry.height));
		const dist = Math.hypot(dx, dy);
		if (onScreen) {
			if (dist < bestVisibleDist) {
				bestVisibleDist = dist;
				bestVisible = entry;
			}
		} else if (dist < bestNearDist) {
			bestNearDist = dist;
			bestNear = entry;
		}
	}
	return bestVisible ?? bestNear;
}

function scheduleWork(delay = 16) {
	if (state.busy || state.timer || state.interacting || !state.css || state.entries.length === 0) return;
	state.timer = window.setTimeout(runNext, delay);
}

async function runNext() {
	state.timer = 0;
	if (state.busy || state.interacting) return;
	const snapshot = state.snapshot;
	const css = state.css;
	if (!snapshot || !css) return;
	const next = pickNext();
	if (!next) return;
	state.busy = true;
	const path = state.path;
	const versions = state.versions;
	const signature = next.signature;
	const dark = next.dark;
	const fonts = state.fontVersion;
	let rendered: { image: ImageBitmap; width: number; height: number } | null = null;
	try {
		rendered = await rasterize(next, snapshot, css, path, versions);
	} finally {
		state.busy = false;
	}
	if (rendered) {
		const key = `${path}:${next.key}`;
		const previous = cache.get(key);
		if (previous && previous.image !== rendered.image) previous.image.close();
		cache.set(key, {
			signature,
			css,
			fonts,
			width: rendered.width,
			height: rendered.height,
			pixels: rendered.image.width * rendered.image.height,
			dark,
			image: rendered.image,
			used: ++state.drawn,
		});
		let totalPixels = 0;
		for (const item of cache.values()) totalPixels += item.pixels;
		if (cache.size > BITMAP_LIMIT || totalPixels > MAX_CACHE_PIXELS) {
			const entries = [...cache.entries()].sort(([, a], [, b]) => a.used - b.used);
			for (const [entryKey, item] of entries) {
				if (cache.size <= BITMAP_LIMIT && totalPixels <= MAX_CACHE_PIXELS) break;
				item.image.close();
				cache.delete(entryKey);
				totalPixels -= item.pixels;
			}
		}
		if (state.active) scheduleDraw();
	}
	if (!state.interacting) scheduleWork(state.active ? 24 : 250);
}

function inDom(id: string) {
	return state.mounted.has(id) && (!state.overview || state.warm.has(id));
}

function scheduleDraw() {
	if (!state.frame) state.frame = requestAnimationFrame(draw);
}

function shiftOf(entry: Entry) {
	const moving = state.moving;
	if (!moving) return { x: 0, y: 0 };
	const base = moving.base[entry.id];
	if (!base) return { x: 0, y: 0 };
	const baseX = entry.mobile ? base.x + (state.snapshot?.nodes.get(entry.id)?.frame?.width ?? 0) + MOBILE_GAP : base.x;
	if (baseX !== entry.x || base.y !== entry.y) return { x: 0, y: 0 };
	return { x: moving.dx, y: moving.dy };
}

function truncateText(context: CanvasRenderingContext2D, text: string, maxWidth: number) {
	if (context.measureText(text).width <= maxWidth) return text;
	const ellipsis = "…";
	const ellipsisWidth = context.measureText(ellipsis).width;
	if (ellipsisWidth >= maxWidth) return "";
	let low = 0;
	let high = text.length;
	while (low < high) {
		const mid = (low + high + 1) >> 1;
		if (context.measureText(text.slice(0, mid)).width + ellipsisWidth <= maxWidth) low = mid;
		else high = mid - 1;
	}
	return low > 0 ? `${text.slice(0, low)}${ellipsis}` : "";
}

function draw() {
	state.frame = 0;
	const canvas = state.canvas;
	const context = canvas?.getContext("2d");
	if (!canvas || !context) return;
	const ratio = devicePixelRatio;
	const cssWidth = state.size.width || canvas.clientWidth;
	const cssHeight = state.size.height || canvas.clientHeight;
	const pixelWidth = Math.round(cssWidth * ratio);
	const pixelHeight = Math.round(cssHeight * ratio);
	if (pixelWidth === 0 || pixelHeight === 0) return;
	if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
		canvas.width = pixelWidth;
		canvas.height = pixelHeight;
		state.cleared = true;
	}
	if (!state.active || state.entries.length === 0) {
		if (!state.cleared) {
			context.setTransform(1, 0, 0, 1, 0, 0);
			context.clearRect(0, 0, canvas.width, canvas.height);
			state.cleared = true;
		}
		return;
	}
	state.cleared = false;
	context.setTransform(1, 0, 0, 1, 0, 0);
	context.clearRect(0, 0, canvas.width, canvas.height);
	const { x: viewX, y: viewY, zoom } = state.view;
	const scale = zoom * ratio;
	const originX = Math.round(viewX * ratio);
	const originY = Math.round(viewY * ratio);
	const selectedSet = state.selection.length > 0 ? new Set(state.selection) : null;
	const showTitles = zoom >= 0.15;
	state.drawn++;
	context.imageSmoothingQuality = "medium";

	if (showTitles) {
		context.font = `400 ${Math.round(12 * ratio)}px -apple-system, BlinkMacSystemFont, "Inter Variable", sans-serif`;
		context.textBaseline = "bottom";
	}

	const drawEdge = state.frameEdge !== "transparent" && state.frameEdge !== "rgba(0, 0, 0, 0)";
	for (const entry of state.entries) {
		const hasDom = inDom(entry.id);
		if (hasDom && (!state.live.has(entry.id) || paintedFrames.has(entry.key))) continue;
		const shift = shiftOf(entry);
		const left = Math.round((entry.x + shift.x) * scale) + originX;
		const top = Math.round((entry.y + shift.y) * scale) + originY;
		const width = Math.round((entry.x + shift.x + entry.width) * scale) + originX - left;
		const height = Math.round((entry.y + shift.y + entry.height) * scale) + originY - top;
		if (left >= canvas.width || top >= canvas.height || left + width <= 0 || top + height <= 0) continue;

		const cached = cache.get(cacheKey(entry));
		if (cached && cached.width === entry.width && cached.height === entry.height) {
			cached.used = state.drawn;
			context.drawImage(cached.image, left, top, width, height);
		} else if (cached && cached.width === entry.width && cached.height > 0) {
			cached.used = state.drawn;
			if (!entry.component) {
				context.fillStyle = entry.dark ? "#18181b" : "#ffffff";
				context.fillRect(left, top, width, height);
			}
			const drawH = Math.min(height, Math.round(cached.height * scale));
			const srcH = Math.min(cached.image.height, Math.round((drawH / (cached.height * scale)) * cached.image.height));
			if (drawH > 0 && srcH > 0) context.drawImage(cached.image, 0, 0, cached.image.width, srcH, left, top, width, drawH);
		} else if (!entry.component) {
			context.fillStyle = entry.dark ? "#18181b" : "#ffffff";
			context.fillRect(left, top, width, height);
		}

		if (hasDom) continue;

		const picked = selectedSet?.has(entry.id) ?? false;
		if (picked) {
			context.strokeStyle = state.primary;
			context.lineWidth = 2 * ratio;
			context.strokeRect(left - ratio, top - ratio, width + 2 * ratio, height + 2 * ratio);
		} else if (!entry.component && drawEdge) {
			context.strokeStyle = state.frameEdge;
			context.lineWidth = ratio;
			context.strokeRect(left - 0.5 * ratio, top - 0.5 * ratio, width + ratio, height + ratio);
		}

		if (showTitles && width > 24 * ratio) {
			const label = truncateText(context, entry.name, width);
			if (label) {
				context.fillStyle = picked ? state.primary : state.muted;
				context.fillText(label, left, top - 10 * ratio);
			}
		}
	}
}

export const bitmapLayer = {
	attach(canvas: HTMLCanvasElement | null) {
		if (canvas && state.canvas === canvas) return;
		state.canvas = canvas;
		themeObserver?.disconnect();
		themeObserver = null;
		if (canvas) {
			readTheme();
			themeObserver = new MutationObserver(() => {
				readTheme();
				if (state.active) scheduleDraw();
			});
			themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
		}
		scheduleDraw();
	},
	detach(canvas: HTMLCanvasElement | null) {
		if (!canvas || state.canvas !== canvas) return;
		state.canvas = null;
		themeObserver?.disconnect();
		themeObserver = null;
	},
	resize(width: number, height: number) {
		state.size = { width, height };
		scheduleDraw();
	},
	scene(roots: string[], snapshot: Snapshot, path: string, versions: Record<string, number>, css: string | null) {
		state.snapshot = snapshot;
		state.path = path;
		state.versions = versions;
		state.css = css ?? designCss(snapshot);
		if (state.css) loadFontsForCss(state.css);
		const entries: Entry[] = [];
		const byKey = new Map<string, Entry>();
		for (const id of roots) {
			const node = snapshot.nodes.get(id);
			const frame = node?.frame;
			if (!node || !frame) continue;
			const fixed = isFixed(node);
			const component = node.kind === "component";
			const sig = contentSignature(snapshot, id, versions).text;
			const desktopKey = `${id}:d`;
			const desktopMeasured = measuredHeights.get(desktopKey) ?? 0;
			let desktopHeight = Math.max(frame.height, desktopMeasured, 80);
			if (fixed) desktopHeight = frame.height;
			if (component) desktopHeight = desktopMeasured || frame.height || 80;
			const desktop: Entry = {
				key: desktopKey,
				id,
				mobile: false,
				x: frame.x,
				y: frame.y,
				width: frame.width,
				height: desktopHeight,
				name: node.name || node.kind || id,
				component,
				dark: node.mode === "dark",
				fixed,
				signature: sig,
			};
			entries.push(desktop);
			byKey.set(desktopKey, desktop);
			if (isResponsive(node)) {
				const mobileKey = `${id}:m`;
				const mobileMeasured = measuredHeights.get(mobileKey) ?? 0;
				const mobile: Entry = {
					key: mobileKey,
					id,
					mobile: true,
					x: frame.x + frame.width + MOBILE_GAP,
					y: frame.y,
					width: MOBILE_WIDTH,
					height: mobileMeasured > 0 ? Math.max(mobileMeasured, MOBILE_HEIGHT) : Math.max(frame.height, MOBILE_HEIGHT),
					name: `${node.name || id} · Mobile`,
					component: false,
					dark: node.mode === "dark",
					fixed: false,
					signature: sig,
				};
				entries.push(mobile);
				byKey.set(mobileKey, mobile);
			}
		}
		state.entries = entries;
		state.byKey = byKey;
		if (state.active) scheduleDraw();
		scheduleWork(16);
	},
	reportHeight(id: string, mobile: boolean, height: number) {
		const key = `${id}:${mobile ? "m" : "d"}`;
		if (measuredHeights.get(key) === height) return;
		measuredHeights.set(key, height);
		const entry = state.byKey.get(key);
		if (entry && entry.height !== height) {
			entry.height = height;
			if (state.active) scheduleDraw();
			scheduleWork(32);
		}
	},
	mask(mounted: Set<string>, live: Set<string>, warm: Set<string>) {
		state.mounted = mounted;
		state.live = live;
		state.warm = warm;
		if (state.active) scheduleDraw();
	},
	setActive(active: boolean, view: View, overview: boolean) {
		state.view = view;
		const changed = state.active !== active || state.overview !== overview;
		state.active = active;
		state.overview = overview;
		if (changed || active) {
			if (state.frame) {
				cancelAnimationFrame(state.frame);
				state.frame = 0;
			}
			draw();
		}
		if (changed && active) scheduleWork(8);
	},
	setInteracting(interacting: boolean) {
		state.interacting = interacting;
		if (interacting) {
			clearTimeout(state.timer);
			state.timer = 0;
		} else {
			scheduleWork(state.active ? 60 : 1500);
		}
	},
	select(selection: string[]) {
		state.selection = selection;
		if (state.active) scheduleDraw();
	},
	setMoving(moving: Moving) {
		state.moving = moving;
		if (state.active) scheduleDraw();
	},
	paint(view: View) {
		state.view = view;
		if (state.active) {
			if (state.frame) {
				cancelAnimationFrame(state.frame);
				state.frame = 0;
			}
			draw();
		}
	},
	hit(x: number, y: number) {
		if (!state.active) return null;
		for (let index = state.entries.length - 1; index >= 0; index--) {
			const entry = state.entries[index];
			if (inDom(entry.id)) continue;
			if (x >= entry.x && x <= entry.x + entry.width && y >= entry.y && y <= entry.y + entry.height) return entry.id;
		}
		return null;
	},
	hitTitle(x: number, y: number) {
		if (!state.active || state.view.zoom < 0.15) return null;
		const titleHeight = 20 / state.view.zoom;
		for (let index = state.entries.length - 1; index >= 0; index--) {
			const entry = state.entries[index];
			if (inDom(entry.id)) continue;
			if (x >= entry.x && x <= entry.x + entry.width && y >= entry.y - titleHeight && y <= entry.y) return entry.id;
		}
		return null;
	},
	has(id: string, mobile: boolean) {
		return cache.has(`${state.path}:${id}:${mobile ? "m" : "d"}`);
	},
	count() {
		return state.entries.length;
	},
};
