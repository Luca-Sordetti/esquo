import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { isFixed } from "@/canvas/frame";
import type { Snapshot } from "@/lib/store";

type Photo = { src: string; fit: "cover" | "contain" | "fill" };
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
	stamp: number;
};
type Sprite = { image: ImageBitmap; x: number; y: number; width: number; height: number };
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
	pending: Map<string, Item[]>;
	used: number;
	complete: boolean;
};
type Scene = { ids: string[]; snapshot: Snapshot; path: string; versions: Record<string, number> };

const LEVELS = [32, 96, 256, 512];
const LIMITS = [Infinity, 4000, 1200, 300];
export const SPRITE_MAX = 640;
const CHUNK = 1024;
const CHUNK_LIMIT = 32;
const CHUNK_BUDGET = 4;
const ATLAS_SIZES = [256, 64];
const ATLAS_COLUMNS = 16;
const CELL = 2048;
const WRAPPER = /^(size-full|w-full|h-full|bg-\S+|overflow-hidden|overflow-clip|relative|block|flex|contents)$/;

const photos = new WeakMap<Snapshot, Map<string, Photo | null>>();
const bitmaps = LEVELS.map(() => new Map<string, Sprite>());
const atlases: { image: ImageBitmap; keys: string[] }[] = [];
const loading = new Set<string>();
const failed = new Set<string>();
const waiting = new Map<string, Request>();
const arrived = new Set<string>();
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
	if (canvasPool.length < 16) {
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
	if (isFixed(node) && node?.kind !== undefined && !node.mode) {
		for (let depth = 0; node && depth < 4; depth++) {
			const names = node.class.split(/\s+/).filter(Boolean);
			if (node.text || Object.keys(node.style).length > 0) break;
			if (node.tag === "img") {
				const src = node.attrs.src;
				const full = names.includes("size-full") || (names.includes("w-full") && names.includes("h-full"));
				if (typeof src !== "string" || !src.startsWith("assets/") || !full || node.children.length > 0) break;
				let fit: Photo["fit"] = "fill";
				if (names.includes("object-cover")) fit = "cover";
				if (names.includes("object-contain")) fit = "contain";
				photo = { src, fit };
				break;
			}
			if (node.tag !== "div" || node.children.length !== 1 || names.some((name) => !WRAPPER.test(name))) break;
			node = snapshot.nodes.get(node.children[0]);
		}
	}
	cache.set(id, photo);
	return photo;
}

