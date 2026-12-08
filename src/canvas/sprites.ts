import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { isFixed, isResponsive } from "@/canvas/frame";
import type { Snapshot } from "@/lib/store";

type Photo = { src: string; background: string; fit: "cover" | "contain" | "fill" };
type View = { x: number; y: number; zoom: number };
type Item = {
	id: string;
	x: number;
	y: number;
	width: number;
	height: number;
	key: string;
	url: string;
	file: string;
	fit: Photo["fit"];
	background: string;
	order: number;
	stamp: number;
};
type Sprite = { image: ImageBitmap; x: number; y: number; width: number; height: number };
type Moving = { base: Record<string, { x: number; y: number }>; dx: number; dy: number } | null;
type Request = { token: string; key: string; level: number; url: string; file: string };
type Chunk = {
	canvas: HTMLCanvasElement | null;
	building: HTMLCanvasElement | null;
	items: Item[] | null;
	cursor: number;
	left: number;
	top: number;
	span: number;
	scale: number;
	pending: Set<string>;
	refresh: boolean;
	used: number;
	complete: boolean;
};
type Scene = { ids: string[]; snapshot: Snapshot; path: string; versions: Record<string, number> };

const LEVELS = [32, 96, 256, 512, 1024];
const LIMITS = [12000, 2048, 320, 96, 24];
export const SPRITE_MAX = 640;
const CHUNK = 1024;
const CHUNK_LIMIT = 32;
const CHUNK_BUDGET = 4;
const ATLAS_SIZES = [256, 64];
const ATLAS_COLUMNS = 16;
const CELL = 2048;
const WRAPPER = /^(size-full|w-full|h-full|bg-white|bg-neutral-200|overflow-hidden|overflow-clip|relative|block|flex)$/;
const IMAGE_CLASS = /^(size-full|w-full|h-full|max-w-none|block|object-cover|object-contain|object-fill)$/;

const photos = new WeakMap<Snapshot, Map<string, Photo | null>>();
const bitmaps = LEVELS.map(() => new Map<string, Sprite>());
const atlases = ATLAS_SIZES.map(() => [] as { image: ImageBitmap; keys: string[] }[]);
const loading = new Set<string>();
const failed = new Set<string>();
const waiting = new Map<string, Request>();

let queue: string[] | null = null;
let active = 0;
let activeHigh = 0;
let queryStamp = 0;
const chunks = new Map<string, Chunk>();
const canvasPool: HTMLCanvasElement[] = [];

function acquireCanvas() {
	const recycled = canvasPool.pop();
	if (recycled) {
		const ctx = recycled.getContext("2d");
		ctx?.clearRect(0, 0, CHUNK, CHUNK);
		return recycled;
	}
	const created = document.createElement("canvas");
	created.width = CHUNK;
	created.height = CHUNK;
	return created;
}

function recycleCanvas(canvas: HTMLCanvasElement) {
	if (canvasPool.length < 4) {
		canvasPool.push(canvas);
	} else {
		canvas.width = 0;
		canvas.height = 0;
	}
}

const state: {
	canvas: HTMLCanvasElement | null;
	scene: Scene | null;
	items: Item[];
	byId: Map<string, Item>;
	grid: Map<string, Item[]>;
	selection: string[];
	hidden: Set<string>;
	moving: Moving;
	movingIds: Set<string>;
	generation: number;
	view: View;
	size: { width: number; height: number };
	frame: number;
	drawn: number;
	primary: string;
	interacting: boolean;
	lastZoom: number;
	zooming: boolean;
} = {
	canvas: null,
	scene: null,
	items: [],
	byId: new Map(),
	grid: new Map(),
	selection: [],
	hidden: new Set(),
	moving: null,
	movingIds: new Set(),
	generation: 0,
	view: { x: 0, y: 0, zoom: 1 },
	size: { width: 0, height: 0 },
	frame: 0,
	drawn: 0,
	primary: "#3b82f6",
	interacting: false,
	lastZoom: 1,
	zooming: false,
};

let themeObserver: MutationObserver | null = null;

function readPrimary() {
	if (!state.canvas) return;
	const value = getComputedStyle(state.canvas).getPropertyValue("--primary").trim();
	if (value) state.primary = value;
}

