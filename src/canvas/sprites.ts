import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { isFixed } from "@/canvas/frame";
import type { Snapshot } from "@/lib/store";

type Photo = { src: string; fit: "cover" | "contain" | "fill" };
type View = { x: number; y: number; zoom: number };
type Item = { id: string; x: number; y: number; width: number; height: number; key: string; url: string; file: string; fit: Photo["fit"] };
type Sprite = { image: ImageBitmap; x: number; y: number; width: number; height: number };
type Request = { token: string; key: string; level: number; url: string; file: string };
type Chunk = { canvas: HTMLCanvasElement | null; pending: boolean; tick: number; built: number; used: number };
type Scene = { ids: string[]; snapshot: Snapshot; path: string; versions: Record<string, number>; selection: string[] };

const LEVELS = [32, 96, 256];
const LIMITS = [Infinity, 4000, 1200];
export const SPRITE_MAX = LEVELS[2];
const CHUNK = 1024;
const CHUNK_LIMIT = 64;
const ATLAS = 256;
const ATLAS_COLUMNS = 16;
const WRAPPER = /^(size-full|w-full|h-full|bg-\S+|overflow-hidden|overflow-clip|relative|block|flex|contents)$/;

const photos = new WeakMap<Snapshot, Map<string, Photo | null>>();
const bitmaps = LEVELS.map(() => new Map<string, Sprite>());
const loading = new Set<string>();
const failed = new Set<string>();
const waiting = new Map<string, Request>();
let queue: string[] | null = null;
let active = 0;
const chunks = new Map<string, Chunk>();
const state: {
	canvas: HTMLCanvasElement | null;
	scene: Scene | null;
	items: Item[];
	byId: Map<string, Item>;
	view: View;
	size: { width: number; height: number };
	frame: number;
	tick: number;
	drawn: number;
} = { canvas: null, scene: null, items: [], byId: new Map(), view: { x: 0, y: 0, zoom: 1 }, size: { width: 0, height: 0 }, frame: 0, tick: 0, drawn: 0 };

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

function pump() {
	while (active < 12 && waiting.size > 0) {
		queue ??= [...waiting.keys()];
		const token = queue.pop();
		if (token === undefined) {
			queue = null;
			continue;
		}
		const next = waiting.get(token);
		if (!next) continue;
		waiting.delete(token);
		const batch = [next];
		for (let index = queue.length - 1; next.level === 0 && index >= 0 && batch.length < ATLAS; index--) {
			const other = waiting.get(queue[index]);
			if (other?.level !== 0) continue;
			waiting.delete(other.token);
			batch.push(other);
		}
		for (const request of batch) loading.add(request.token);
		active++;
		const loaded =
			next.level === 0
				? invoke<ArrayBuffer>("thumb_atlas", { paths: batch.map((request) => request.file), size: LEVELS[0] }).then(async (buffer) => {
						const sizes = new DataView(buffer);
						const rows = Math.ceil(batch.length / ATLAS_COLUMNS);
						const pixels = new Uint8ClampedArray(buffer, batch.length * 4);
						const image = await createImageBitmap(new ImageData(pixels, ATLAS_COLUMNS * LEVELS[0], rows * LEVELS[0]));
						batch.forEach((request, index) => {
							const width = sizes.getUint16(index * 4, true);
							const height = sizes.getUint16(index * 4 + 2, true);
							if (width === 0 || height === 0) return failed.add(request.token);
							const x = (index % ATLAS_COLUMNS) * LEVELS[0] + 0.5;
							const y = Math.floor(index / ATLAS_COLUMNS) * LEVELS[0] + 0.5;
							bitmaps[0].set(request.key, { image, x, y, width: width - 1, height: height - 1 });
						});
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
				state.tick++;
				schedule();
			})
			.catch(() => {
				for (const request of batch) failed.add(request.token);
			})
			.finally(() => {
				for (const request of batch) loading.delete(request.token);
				active--;
				pump();
			});
	}
}

function schedule() {
	if (!state.frame) state.frame = requestAnimationFrame(draw);
}