function indexGrid(items: Item[]) {
	const grid = new Map<string, Item[]>();
	for (const item of items) {
		const minX = Math.floor(item.x / CELL);
		const maxX = Math.floor((item.x + item.width) / CELL);
		const minY = Math.floor(item.y / CELL);
		const maxY = Math.floor((item.y + item.height) / CELL);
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
	return found;
}

function pump() {
	if (state.interacting && bitmaps[0].size >= state.items.length) return;
	const limit = state.interacting ? 2 : 4;
	while (active < limit && waiting.size > 0) {
		queue ??= [...waiting.keys()];
		const token = queue.pop();
		if (token === undefined) {
			queue = null;
			continue;
		}
		const next = waiting.get(token);
		if (!next) continue;
		if ((state.interacting && next.level >= 1) || (next.level >= 2 && activeHigh >= 2)) {
			if (queue.length === 0) {
				queue = null;
				break;
			}
			continue;
		}
		waiting.delete(token);
		const batch = [next];
		const atlasLimit = next.level < ATLAS_SIZES.length ? ATLAS_SIZES[next.level] : 0;
		for (let index = queue.length - 1; atlasLimit > 0 && index >= 0 && batch.length < atlasLimit; index--) {
			const other = waiting.get(queue[index]);
			if (other?.level !== next.level) continue;
			waiting.delete(other.token);
			batch.push(other);
		}
		for (const request of batch) loading.add(request.token);
		active++;
		if (next.level >= 2) activeHigh++;
		const loaded =
			atlasLimit > 0
				? invoke<ArrayBuffer>("thumb_atlas", { paths: batch.map((request) => request.file), size: LEVELS[next.level] }).then(async (buffer) => {
						const cell = LEVELS[next.level];
						const columns = Math.min(batch.length, ATLAS_COLUMNS);
						const sizes = new DataView(buffer);
						const rows = Math.ceil(batch.length / columns);
						const pixels = new Uint8ClampedArray(buffer, batch.length * 4);
						const image = await createImageBitmap(new ImageData(pixels, columns * cell, rows * cell));
						const level = bitmaps[next.level];
						const keys: string[] = [];
						batch.forEach((request, index) => {
							const width = sizes.getUint16(index * 4, true);
							const height = sizes.getUint16(index * 4 + 2, true);
							if (width === 0 || height === 0) return failed.add(request.token);
							const x = (index % columns) * cell + 0.5;
							const y = Math.floor(index / columns) * cell + 0.5;
							level.set(request.key, { image, x, y, width: width - 1, height: height - 1 });
							keys.push(request.key);
							arrived.add(request.token);
						});
						if (next.level === 1) {
							atlases.push({ image, keys });
							while (level.size > LIMITS[1] && atlases.length > 1) {
								const oldest = atlases.shift();
								if (!oldest) break;
								for (const key of oldest.keys) {
									if (level.get(key)?.image === oldest.image) level.delete(key);
								}
								oldest.image.close();
							}
						}
					})
				: new Promise<void>((resolve, reject) => {
						const image = new Image();
						image.src = next.url;
						image
							.decode()
							.then(() => createImageBitmap(image))
							.then((bitmap) => {
								const level = bitmaps[next.level];
								level.set(next.key, { image: bitmap, x: 0, y: 0, width: bitmap.width, height: bitmap.height });
								arrived.add(next.token);
								if (level.size > LIMITS[next.level]) {
									const oldest = level.keys().next().value;
									if (oldest !== undefined) {
										level.get(oldest)?.image.close();
										level.delete(oldest);
									}
								}
								resolve();
							})
							.catch(reject);
					});
		loaded
			.then(() => {
				schedule();
			})
			.catch(() => {
				for (const request of batch) failed.add(request.token);
			})
			.finally(() => {
				for (const request of batch) loading.delete(request.token);
				active--;
				if (next.level >= 2) activeHigh--;
				pump();
			});
	}
}

function schedule() {
	if (!state.frame) state.frame = requestAnimationFrame(draw);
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

function drawItem(context: CanvasRenderingContext2D, chunk: Chunk, item: Item) {
	const x = Math.round((item.x - chunk.left) * chunk.scale);
	const y = Math.round((item.y - chunk.top) * chunk.scale);
	const width = Math.round((item.x + item.width - chunk.left) * chunk.scale) - x;
	const height = Math.round((item.y + item.height - chunk.top) * chunk.scale) - y;
	let wanted = LEVELS.findIndex((level) => level >= width);
	if (wanted < 0) wanted = LEVELS.length - 1;
	let bitmap = bitmaps[wanted].get(item.key);
	const token = `${wanted}:${item.key}`;
	if (!bitmap && !failed.has(token)) {
		let waiters = chunk.pending.get(token);
		if (!waiters) {
			waiters = [];
			chunk.pending.set(token, waiters);
		}
		waiters.push(item);
		if (!loading.has(token)) {
			queue = null;
			waiting.delete(token);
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
	if (!bitmap || item.fit !== "cover") context.fillRect(x, y, width, height);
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
		for (let i = chunk.cursor; i < end; i++) drawItem(context, chunk, items[i]);
		chunk.cursor = end;
		if (chunk.cursor < total && performance.now() >= deadline) return false;
	}
	if (chunk.canvas && chunk.canvas !== chunk.building) recycleCanvas(chunk.canvas);
	chunk.canvas = chunk.building;
	chunk.building = null;
	chunk.items = null;
	chunk.complete = true;
	if (waiting.size > 16000) {
		for (const [token, req] of waiting) {
			if (waiting.size <= 16000) break;
			if (req.level > 0) waiting.delete(token);
		}
	}
	return true;
}

function patchChunk(chunk: Chunk, deadline: number): boolean {
	if (chunk.pending.size === 0) return true;
	const target = chunk.canvas ?? chunk.building;
	const context = target?.getContext("2d");
	if (!context) return true;
	context.fillStyle = "#fff";
	context.imageSmoothingQuality = "medium";
	for (const [token, items] of chunk.pending) {
		if (!arrived.has(token) && !failed.has(token)) continue;
		chunk.pending.delete(token);
		if (failed.has(token)) continue;
		for (const item of items) drawItem(context, chunk, item);
		if (performance.now() >= deadline) return false;
	}
	return true;
}

function draw() {
	state.frame = 0;
	const { canvas, scene, view } = state;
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
	}
	context.setTransform(1, 0, 0, 1, 0, 0);
	context.clearRect(0, 0, canvas.width, canvas.height);
	if (!scene || state.items.length === 0) return;
	const started = performance.now();
	const deadline = started + CHUNK_BUDGET;
	const scale = view.zoom * ratio;
	const originX = Math.round(view.x * ratio);
	const originY = Math.round(view.y * ratio);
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
	for (let cy = firstY; cy <= lastY; cy++) {
		for (let cx = firstX; cx <= lastX; cx++) {
			const id = `${depth}:${cx}:${cy}`;
			let chunk = chunks.get(id);
			const parentHit = !chunk?.canvas ? findParent(cx, cy) : null;
			if (!chunk) {
				if (state.zooming && parentHit) {
					// Reuse cached parent chunk while zooming; exact depth builds once zoom settles.
				} else if (!worked || performance.now() < deadline) {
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
						pending: new Map(),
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
				if (state.zooming && parentHit) {
					// Reuse cached parent chunk while zooming.
				} else if (!worked || performance.now() < deadline) {
					worked = true;
					if (!stepBuild(chunk, deadline)) incomplete = true;
				} else {
					incomplete = true;
				}
			} else if (arrived.size > 0 && chunk.pending.size > 0 && !state.zooming) {
				if (performance.now() < deadline) {
					if (!patchChunk(chunk, deadline)) incomplete = true;
				} else {
					incomplete = true;
				}
			}
			const left = Math.round(cx * span * scale) + originX;
			const top = Math.round(cy * span * scale) + originY;
			const width = Math.round((cx + 1) * span * scale) + originX - left;
			const height = Math.round((cy + 1) * span * scale) + originY - top;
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
	if (!incomplete && arrived.size > 0) {
		let anyPending = false;
		for (const chunk of chunks.values()) {
			if (chunk.pending.size > 0) {
				anyPending = true;
				break;
			}
		}
		if (!anyPending) arrived.clear();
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
			const left = Math.round(item.x * scale) + originX;
			const top = Math.round(item.y * scale) + originY;
			context.rect(left, top, Math.round((item.x + item.width) * scale) + originX - left, Math.round((item.y + item.height) * scale) + originY - top);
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
			state.items = scene.ids.flatMap((id) => {
				const frame = scene.snapshot.nodes.get(id)?.frame;
				const photo = photoOf(scene.snapshot, id);
				if (!frame || !photo) return [];
				const version = scene.versions[photo.src];
				const url = `${convertFileSrc(`${scene.path}/${photo.src}`, "thumb")}${version ? `?v=${version}` : ""}`;
				return [
					{
						id,
						x: frame.x,
						y: frame.y,
						width: frame.width,
						height: frame.height,
						key: url,
						url,
						file: `${scene.path}/${photo.src}`,
						fit: photo.fit,
						stamp: 0,
					},
				];
			});
			state.byId = new Map(state.items.map((item) => [item.id, item]));
			state.grid = indexGrid(state.items);
			clearChunks();
			failed.clear();
			arrived.clear();
			schedule();
		}
	},
	select(selection: string[]) {
		state.selection = selection;
		if (state.items.length > 0) schedule();
	},
	mask(hidden: Set<string>) {
		state.hidden = hidden;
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