export function photoOf(snapshot: Snapshot, id: string) {
	let cache = photos.get(snapshot);
	if (!cache) {
		cache = new Map();
		photos.set(snapshot, cache);
	}
	const cached = cache.get(id);
	if (cached !== undefined) return cached;
	let photo: Photo | null = null;
	let node = snapshot.nodes.get(id);
	if (isFixed(node) && !isResponsive(node) && node && !node.mode) {
		let background = "#fff";
		for (let depth = 0; node && depth < 4; depth++) {
			const names = node.class.split(/\s+/).filter(Boolean);
			if (node.text || Object.keys(node.style).length > 0) break;
			if (node.tag === "img") {
				const src = node.attrs.src;
				const full = names.includes("size-full") || (names.includes("w-full") && names.includes("h-full"));
				if (typeof src !== "string" || !/^assets\/.+\.(?:jpe?g|png)$/i.test(src) || !full || node.children.length > 0) break;
				if (
					names.some((name) => !IMAGE_CLASS.test(name)) ||
					Object.keys(node.attrs).some((name) => !["src", "alt", "loading", "decoding", "draggable"].includes(name))
				)
					break;
				let fit: Photo["fit"] = "fill";
				if (names.includes("object-cover")) fit = "cover";
				if (names.includes("object-contain")) fit = "contain";
				photo = { src, fit, background };
				break;
			}
			if (node.tag !== "div" || Object.keys(node.attrs).length > 0 || node.children.length !== 1 || names.some((name) => !WRAPPER.test(name))) break;
			if (names.includes("bg-neutral-200")) background = "var(--color-neutral-200)";
			if (names.includes("bg-white")) background = "#fff";
			node = snapshot.nodes.get(node.children[0]);
		}
	}
	cache.set(id, photo);
	return photo;
}

const oversized: Item[] = [];

function indexGrid(items: Item[]) {
	oversized.length = 0;
	const grid = new Map<string, Item[]>();
	for (const item of items) {
		const minX = Math.floor(item.x / CELL);
		const maxX = Math.floor((item.x + item.width) / CELL);
		const minY = Math.floor(item.y / CELL);
		const maxY = Math.floor((item.y + item.height) / CELL);
		if ((maxX - minX + 1) * (maxY - minY + 1) > 256) {
			oversized.push(item);
			continue;
		}
		for (let cy = minY; cy <= maxY; cy++) {
			for (let cx = minX; cx <= maxX; cx++) {
				const key = `${cx}:${cy}`;
				let bucket = grid.get(key);
				if (!bucket) {
					bucket = [];
					grid.set(key, bucket);
				}
				bucket.push(item);
			}
		}
	}
	return grid;
}

function queryGrid(left: number, top: number, right: number, bottom: number) {
	const minX = Math.floor(left / CELL);
	const maxX = Math.floor(right / CELL);
	const minY = Math.floor(top / CELL);
	const maxY = Math.floor(bottom / CELL);
	const stamp = ++queryStamp;
	const found: Item[] = [];
	for (let cy = minY; cy <= maxY; cy++) {
		for (let cx = minX; cx <= maxX; cx++) {
			const bucket = state.grid.get(`${cx}:${cy}`);
			if (!bucket) continue;
			for (const item of bucket) {
				if (item.stamp === stamp) continue;
				item.stamp = stamp;
				if (item.x >= right || item.y >= bottom || item.x + item.width <= left || item.y + item.height <= top) continue;
				found.push(item);
			}
		}
	}
	for (const item of oversized) {
		if (item.x < right && item.y < bottom && item.x + item.width > left && item.y + item.height > top) found.push(item);
	}
	return found.sort((a, b) => a.order - b.order);
}

