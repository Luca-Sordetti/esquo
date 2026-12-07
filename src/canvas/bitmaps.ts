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
const TARGET_BITMAP_SCALE = 0.56;
const BITMAP_LIMIT = 140;
const MAX_CACHE_PIXELS = 48_000_000;
const IMAGE_CACHE_LIMIT = 400;

const BASE_CSS = `html,body{margin:0;overflow:hidden}textarea{overflow:clip!important}[class*="overflow-auto"],[class*="overflow-scroll"]{overflow:clip!important}[class*="overflow-x-auto"],[class*="overflow-x-scroll"]{overflow-x:clip!important}[class*="overflow-y-auto"],[class*="overflow-y-scroll"]{overflow-y:clip!important}.h-screen,.h-svh,.h-dvh,.h-lvh{height:var(--screen-h)}.min-h-screen,.min-h-svh,.min-h-dvh,.min-h-lvh{min-height:var(--screen-h)}.max-h-screen,.max-h-svh,.max-h-dvh,.max-h-lvh{max-height:var(--screen-h)}[data-screen] #root{display:flex;flex-direction:column;min-height:var(--screen-h)}[data-screen] #root>*{flex:1 0 auto}.w-screen{width:var(--screen-w)}.min-w-screen{min-width:var(--screen-w)}`;

const serializer = new XMLSerializer();
const cache = new Map<string, Cached>();
const inlinedImages = new Map<string, Promise<string | null>>();
export const measuredHeights = new Map<string, number>();

const state: {
	canvas: HTMLCanvasElement | null;
	snapshot: Snapshot | null;
	path: string;
	versions: Record<string, number>;
	css: string | null;
	cleanCss: string;
	cleanCssSource: string;
	entries: Entry[];
	byKey: Map<string, Entry>;
	selection: string[];
	moving: Moving;
	mounted: Set<string>;
	live: Set<string>;
	active: boolean;
	lod: boolean;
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
	entries: [],
	byKey: new Map(),
	selection: [],
	moving: null,
	mounted: new Set(),
	live: new Set(),
	active: false,
	lod: false,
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

function getCleanCss(css: string) {
	if (state.cleanCssSource === css) return state.cleanCss;
	state.cleanCssSource = css;
	state.cleanCss = `${BASE_CSS}\n${css}`.replace(/@import url\([^)]*\)[^;]*;/g, "").replaceAll("]]>", "");
	return state.cleanCss;
}

async function rasterize(entry: Entry, snapshot: Snapshot, css: string, path: string, versions: Record<string, number>) {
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
	}

	const width = entry.width;
	if (!entry.fixed) {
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
			measuredHeights.set(entry.key, measured);
			entry.height = entry.component ? measured : Math.max(root.frame.height, measured, entry.mobile ? MOBILE_HEIGHT : 0);
		}
	}
	const height = entry.height;
	const screenHeight = entry.mobile ? MOBILE_HEIGHT : entry.fixed ? root.frame.height : 900;
	const xhtml = serializer.serializeToString(element);
	const cleanCss = getCleanCss(css);
	const darkAttr = entry.dark ? ' class="dark"' : "";
	const screenAttr = entry.fixed ? ' data-screen=""' : "";
	const bg = entry.component ? "transparent" : entry.dark ? "#0d0d0f" : "#ffffff";
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><style><![CDATA[${cleanCss}]]></style><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml"${darkAttr}${screenAttr} style="--screen-h:${screenHeight}px;--screen-w:${width}px;width:${width}px;height:${height}px;overflow:hidden;background:${bg}"><div id="root">${xhtml}</div></div></foreignObject></svg>`;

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
			// WebKit starts decoding embedded data: images inside SVG <foreignObject> on the first drawImage.
			for (let pass = 0; pass < 2; pass++) {
				await new Promise((resolve) => setTimeout(resolve, 120));
				ctx.clearRect(0, 0, targetW, targetH);
				ctx.drawImage(img, 0, 0, targetW, targetH);
			}
		}
		const bitmap = await createImageBitmap(offscreen);
		offscreen.width = 0;
		offscreen.height = 0;
		return bitmap;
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
		existing.width === entry.width &&
		existing.height === entry.height &&
		existing.dark === entry.dark
	);
}

function pickNext(): Entry | null {
	const css = state.css;
	if (!css || state.entries.length === 0) return null;
	const { view, size } = state;
	const centerX = size.width > 0 ? (size.width / 2 - view.x) / view.zoom : 0;
	const centerY = size.height > 0 ? (size.height / 2 - view.y) / view.zoom : 0;
	let best: Entry | null = null;
	let bestDist = Infinity;
	for (const entry of state.entries) {
		if (isFresh(entry, css)) continue;
		const dist = Math.hypot(entry.x + entry.width / 2 - centerX, entry.y + entry.height / 2 - centerY);
		if (dist < bestDist) {
			bestDist = dist;
			best = entry;
		}
	}
	return best;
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
	let image: ImageBitmap | null = null;
	try {
		image = await rasterize(next, snapshot, css, path, versions);
	} finally {
		state.busy = false;
	}
	if (image) {
		const key = `${path}:${next.key}`;
		const previous = cache.get(key);
		if (previous && previous.image !== image) previous.image.close();
		cache.set(key, {
			signature: next.signature,
			css,
			width: next.width,
			height: next.height,
			pixels: image.width * image.height,
			dark: next.dark,
			image,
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
	scheduleWork(state.active ? 8 : 32);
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
		const hasDom = !state.lod && state.mounted.has(entry.id);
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
				context.fillText(label, left, top - 8 * ratio);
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
					fixed: true,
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
	mask(mounted: Set<string>, live: Set<string>) {
		state.mounted = mounted;
		state.live = live;
		if (state.active) scheduleDraw();
	},
	setActive(active: boolean, view?: View, lod = false) {
		if (view) state.view = view;
		const changed = state.active !== active || state.lod !== lod;
		state.active = active;
		state.lod = lod;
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
			scheduleWork(32);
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
			if (!state.lod && state.mounted.has(entry.id)) continue;
			if (x >= entry.x && x <= entry.x + entry.width && y >= entry.y && y <= entry.y + entry.height) return entry.id;
		}
		return null;
	},
	hitTitle(x: number, y: number) {
		if (!state.active || state.view.zoom < 0.15) return null;
		const titleHeight = 20 / state.view.zoom;
		for (let index = state.entries.length - 1; index >= 0; index--) {
			const entry = state.entries[index];
			if (!state.lod && state.mounted.has(entry.id)) continue;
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