function build(chunk: Chunk, left: number, top: number, span: number, scale: number) {
	const right = left + span;
	const bottom = top + span;
	let context: CanvasRenderingContext2D | null = null;
	chunk.pending = false;
	chunk.tick = state.tick;
	chunk.built = performance.now();
	for (const item of state.items) {
		if (item.x >= right || item.y >= bottom || item.x + item.width <= left || item.y + item.height <= top) continue;
		if (!context) {
			chunk.canvas ??= document.createElement("canvas");
			chunk.canvas.width = CHUNK;
			chunk.canvas.height = CHUNK;
			context = chunk.canvas.getContext("2d");
			if (!context) return;
			context.fillStyle = "#fff";
			context.imageSmoothingQuality = "medium";
		}
		const x = Math.round((item.x - left) * scale);
		const y = Math.round((item.y - top) * scale);
		const width = Math.round((item.x + item.width - left) * scale) - x;
		const height = Math.round((item.y + item.height - top) * scale) - y;
		let wanted = LEVELS.findIndex((level) => level >= width);
		if (wanted < 0) wanted = LEVELS.length - 1;
		let bitmap = bitmaps[wanted].get(item.key);
		const token = `${wanted}:${item.key}`;
		if (!bitmap && !failed.has(token)) {
			chunk.pending = true;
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
		if (!bitmap) continue;
		if (item.fit === "fill") {
			context.drawImage(bitmap.image, bitmap.x, bitmap.y, bitmap.width, bitmap.height, x, y, width, height);
			continue;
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
	if (!context) chunk.canvas = null;
	while (waiting.size > 4000) waiting.delete(waiting.keys().next().value as string);
}

function draw() {
	state.frame = 0;
	const { canvas, scene, view } = state;
	const context = canvas?.getContext("2d");
	if (!canvas || !context) return;
	const ratio = devicePixelRatio;
	const pixelWidth = Math.round(state.size.width * ratio);
	const pixelHeight = Math.round(state.size.height * ratio);
	if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
		canvas.width = pixelWidth;
		canvas.height = pixelHeight;
	}
	context.setTransform(1, 0, 0, 1, 0, 0);
	context.clearRect(0, 0, canvas.width, canvas.height);
	if (!scene || state.items.length === 0) return;
	const started = performance.now();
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
	let builds = 0;
	let incomplete = false;
	state.drawn++;
	context.imageSmoothingQuality = "medium";
	for (let cy = firstY; cy <= lastY; cy++) {
		for (let cx = firstX; cx <= lastX; cx++) {
			const id = `${depth}:${cx}:${cy}`;
			let chunk = chunks.get(id);
			const stale = chunk?.pending && chunk.tick !== state.tick && started - chunk.built > 250;
			if (!chunk || stale) {
				if (builds === 0 || performance.now() - started < 6) {
					chunk ??= { canvas: null, pending: false, tick: 0, built: 0, used: 0 };
					chunks.set(id, chunk);
					build(chunk, cx * span, cy * span, span, chunkScale);
					builds++;
				} else incomplete = true;
			}
			if (chunk?.pending) incomplete = true;
			const left = Math.round(cx * span * scale) + originX;
			const top = Math.round(cy * span * scale) + originY;
			const width = Math.round((cx + 1) * span * scale) + originX - left;
			const height = Math.round((cy + 1) * span * scale) + originY - top;
			if (chunk) {
				chunk.used = state.drawn;
				if (chunk.canvas) context.drawImage(chunk.canvas, left, top, width, height);
				continue;
			}
			for (let up = 1; up <= 4; up++) {
				const factor = 2 ** up;
				const parentX = Math.floor(cx / factor);
				const parentY = Math.floor(cy / factor);
				const parent = chunks.get(`${depth + up}:${parentX}:${parentY}`);
				if (!parent) continue;
				const cell = CHUNK / factor;
				if (parent.canvas)
					context.drawImage(parent.canvas, (cx - parentX * factor) * cell, (cy - parentY * factor) * cell, cell, cell, left, top, width, height);
				break;
			}
		}
	}
	if (chunks.size > CHUNK_LIMIT) {
		const idle = [...chunks].filter(([, chunk]) => chunk.canvas && chunk.used !== state.drawn).sort(([, a], [, b]) => a.used - b.used);
		for (const [id] of idle.slice(0, chunks.size - CHUNK_LIMIT)) chunks.delete(id);
	}
	if (scene.selection.length > 0) {
		context.beginPath();
		for (const id of scene.selection) {
			const item = state.byId.get(id);
			if (!item) continue;
			const left = Math.round(item.x * scale) + originX;
			const top = Math.round(item.y * scale) + originY;
			context.rect(left, top, Math.round((item.x + item.width) * scale) + originX - left, Math.round((item.y + item.height) * scale) + originY - top);
		}
		context.strokeStyle = getComputedStyle(canvas).getPropertyValue("--primary") || "#3b82f6";
		context.lineWidth = 2 * ratio;
		context.stroke();
	}
	pump();
	if (incomplete) schedule();
}

export const spriteLayer = {
	attach(canvas: HTMLCanvasElement | null) {
		state.canvas = canvas;
		schedule();
	},
	resize(width: number, height: number) {
		state.size = { width, height };
		schedule();
	},
	scene(scene: Scene) {
		const previous = state.scene;
		state.scene = scene;
		const same =
			previous?.snapshot === scene.snapshot &&
			previous.path === scene.path &&
			previous.versions === scene.versions &&
			previous.ids.length === scene.ids.length &&
			previous.ids.every((id, index) => id === scene.ids[index]);
		if (!same) {
			state.items = scene.ids.flatMap((id) => {
				const frame = scene.snapshot.nodes.get(id)?.frame;
				const photo = photoOf(scene.snapshot, id);
				if (!frame || !photo) return [];
				const version = scene.versions[photo.src];
				const url = `${convertFileSrc(`${scene.path}/${photo.src}`, "thumb")}${version ? `?v=${version}` : ""}`;
				return [
					{ id, x: frame.x, y: frame.y, width: frame.width, height: frame.height, key: url, url, file: `${scene.path}/${photo.src}`, fit: photo.fit },
				];
			});
			state.byId = new Map(state.items.map((item) => [item.id, item]));
			chunks.clear();
			failed.clear();
		}
		schedule();
	},
	paint(view: View) {
		state.view = view;
		schedule();
	},
	hit(x: number, y: number) {
		for (let index = state.items.length - 1; index >= 0; index--) {
			const item = state.items[index];
			if (x >= item.x && x <= item.x + item.width && y >= item.y && y <= item.y + item.height) return item.id;
		}
		return null;
	},
};