function pump() {
	const generation = state.generation;
	const limit = state.interacting ? 2 : 4;
	while (active < limit && waiting.size > 0) {
		queue ??= [...waiting.keys()];
		const token = queue.pop();
		if (token === undefined) {
			queue = null;
			break;
		}
		const next = waiting.get(token);
		if (!next) continue;
		if (next.level >= 2 && activeHigh >= 2) continue;
		waiting.delete(token);
		const batch = [next];
		const atlasLimit = "__TAURI_INTERNALS__" in window ? (ATLAS_SIZES[next.level] ?? 0) : 0;
		for (let index = queue.length - 1; index >= 0 && batch.length < atlasLimit; index--) {
			const other = waiting.get(queue[index]);
			if (other?.level !== next.level) continue;
			waiting.delete(other.token);
			batch.push(other);
		}
		for (const request of batch) loading.add(request.token);
		active++;
		if (next.level >= 2) activeHigh++;
		const load = async () => {
			const level = bitmaps[next.level];
			if (atlasLimit > 0) {
				const cell = LEVELS[next.level];
				const buffer = await invoke<ArrayBuffer>("thumb_atlas", { paths: batch.map((request) => request.file), size: cell });
				const columns = Math.min(batch.length, ATLAS_COLUMNS);
				const sizes = new DataView(buffer);
				const image = await createImageBitmap(
					new ImageData(new Uint8ClampedArray(buffer, batch.length * 4), columns * cell, Math.ceil(batch.length / columns) * cell),
				);
				if (generation !== state.generation) {
					image.close();
					return;
				}
				const keys: string[] = [];
				batch.forEach((request, index) => {
					const width = sizes.getUint16(index * 4, true);
					const height = sizes.getUint16(index * 4 + 2, true);
					if (width === 0 || height === 0) {
						failed.add(request.token);
						return;
					}
					const insetX = width > 1 ? 0.5 : 0;
					const insetY = height > 1 ? 0.5 : 0;
					level.set(request.key, {
						image,
						x: (index % columns) * cell + insetX,
						y: Math.floor(index / columns) * cell + insetY,
						width: width - 2 * insetX,
						height: height - 2 * insetY,
					});
					keys.push(request.key);
				});
				const groups = atlases[next.level];
				groups.push({ image, keys });
				while ((level.size > LIMITS[next.level] || !keys.length) && groups.length) {
					const oldest = keys.length ? groups.shift() : groups.pop();
					if (!oldest) break;
					for (const key of oldest.keys) if (level.get(key)?.image === oldest.image) level.delete(key);
					oldest.image.close();
					if (!keys.length) break;
				}
			} else {
				const image = new Image();
				image.src = next.url;
				await image.decode();
				const ratio = Math.min(1, LEVELS[next.level] / Math.max(image.naturalWidth, image.naturalHeight));
				const bitmap = await createImageBitmap(image, {
					resizeWidth: Math.max(1, Math.round(image.naturalWidth * ratio)),
					resizeHeight: Math.max(1, Math.round(image.naturalHeight * ratio)),
				});
				if (generation !== state.generation) {
					bitmap.close();
					return;
				}
				level.set(next.key, { image: bitmap, x: 0, y: 0, width: bitmap.width, height: bitmap.height });
				if (level.size > LIMITS[next.level]) {
					const oldest = level.keys().next().value;
					if (oldest !== undefined) {
						level.get(oldest)?.image.close();
						level.delete(oldest);
					}
				}
			}
			for (const chunk of chunks.values()) {
				for (const request of batch) if (chunk.pending.delete(request.token)) chunk.refresh = true;
			}
			schedule();
		};
		void load()
			.catch(() => {
				if (generation === state.generation) for (const request of batch) failed.add(request.token);
			})
			.finally(() => {
				if (generation === state.generation) for (const request of batch) loading.delete(request.token);
				active--;
				if (next.level >= 2) activeHigh--;
				pump();
			});
	}
}

function schedule() {
	if (state.canvas && !state.frame) state.frame = requestAnimationFrame(draw);
}

function releaseChunk(chunk: Chunk) {
	if (chunk.canvas) {
		recycleCanvas(chunk.canvas);
		chunk.canvas = null;
	}
	if (chunk.building) {
		recycleCanvas(chunk.building);
		chunk.building = null;
	}
	chunk.items = null;
	chunk.pending.clear();
}

function clearChunks() {
	for (const chunk of chunks.values()) releaseChunk(chunk);
	chunks.clear();
}

function invalidateItem(item: Item) {
	for (const [id, chunk] of chunks) {
		if (item.x >= chunk.left + chunk.span || item.x + item.width <= chunk.left || item.y >= chunk.top + chunk.span || item.y + item.height <= chunk.top)
			continue;
		releaseChunk(chunk);
		chunks.delete(id);
	}
}

function drawItem(context: CanvasRenderingContext2D, item: Item, x: number, y: number, width: number, height: number, chunk?: Chunk) {
	let wanted = LEVELS.findIndex((level) => level >= Math.max(width, height));
	if (wanted < 0) wanted = LEVELS.length - 1;
	let bitmap = bitmaps[wanted].get(item.key);
	const token = `${wanted}:${item.key}`;
	if (!bitmap && !failed.has(token)) {
		chunk?.pending.add(token);
		if (!loading.has(token) && !waiting.has(token)) {
			queue = null;
			waiting.set(token, {
				token,
				key: item.key,
				level: wanted,
				url: `${item.url}${item.url.includes("?") ? "&" : "?"}w=${LEVELS[wanted]}`,
				file: item.file,
			});
		}
	}
	if (!bitmap) {
		for (let level = LEVELS.length - 1; level >= 0 && !bitmap; level--) bitmap = bitmaps[level].get(item.key);
	}
	context.fillStyle = item.background;
	context.fillRect(x, y, width, height);
	if (!bitmap) return;
	if (item.fit === "fill") {
		context.drawImage(bitmap.image, bitmap.x, bitmap.y, bitmap.width, bitmap.height, x, y, width, height);
		return;
	}
	const fitted = item.fit === "cover" ? Math.max(width / bitmap.width, height / bitmap.height) : Math.min(width / bitmap.width, height / bitmap.height);
	const sourceWidth = Math.min(bitmap.width, width / fitted);
	const sourceHeight = Math.min(bitmap.height, height / fitted);
	context.drawImage(
		bitmap.image,
		bitmap.x + (bitmap.width - sourceWidth) / 2,
		bitmap.y + (bitmap.height - sourceHeight) / 2,
		sourceWidth,
		sourceHeight,
		x + (width - sourceWidth * fitted) / 2,
		y + (height - sourceHeight * fitted) / 2,
		sourceWidth * fitted,
		sourceHeight * fitted,
	);
}

function stepBuild(chunk: Chunk, deadline: number): boolean {
	const items = chunk.items;
	if (!items) {
		chunk.complete = true;
		return true;
	}
	if (items.length === 0) {
		chunk.items = null;
		chunk.complete = true;
		return true;
	}
	if (!chunk.building) chunk.building = acquireCanvas();
	const context = chunk.building.getContext("2d");
	if (!context) {
		chunk.items = null;
		chunk.complete = true;
		return true;
	}
	context.fillStyle = "#fff";
	context.imageSmoothingQuality = "medium";
	const total = items.length;
	const step = chunk.scale >= 0.4 ? 4 : 16;
	while (chunk.cursor < total) {
		const end = Math.min(total, chunk.cursor + step);
		for (let i = chunk.cursor; i < end; i++) {
			const item = items[i];
			if (state.hidden.has(item.id) || state.movingIds.has(item.id)) continue;
			drawItem(
				context,
				item,
				(item.x - chunk.left) * chunk.scale,
				(item.y - chunk.top) * chunk.scale,
				item.width * chunk.scale,
				item.height * chunk.scale,
				chunk,
			);
		}
		chunk.cursor = end;
		if (chunk.cursor < total && performance.now() >= deadline) return false;
	}
	if (chunk.canvas && chunk.canvas !== chunk.building) recycleCanvas(chunk.canvas);
	chunk.canvas = chunk.building;
	chunk.building = null;
	chunk.items = null;
	chunk.complete = true;
	return true;
}

function draw() {
	state.frame = 0;
	const { canvas, scene, view } = state;
	const context = canvas?.getContext("2d");
	if (!canvas || !context) return;
	if (!scene || state.items.length === 0) {
		if (canvas.width || canvas.height) {
			canvas.width = 0;
			canvas.height = 0;
		}
		return;
	}
	const ratio = devicePixelRatio;
	const cssWidth = state.size.width || canvas.clientWidth;
	const cssHeight = state.size.height || canvas.clientHeight;
	const pixelWidth = Math.round(cssWidth * ratio);
	const pixelHeight = Math.round(cssHeight * ratio);
	if (pixelWidth === 0 || pixelHeight === 0) return;
	if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
		canvas.width = pixelWidth;
		canvas.height = pixelHeight;
	}
	context.setTransform(1, 0, 0, 1, 0, 0);
	context.clearRect(0, 0, canvas.width, canvas.height);
	const started = performance.now();
	const deadline = started + CHUNK_BUDGET;
	const scale = view.zoom * ratio;
	const originX = view.x * ratio;
	const originY = view.y * ratio;
	const depth = Math.floor(-Math.log2(scale));
	const span = CHUNK * 2 ** depth;
	const chunkScale = CHUNK / span;
	const firstX = Math.floor(-originX / scale / span);
	const firstY = Math.floor(-originY / scale / span);
	const lastX = Math.floor((canvas.width - originX) / scale / span);
	const lastY = Math.floor((canvas.height - originY) / scale / span);
	let incomplete = false;
	let worked = false;
	state.drawn++;
	context.imageSmoothingQuality = "medium";
	context.fillStyle = "#fff";
	const shiftedItems = state.movingIds;
	const direct = state.items.length <= 96;
	if (direct) {
		for (const item of state.items) {
			if (state.hidden.has(item.id) || shiftedItems.has(item.id)) continue;
			const x = item.x * scale + originX;
			const y = item.y * scale + originY;
			if (x >= pixelWidth || y >= pixelHeight || x + item.width * scale <= 0 || y + item.height * scale <= 0) continue;
			drawItem(context, item, x, y, item.width * scale, item.height * scale);
		}
	}
	const findParent = (cx: number, cy: number) => {
		for (let up = 1; up <= 5; up++) {
			const factor = 2 ** up;
			const parentX = Math.floor(cx / factor);
			const parentY = Math.floor(cy / factor);
			const parent = chunks.get(`${depth + up}:${parentX}:${parentY}`);
			if (parent?.canvas) return { parent, factor, parentX, parentY };
		}
		return null;
	};
	for (let cy = firstY; !direct && cy <= lastY; cy++) {
		for (let cx = firstX; cx <= lastX; cx++) {
			const id = `${depth}:${cx}:${cy}`;
			let chunk = chunks.get(id);
			const parentHit = !chunk?.canvas ? findParent(cx, cy) : null;
			if (chunk?.refresh && chunk.complete) {
				chunk.refresh = false;
				chunk.complete = false;
				chunk.cursor = 0;
				chunk.items = queryGrid(chunk.left, chunk.top, chunk.left + chunk.span, chunk.top + chunk.span);
				chunk.pending.clear();
			}
			if (!chunk) {
				if (!worked || performance.now() < deadline) {
					const left = cx * span;
					const top = cy * span;
					chunk = {
						canvas: null,
						building: null,
						items: queryGrid(left, top, left + span, top + span),
						cursor: 0,
						left,
						top,
						span,
						scale: chunkScale,
						pending: new Set(),
						refresh: false,
						used: state.drawn,
						complete: false,
					};
					chunks.set(id, chunk);
					worked = true;
					if (!stepBuild(chunk, deadline)) incomplete = true;
				} else {
					incomplete = true;
				}
			} else if (!chunk.complete) {
				if (!worked || performance.now() < deadline) {
					worked = true;
					if (!stepBuild(chunk, deadline)) incomplete = true;
				} else {
					incomplete = true;
				}
			}
			const left = Math.round(cx * span * scale + originX);
			const top = Math.round(cy * span * scale + originY);
			const width = Math.round((cx + 1) * span * scale + originX) - left;
			const height = Math.round((cy + 1) * span * scale + originY) - top;
			if (chunk) {
				chunk.used = state.drawn;
				if (chunk.canvas) {
					context.drawImage(chunk.canvas, left, top, width, height);
					continue;
				}
			}
			if (parentHit && parentHit.parent.canvas) {
				parentHit.parent.used = state.drawn;
				const cell = CHUNK / parentHit.factor;
				context.drawImage(
					parentHit.parent.canvas,
					(cx - parentHit.parentX * parentHit.factor) * cell,
					(cy - parentHit.parentY * parentHit.factor) * cell,
					cell,
					cell,
					left,
					top,
					width,
					height,
				);
			} else if (chunk?.building) {
				context.drawImage(chunk.building, left, top, width, height);
			}
		}
	}
	for (const id of shiftedItems) {
		const item = state.byId.get(id);
		const moving = state.moving;
		if (!item || !moving || state.hidden.has(id)) continue;
		drawItem(context, item, (item.x + moving.dx) * scale + originX, (item.y + moving.dy) * scale + originY, item.width * scale, item.height * scale);
	}
	if (chunks.size > CHUNK_LIMIT) {
		const idle = [...chunks].filter(([, chunk]) => chunk.used !== state.drawn).sort(([, a], [, b]) => a.used - b.used);
		for (const [id, chunk] of idle.slice(0, chunks.size - CHUNK_LIMIT)) {
			releaseChunk(chunk);
			chunks.delete(id);
		}
	}
	if (state.selection.length > 0) {
		context.beginPath();
		let count = 0;
		for (const id of state.selection) {
			if (state.hidden.has(id)) continue;
			const item = state.byId.get(id);
			if (!item) continue;
			const delta = shiftedItems.has(id) ? state.moving : null;
			context.rect((item.x + (delta?.dx ?? 0)) * scale + originX, (item.y + (delta?.dy ?? 0)) * scale + originY, item.width * scale, item.height * scale);
			count++;
		}
		if (count > 0) {
			context.strokeStyle = state.primary;
			context.lineWidth = 2 * ratio;
			context.stroke();
		}
	}
	pump();
	if (incomplete) schedule();
}

export const spriteLayer = {
	attach(canvas: HTMLCanvasElement | null) {
		if (canvas && state.canvas === canvas) return;
		state.canvas = canvas;
		themeObserver?.disconnect();
		themeObserver = null;
		if (canvas) {
			readPrimary();
			themeObserver = new MutationObserver(readPrimary);
			themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
		}
		schedule();
	},
	detach(canvas: HTMLCanvasElement | null) {
		if (!canvas || state.canvas !== canvas) return;
		state.canvas = null;
		themeObserver?.disconnect();
		themeObserver = null;
	},
	resize(width: number, height: number) {
		state.size = { width, height };
		schedule();
	},
	scene(scene: Scene) {
		const previous = state.scene;
		const same =
			previous?.snapshot === scene.snapshot &&
			previous.path === scene.path &&
			previous.versions === scene.versions &&
			previous.ids.length === scene.ids.length &&
			previous.ids.every((id, index) => id === scene.ids[index]);
		state.scene = scene;
		if (!same) {
			const neutral = scene.snapshot.tokens.find(([key]) => key === "--color-neutral-200")?.[1] ?? "#e5e5e5";
			state.items = scene.ids.flatMap((id, order) => {
				const frame = scene.snapshot.nodes.get(id)?.frame;
				const photo = photoOf(scene.snapshot, id);
				if (!frame || !photo) return [];
				const version = scene.versions[photo.src];
				const url = `${convertFileSrc(`${scene.path}/${photo.src}`, "thumb")}${version ? `?v=${version}` : ""}`;
				return [
					{
						id,
						order,
						x: frame.x,
						y: frame.y,
						width: frame.width,
						height: frame.height,
						key: url,
						url,
						file: `${scene.path}/${photo.src}`,
						fit: photo.fit,
						background: photo.background === "var(--color-neutral-200)" ? neutral : photo.background,
						stamp: 0,
					},
				];
			});
			state.byId = new Map(state.items.map((item) => [item.id, item]));
			state.grid = indexGrid(state.items);
			clearChunks();
			failed.clear();

			schedule();
		}
	},
	select(selection: string[]) {
		state.selection = selection;
		if (state.items.length > 0) schedule();
	},
	mask(hidden: Set<string>) {
		if (hidden.size === state.hidden.size && [...hidden].every((id) => state.hidden.has(id))) return;
		for (const id of new Set([...state.hidden, ...hidden])) {
			const item = state.byId.get(id);
			if (item && hidden.has(id) !== state.hidden.has(id)) invalidateItem(item);
		}
		state.hidden = hidden;
		schedule();
	},
	setMoving(moving: Moving) {
		state.moving = moving;
		const ids = new Set(Object.keys(moving?.base ?? {}).filter((id) => state.byId.has(id)));
		if (ids.size !== state.movingIds.size || [...ids].some((id) => !state.movingIds.has(id))) clearChunks();
		state.movingIds = ids;
		if (state.items.length) schedule();
	},
	setInteracting(interacting: boolean) {
		if (state.interacting === interacting) return;
		state.interacting = interacting;
		if (!interacting) {
			state.zooming = false;
			if (state.items.length > 0) schedule();
			pump();
		}
	},
	paint(view: View) {
		if (view.zoom !== state.lastZoom) {
			state.zooming = state.interacting;
			state.lastZoom = view.zoom;
		}
		state.view = view;
		if (state.items.length > 0) {
			if (state.frame) {
				cancelAnimationFrame(state.frame);
				state.frame = 0;
			}
			draw();
		}
	},
	hit(x: number, y: number) {
		const bucket = state.grid.get(`${Math.floor(x / CELL)}:${Math.floor(y / CELL)}`);
		if (!bucket) return null;
		for (let index = bucket.length - 1; index >= 0; index--) {
			const item = bucket[index];
			if (state.hidden.has(item.id)) continue;
			if (x >= item.x && x <= item.x + item.width && y >= item.y && y <= item.y + item.height) return item.id;
		}
		return null;
	},
};
