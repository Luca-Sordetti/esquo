import { convertFileSrc } from "@tauri-apps/api/core";
import { toSvg } from "html-to-image";
import { BookmarkPlusIcon } from "@/components/icons";
import { MoonIcon, SunIcon, ThumbsDownIcon, ThumbsUpIcon } from "@/components/icons";
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { agentColors } from "@/agent/chat";
import { canvasWidth, isFixed, isResponsive, measuredHeights, MOBILE_GAP, MOBILE_HEIGHT, MOBILE_WIDTH } from "@/canvas/geometry";
import { useComments } from "@/canvas/comments";
import { LayoutGrid } from "@/canvas/grid";
import { canvasCss, designCss, loadDesignCss, useDesignCss } from "@/canvas/styles";
import { TileContent } from "@/canvas/tile";
import { audit } from "@/canvas/audit";
import { consistency } from "@/canvas/consistency";
import { toVector } from "@/canvas/vector";
import { attachShaders, freezeShaders, SHADER_STYLE } from "@/canvas/shaders";
import { api, errorMessage, type Op } from "@/lib/api";
import { type Override, pageOf, type PropDef, resolveProps, type Snapshot, snapshotOf, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { cropDrag, startCrop } from "@/canvas/crop";
import { t } from "@/lib/i18n";

export type WheelInput = { deltaX: number; deltaY: number; zoom: boolean; pinch: boolean; clientX: number; clientY: number };
export type PanInput = { phase: "start" | "move" | "end"; x: number; y: number };

const svgNamespace = "http://www.w3.org/2000/svg";

export { canvasWidth, isFixed, isResponsive, MOBILE_GAP, MOBILE_HEIGHT, MOBILE_WIDTH } from "@/canvas/geometry";

export const pointer: {
	client: { x: number; y: number } | null;
	at: (() => { x: number; y: number }) | null;
	toClient: ((worldX: number, worldY: number) => { x: number; y: number }) | null;
	toWorld: ((clientX: number, clientY: number) => { x: number; y: number }) | null;
} = { client: null, at: null, toClient: null, toWorld: null };

const srcDoc = `<!doctype html><html><head><meta charset="utf-8" /><style>html,body{margin:0;overflow:hidden}textarea{overflow:clip!important}[class*="overflow-auto"],[class*="overflow-scroll"]{overflow:clip!important}[class*="overflow-x-auto"],[class*="overflow-x-scroll"]{overflow-x:clip!important}[class*="overflow-y-auto"],[class*="overflow-y-scroll"]{overflow-y:clip!important}body{user-select:none;-webkit-user-select:none;cursor:default}[data-commenting],[data-commenting] *{cursor:crosshair!important}[data-selection-box]{position:fixed;pointer-events:none;z-index:2147483647;box-shadow:inset 0 0 0 var(--selection,2px) #3b82f6}.h-screen,.h-svh,.h-dvh,.h-lvh{height:var(--screen-h)}.min-h-screen,.min-h-svh,.min-h-dvh,.min-h-lvh{min-height:var(--screen-h)}.max-h-screen,.max-h-svh,.max-h-dvh,.max-h-lvh{max-height:var(--screen-h)}[data-screen] #root{display:flex;flex-direction:column;min-height:var(--screen-h)}[data-screen] #root>*{flex:1 0 auto}.w-screen{width:var(--screen-w)}.min-w-screen{min-width:var(--screen-w)}[contenteditable]{user-select:text;-webkit-user-select:text;cursor:text;outline:var(--selection,2px) solid #3b82f6 !important;outline-offset:var(--selection,2px)}${SHADER_STYLE}</style><style id="design"></style></head><body><div id="root"></div></body></html>`;

type Context = {
	snapshot: Snapshot;
	selected: string | null;
	selection: string[];
	part: string | null;
	assets: string;
	versions: Record<string, number>;
	svg: boolean;
	depth: number;
	thumb?: number;
	instance?: string;
	overrides?: Record<string, Override>;
};

export function build(doc: Document, id: string, context: Context): Element | null {
	const node = context.snapshot.nodes.get(id);
	if (!node || context.depth > 64) return null;
	if (node.tag === "instance") {
		const component = node.component ? context.snapshot.nodes.get(node.component) : undefined;
		if (!component) return null;
		const overrides = resolveProps(component.id, (component.props ?? {}) as Record<string, PropDef>, node.props ?? {}, node.overrides ?? {});
		const element = build(doc, component.id, { ...context, depth: context.depth + 1, instance: id, overrides });
		if (element && context.selection.includes(id) && !(id === context.selected && context.part)) element.setAttribute("data-selected", "");
		return element;
	}
	if (!context.overrides && node.props && node.kind === "component")
		return build(doc, id, { ...context, overrides: resolveProps(id, node.props as Record<string, PropDef>, {}, {}) });
	const patch = context.overrides?.[id];
	if (patch?.hidden) return null;
	const svg = context.svg || node.tag === "svg";
	const element = svg ? doc.createElementNS(svgNamespace, node.tag) : doc.createElement(node.tag);
	element.setAttribute("data-id", context.instance ?? id);
	element.setAttribute("data-node", id);
	const className = patch?.class ?? node.class;
	if (className) element.setAttribute("class", className);
	for (const [key, value] of Object.entries({ ...node.attrs, ...patch?.attrs })) {
		if (value === false || value === null || value === undefined || key.toLowerCase().startsWith("on")) continue;
		const text = value === true ? "" : String(value);
		const version = context.versions[text];
		let resolved = text;
		if (text.startsWith("assets/") && context.thumb && node.tag === "img" && key === "src")
			resolved = `${convertFileSrc(`${context.assets}/${text}`, "thumb")}?w=${context.thumb}${version ? `&v=${version}` : ""}`;
		else if (text.startsWith("assets/")) resolved = convertFileSrc(`${context.assets}/${text}`) + (version ? `?v=${version}` : "");
		element.setAttribute(key, resolved);
	}
	for (const [key, value] of Object.entries(node.style)) {
		(element as HTMLElement).style.setProperty(
			key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`),
			String(value),
		);
	}
	const highlighted = context.instance ? context.instance === context.selected && id === context.part : context.depth > 0 && context.selection.includes(id);
	if (highlighted) element.setAttribute("data-selected", "");
	const text = patch?.text ?? node.text;
	if (text) element.append(text);
	for (const child of node.children) {
		const built = build(doc, child, { ...context, svg, depth: context.depth + 1 });
		if (built) element.append(built);
	}
	return element;
}

const signatures = new WeakMap<Snapshot, Map<string, { versions: Record<string, number>; text: string; ids: Set<string> }>>();

export function contentSignature(snapshot: Snapshot, id: string, versions: Record<string, number>) {
	let cache = signatures.get(snapshot);
	if (!cache) {
		cache = new Map();
		signatures.set(snapshot, cache);
	}
	const cached = cache.get(id);
	if (cached?.versions === versions) return cached;
	const ids = new Set<string>();
	const parts: string[] = [];
	const walk = (nodeId: string) => {
		const node = snapshot.nodes.get(nodeId);
		if (!node || ids.has(nodeId)) return;
		ids.add(nodeId);
		const { frame: _frame, page: _page, parent: _parent, ...content } = node;
		parts.push(JSON.stringify(content));
		if (node.component) walk(node.component);
		for (const child of node.children) walk(child);
	};
	walk(id);
	const content = parts.join("\n");
	const stamps = Object.entries(versions).filter(([path]) => content.includes(path));
	const entry = { versions, text: `${content}#${stamps.join()}`, ids };
	cache.set(id, entry);
	return entry;
}

export function startMove(event: React.PointerEvent<HTMLElement>, id: string, zoom: number) {
	if (event.button !== 0) return;
	const handle = event.currentTarget;
	const start = { x: event.clientX, y: event.clientY };
	const { selection: current, snapshot: latest, select } = useStore.getState();
	const frames = new Map(
		(current.includes(id) ? current : [id]).flatMap((other) => {
			const box = latest.nodes.get(other)?.frame;
			return box && latest.roots.includes(other) ? [[other, box] as const] : [];
		}),
	);
	const base = Object.fromEntries([...frames].map(([other, box]) => [other, { x: box.x, y: box.y }]));
	const outlines = [...frames].map(([other, box]) => {
		const node = latest.nodes.get(other);
		const shown = document.querySelector<HTMLElement>(`[data-frame="${other}"]`)?.offsetHeight;
		const mobile = document.querySelector<HTMLElement>(`[data-mobile="${other}"]`)?.offsetHeight ?? MOBILE_HEIGHT;
		return { x: box.x, y: box.y, width: canvasWidth(node), height: Math.max(shown || box.height, isResponsive(node) ? mobile : 0) };
	});
	const toWorld = (x: number, y: number) => pointer.toWorld?.(x, y) ?? { x: x / zoom, y: y / zoom };
	const origin = toWorld(start.x, start.y);
	let moved = false;
	let copy = false;
	let last = start;
	let shown = "";
	let frame = 0;
	const offset = () => {
		const current = toWorld(last.x, last.y);
		return { dx: current.x - origin.x, dy: current.y - origin.y };
	};
	const show = () => {
		const { dx, dy } = offset();
		const state = `${copy}:${dx}:${dy}`;
		if (state === shown) return;
		shown = state;
		if (copy) useStore.setState({ moving: null, ghost: outlines.map((box) => ({ ...box, x: box.x + dx, y: box.y + dy })) });
		else useStore.setState({ moving: { base, dx, dy }, ghost: null });
	};
	const follow = () => {
		show();
		frame = requestAnimationFrame(follow);
	};
	const key = (next: KeyboardEvent) => {
		if (next.key !== "Alt") return;
		copy = next.altKey;
		if (moved) show();
	};
	handle.setPointerCapture(event.pointerId);
	const move = (next: PointerEvent) => {
		last = { x: next.clientX, y: next.clientY };
		copy = next.altKey;
		if (!moved && Math.hypot(next.clientX - start.x, next.clientY - start.y) > 3) {
			moved = true;
			follow();
		}
	};
	const up = async (next: PointerEvent) => {
		handle.removeEventListener("pointermove", move);
		handle.removeEventListener("pointerup", up);
		window.removeEventListener("keydown", key);
		window.removeEventListener("keyup", key);
		cancelAnimationFrame(frame);
		if (!moved) return select(id, null, next.shiftKey || next.metaKey);
		last = { x: next.clientX, y: next.clientY };
		const dx = Math.round(offset().dx);
		const dy = Math.round(offset().dy);
		const { project, page } = useStore.getState();
		if (!project || (dx === 0 && dy === 0)) return useStore.setState({ moving: null, ghost: null });
		if (next.altKey) {
			const boxes = [...frames.values()];
			const left = Math.min(...boxes.map((box) => box.x));
			const top = Math.min(...boxes.map((box) => box.y));
			const right = Math.max(...boxes.map((box) => box.x + box.width));
			const bottom = Math.max(...boxes.map((box) => box.y + box.height));
			const copies = await api
				.pasteFrames(project.id, [...frames.keys()], project.id, page ?? pageOf(latest, id), [(left + right) / 2 + dx, (top + bottom) / 2 + dy])
				.catch((error) => {
					toast.add({ title: t("Could not duplicate the frame"), description: errorMessage(error), type: "error" });
					return [];
				});
			useStore.setState({ ghost: null });
			if (copies.length > 0) useStore.getState().selectMany(copies);
			return;
		}
		const report = await api
			.applyOps(
				project.id,
				[...frames].map(([other, box]) => ({ op: "update", id: other, frame: { ...box, x: box.x + dx, y: box.y + dy } })),
			)
			.catch((error) => ({ applied: [], failed: [{ index: 0, error: errorMessage(error) }] }));
		for (const failed of report.failed) toast.add({ title: t("Could not move the frame"), description: failed.error, type: "error" });
		if (report.failed.length > 0) useStore.setState({ moving: null });
	};
	handle.addEventListener("pointermove", move);
	handle.addEventListener("pointerup", up);
	window.addEventListener("keydown", key);
	window.addEventListener("keyup", key);
}

type Row = { label: string; value: string; swatch?: string; title?: string };

function readColor(color: string) {
	const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
	if (!context) return null;
	context.fillStyle = color;
	context.fillRect(0, 0, 1, 1);
	const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
	if (alpha === 0) return null;
	const hex = `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
	return { hex: alpha < 255 ? `${hex} ${Math.round((alpha / 255) * 100)}%` : hex, swatch: color };
}

function sides(top: string, right: string, bottom: string, left: string) {
	const [t, r, b, l] = [top, right, bottom, left].map((value) => String(Math.round(parseFloat(value) * 100) / 100));
	if (t === r && r === b && b === l) return t;
	if (t === b && r === l) return `${t} ${r}`;
	return `${t} ${r} ${b} ${l}`;
}

export function computedRows(element: HTMLElement) {
	const style = getComputedStyle(element);
	const rect = element.getBoundingClientRect();
	const families = style.fontFamily.split(",").map((family) => family.trim().replace(/^["']|["']$/g, ""));
	const typography: Row[] = [
		{ label: "Font", value: families[0] ?? "", title: style.fontFamily },
		{ label: "Weight", value: style.fontWeight },
		{ label: "Size", value: `${parseFloat(style.fontSize)} / ${style.lineHeight === "normal" ? "normal" : parseFloat(style.lineHeight)}` },
	];
	if (style.letterSpacing !== "normal") typography.push({ label: "Tracking", value: style.letterSpacing });
	const color = readColor(style.color);
	if (color) typography.push({ label: "Color", value: color.hex, swatch: color.swatch });

	const layout: Row[] = [
		{ label: "Size", value: `${Math.round(rect.width * 100) / 100} × ${Math.round(rect.height * 100) / 100}` },
		{ label: "Position", value: `${Math.round(rect.left * 100) / 100}, ${Math.round(rect.top * 100) / 100}` },
		{ label: "Display", value: style.display },
		{ label: "Padding", value: sides(style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft) },
		{ label: "Margin", value: sides(style.marginTop, style.marginRight, style.marginBottom, style.marginLeft) },
	];
	if (style.display.includes("flex") || style.display.includes("grid"))
		layout.push({ label: "Gap", value: (style.rowGap === style.columnGap ? style.rowGap : `${style.rowGap} ${style.columnGap}`).replace(/px/g, "") });

	const fill: Row[] = [];
	const background = readColor(style.backgroundColor);
	if (background) fill.push({ label: "Background", value: background.hex, swatch: background.swatch });
	if (style.backgroundImage !== "none") fill.push({ label: "Image", value: style.backgroundImage, title: style.backgroundImage });
	const border = parseFloat(style.borderTopWidth) > 0 ? readColor(style.borderTopColor) : null;
	if (border) fill.push({ label: "Border", value: `${parseFloat(style.borderTopWidth)} ${style.borderTopStyle} ${border.hex}`, swatch: border.swatch });
	const radius = sides(style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius);
	if (radius !== "0") fill.push({ label: "Radius", value: radius });
	if (style.opacity !== "1") fill.push({ label: "Opacity", value: `${Math.round(parseFloat(style.opacity) * 100)}%` });
	if (style.boxShadow !== "none") fill.push({ label: "Shadow", value: style.boxShadow, title: style.boxShadow });

	return [
		{ title: "Typography", rows: typography },
		{ title: "Layout", rows: layout },
		{ title: "Fill", rows: fill },
	].filter((group) => group.rows.length > 0);
}

let captures = Promise.resolve();

export async function capture(
	id: string,
	format: "png" | "jpeg" = "png",
	pixelRatio = 1,
	mobile = false,
	options: { measure?: boolean; audit?: boolean; consistency?: boolean; vector?: boolean; project?: string } = {},
) {
	const previous = captures;
	let release = () => {};
	captures = new Promise((resolve) => {
		release = resolve;
		setTimeout(resolve, 30000);
	});
	await previous;
	const state = useStore.getState();
	const project = options.project ? state.tabs.find((tab) => tab.id === options.project) : state.project;
	const snapshot = options.project && options.project !== state.project?.id ? snapshotOf(options.project) : state.snapshot;
	if (!snapshot) {
		release();
		throw new Error("The project is not open");
	}
	let rootId = id;
	while (snapshot.nodes.get(rootId)?.parent) rootId = snapshot.nodes.get(rootId)?.parent ?? "";
	const root = snapshot.nodes.get(rootId);
	if (!root?.frame || !project) {
		release();
		throw new Error(`No node \`${id}\` on the canvas`);
	}
	let viewport = isFixed(root) ? root.frame.height : 900;
	if (mobile) viewport = MOBILE_HEIGHT;
	const frameWidth = mobile ? MOBILE_WIDTH : root.frame.width;
	const frame = document.createElement("iframe");
	frame.srcdoc = srcDoc;
	Object.assign(frame.style, { position: "fixed", left: "-100000px", top: "0", width: `${frameWidth}px`, height: `${viewport}px`, border: "0" });
	const loaded = new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
	document.body.append(frame);
	try {
		await loaded;
		const doc = frame.contentDocument;
		const mount = doc?.getElementById("root");
		if (!doc || !mount) throw new Error("Could not render the frame");
		doc.documentElement.style.setProperty("--screen-h", `${viewport}px`);
		doc.documentElement.toggleAttribute("data-screen", isFixed(root));
		doc.documentElement.classList.toggle("dark", root.mode === "dark");
		doc.documentElement.style.setProperty("--screen-w", `${frameWidth}px`);
		const design = doc.getElementById("design");
		if (design) design.textContent = await loadDesignCss(snapshot);
		const element = build(doc, rootId, {
			snapshot,
			selected: null,
			selection: [],
			part: null,
			assets: project.path,
			versions: useStore.getState().assetVersions,
			svg: false,
			depth: 0,
		}) as HTMLElement | null;
		if (!element) throw new Error("The frame is empty");
		for (const image of element.querySelectorAll("img")) image.loading = "eager";
		mount.replaceChildren(element);
		const target = rootId === id ? element : doc.querySelector<HTMLElement>(`[data-node="${id}"], [data-id="${id}"]`);
		if (!target) throw new Error(`No node \`${id}\` in its frame`);
		await new Promise((resolve) => setTimeout(resolve, 500));
		const pending = [...doc.images].filter((image) => !image.complete);
		await Promise.race([
			Promise.all(
				pending.map(
					(image) =>
						new Promise((resolve) => {
							image.addEventListener("load", resolve, { once: true });
							image.addEventListener("error", resolve, { once: true });
						}),
				),
			),
			new Promise((resolve) => setTimeout(resolve, 5000)),
		]);
		if (options.audit) return JSON.stringify([...audit(target), ...(options.consistency ? consistency(snapshot, id) : [])]);
		if (options.measure) {
			const origin = target.getBoundingClientRect();
			const round = (value: number) => Math.round(value * 100) / 100;
			const elements = [target, ...target.querySelectorAll<HTMLElement>("*")].filter((element) => !element.parentElement?.closest("svg"));
			const lines = elements.slice(0, 600).map((element) => {
				const rect = element.getBoundingClientRect();
				const own = [...element.childNodes]
					.filter((child) => child.nodeType === 3)
					.map((child) => child.textContent ?? "")
					.join(" ")
					.replace(/\s+/g, " ")
					.trim();
				const rows = computedRows(element)
					.flatMap((group) => {
						if (group.title === "Typography")
							return own ? group.rows.map((row) => (row.label === "Size" ? { ...row, label: "Font size" } : row)) : [];
						return group.rows.filter((row) => row.label !== "Size" && row.label !== "Position");
					})
					.map((row) => {
						if (row.label !== "Shadow") return row;
						const layers = row.value.split(/,(?![^(]*\))/).filter((layer) => !layer.includes("rgba(0, 0, 0, 0)"));
						return { ...row, value: layers.join(",").trim() };
					})
					.filter((row) => !["", "0", "normal"].includes(row.value) && !(row.label === "Display" && ["block", "inline"].includes(row.value)))
					.map((row) => `${row.label} ${row.value}`);
				const node = element.getAttribute("data-node") ?? "";
				const instance = element.getAttribute("data-id");
				const head = `${node}${instance && instance !== node ? ` (instance ${instance})` : ""} <${element.tagName.toLowerCase()}> x=${round(rect.left - origin.left)} y=${round(rect.top - origin.top)} w=${round(rect.width)} h=${round(rect.height)}`;
				return [head, ...rows, ...(own ? [JSON.stringify(own.slice(0, 80))] : [])].join(" · ");
			});
			if (elements.length > 600) lines.push(`… ${elements.length - 600} more elements: call get_computed on a deeper id`);
			return lines.join("\n");
		}
		const frozen = await freezeShaders(target, pixelRatio);
		const inlined = new Map<string, Promise<string | null>>();
		const inline = (src: string) => {
			if (src.startsWith("data:")) return Promise.resolve(null);
			let data = inlined.get(src);
			if (!data) {
				const url = URL.parse(src);
				const local = url?.protocol === "asset:" || url?.hostname === "asset.localhost";
				data = url ? api.imageData(project.id, local ? decodeURIComponent(url.pathname.slice(1)) : src).catch(() => null) : Promise.resolve(null);
				inlined.set(src, data);
			}
			return data;
		};
		const elements = [target, ...target.querySelectorAll<HTMLElement>("*")];
		await Promise.all(
			elements.map(async (element) => {
				if (element instanceof (doc.defaultView?.HTMLImageElement ?? HTMLImageElement) && element.currentSrc) {
					const data = await inline(element.currentSrc);
					if (!data) return;
					const source = new Image();
					source.src = data;
					await source.decode().catch(() => undefined);
					const fit = Math.min(
						1,
						Math.max(
							(element.offsetWidth * pixelRatio) / (source.naturalWidth || 1),
							(element.offsetHeight * pixelRatio) / (source.naturalHeight || 1),
						),
					);
					const scaled = document.createElement("canvas");
					scaled.width = Math.max(1, Math.round(source.naturalWidth * fit));
					scaled.height = Math.max(1, Math.round(source.naturalHeight * fit));
					const context = scaled.getContext("2d", { willReadFrequently: true });
					context?.drawImage(source, 0, 0, scaled.width, scaled.height);
					const pixels = context?.getImageData(0, 0, scaled.width, scaled.height).data ?? [];
					let opaque = true;
					for (let index = 3; index < pixels.length; index += 4) {
						if (pixels[index] === 255) continue;
						opaque = false;
						break;
					}
					element.removeAttribute("srcset");
					element.src = scaled.toDataURL(opaque ? "image/jpeg" : "image/png", 0.92);
					await element.decode().catch(() => undefined);
				}
				const background = doc.defaultView?.getComputedStyle(element).backgroundImage ?? "none";
				if (!background.includes("url(")) return;
				let next = background;
				for (const [, src] of background.matchAll(/url\("?([^")]+)"?\)/g)) {
					const data = await inline(src);
					if (data) next = next.replace(src, data);
				}
				element.style.backgroundImage = next;
			}),
		);
		if (options.vector)
			return toVector(target, (element) => {
				const node = snapshot.nodes.get(element.getAttribute("data-node") ?? element.getAttribute("data-id") ?? "");
				return node?.name || element.tagName.toLowerCase();
			});
		for (const element of /Chrome|Edg\//.test(navigator.userAgent) ? [] : elements) {
			const shadow = doc.defaultView?.getComputedStyle(element).boxShadow;
			if (!shadow || shadow === "none") continue;
			element.style.boxShadow = shadow
				.split(/,(?![^(]*\))/)
				.map((layer) => layer.replace(/(-?[\d.]+px)\s+(-?[\d.]+)px/, (_match, x: string, y: string) => `${x} ${-Number(y)}px`))
				.join(",");
		}
		const width = rootId === id ? frameWidth : Math.max(target.offsetWidth, 1);
		let height = Math.max(target.offsetHeight, 1);
		if (rootId === id && isFixed(root)) height = mobile ? Math.max(height, viewport) : viewport;
		const transparent = format === "png" && (rootId !== id || root.kind === "component");
		const color = doc.defaultView?.getComputedStyle(element).backgroundColor;
		const background = !color || color === "rgba(0, 0, 0, 0)" ? "#ffffff" : color;
		const scale = Math.min(pixelRatio, 8000 / height);
		const canvas = document.createElement("canvas");
		canvas.width = Math.round(width * scale);
		canvas.height = Math.round(height * scale);
		const svg = await toSvg(target, {
			width: canvas.width,
			height: canvas.height,
			style: { width: `${width}px`, height: `${height}px`, zoom: String(canvas.width / width) },
			backgroundColor: transparent ? undefined : background,
			imagePlaceholder: "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
		});
		const image = new Image();
		image.src = svg;
		await image.decode();
		const context = canvas.getContext("2d");
		const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
		const draw = () => {
			if (!context) return "";
			context.clearRect(0, 0, canvas.width, canvas.height);
			if (!transparent) {
				context.fillStyle = background;
				context.fillRect(0, 0, canvas.width, canvas.height);
			}
			context.drawImage(image, 0, 0, canvas.width, canvas.height);
			if (!probe) return "";
			probe.canvas.width = 64;
			probe.canvas.height = Math.max(1, Math.round((64 * canvas.height) / canvas.width));
			probe.drawImage(canvas, 0, 0, probe.canvas.width, probe.canvas.height);
			return probe.getImageData(0, 0, probe.canvas.width, probe.canvas.height).data.join();
		};
		const first = draw();
		let previous = first;
		let stable = 0;
		for (let attempt = 0; (inlined.size > 0 || frozen > 0) && attempt < 50 && stable < 2; attempt++) {
			await new Promise((resolve) => setTimeout(resolve, 100));
			const current = draw();
			stable = current !== first && current === previous ? stable + 1 : 0;
			previous = current;
		}
		const url = canvas.toDataURL(`image/${format}`, 0.92);
		return url.slice(url.indexOf(",") + 1);
	} finally {
		frame.remove();
		release();
	}
}

export async function renderHtml(html: string, width: number, height: number) {
	const previous = captures;
	let release = () => {};
	captures = new Promise((resolve) => {
		release = resolve;
		setTimeout(resolve, 30000);
	});
	await previous;
	const frame = document.createElement("iframe");
	frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8" /><style>html,body{margin:0;overflow:hidden}${SHADER_STYLE}</style></head><body>${html}</body></html>`;
	Object.assign(frame.style, { position: "fixed", left: "-100000px", top: "0", width: `${width}px`, height: `${height}px`, border: "0" });
	const loaded = new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
	document.body.append(frame);
	try {
		await loaded;
		const doc = frame.contentDocument;
		const target = doc?.body.firstElementChild as HTMLElement | null;
		if (!doc || !target) throw new Error("Nothing to render");
		await Promise.race([
			Promise.all([...doc.images].map((image) => image.decode().catch(() => undefined))),
			new Promise((resolve) => setTimeout(resolve, 5000)),
		]);
		await doc.fonts.ready;
		await freezeShaders(target);
		const image = new Image();
		image.src = await toSvg(target, { width, height, imagePlaceholder: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" });
		await image.decode();
		const canvas = document.createElement("canvas");
		canvas.width = Math.round(width);
		canvas.height = Math.round(height);
		const context = canvas.getContext("2d");
		if (!context) throw new Error("Could not render the slide");
		for (let pass = 0; pass < 3; pass++) {
			if (pass > 0) await new Promise((resolve) => setTimeout(resolve, 150));
			context.clearRect(0, 0, canvas.width, canvas.height);
			context.drawImage(image, 0, 0, canvas.width, canvas.height);
		}
		const url = canvas.toDataURL("image/png");
		return url.slice(url.indexOf(",") + 1);
	} finally {
		frame.remove();
		release();
	}
}

export const Frame = memo(function Frame({
	id,
	zoom,
	onWheel,
	onPan,
	onMenu,
	interactive,
	onActivate,
	mobile = false,
}: {
	id: string;
	zoom: number;
	interactive: boolean;
	onActivate: (id: string) => void;
	mobile?: boolean;
	onWheel: (input: WheelInput) => void;
	onPan: (input: PanInput) => void;
	onMenu: (point: { x: number; y: number }) => void;
}) {
	const ref = useRef<HTMLIFrameElement>(null);
	const [ready, setReady] = useState<Document | null>(null);
	const [painted, setPainted] = useState<Document | null>(null);
	const showEditor = interactive && painted !== null && painted === ref.current?.contentDocument;
	const project = useStore((state) => state.project);
	const frameKey = `${id}:${mobile ? "m" : "d"}`;
	const [contentHeight, setContentHeight] = useState(() => measuredHeights(project?.id ?? "").get(frameKey) ?? 0);
	const [background, setBackground] = useState("");
	const snapshot = useStore((state) => state.snapshot);
	const assetVersions = useStore((state) => state.assetVersions);
	const select = useStore((state) => state.select);
	const setSignalDraft = useStore((state) => state.setSignalDraft);
	const wheel = useRef(onWheel);
	wheel.current = onWheel;
	const pan = useRef(onPan);
	pan.current = onPan;
	const menu = useRef(onMenu);
	menu.current = onMenu;
	const activation = useRef(onActivate);
	activation.current = onActivate;
	const previewClick = useRef<{ owner: string; node: string | null; at: number; x: number; y: number } | null>(null);
	const pendingEdit = useRef<{ owner: string; node: string } | null>(null);
	const typing = useRef(false);
	const origin = useRef({ left: 0, top: 0 });
	const root = snapshot.nodes.get(id);
	const cursor = useStore((state) => Object.values(state.cursors).find((item) => item.root === id));
	const agent = cursor && agentColors[cursor.slot % agentColors.length];
	const moving = useStore((state) => (state.moving?.base[id] ? state.moving : null));
	const commenting = useComments((state) => state.active);
	const content = contentSignature(snapshot, id, assetVersions);
	const picked = useStore((state) => state.selection.includes(id));
	const markKey = useStore((state) => {
		let marks = "";
		for (const item of state.selection) {
			if (content.ids.has(item)) marks += marks ? `,${item}` : item;
		}
		const inner = state.selected && content.ids.has(state.selected) ? `${state.selected}:${state.part ?? ""}` : "";
		return `${marks}#${inner}`;
	});
	const hasSelection = markKey !== "#";

	useEffect(() => {
		if (!interactive) {
			setReady(null);
			setPainted(null);
			pendingEdit.current = null;
			typing.current = false;
		}
	}, [interactive]);

	useLayoutEffect(() => {
		const mount = ready?.getElementById("root");
		if (!interactive || !mount) return;
		const observer = new ResizeObserver(() => {
			const measured = mount.offsetHeight;
			if (measured > 0) setContentHeight(measured);
		});
		observer.observe(mount);
		return () => observer.disconnect();
	}, [ready, interactive]);

	useLayoutEffect(() => {
		ready?.documentElement.toggleAttribute("data-commenting", commenting);
	}, [ready, commenting]);

	useLayoutEffect(() => {
		if (hasSelection) ready?.documentElement.style.setProperty("--selection", `${2 / zoom}px`);
	}, [ready, zoom, hasSelection]);

	const syncBackground = () => {
		const frame = ref.current;
		const design = root?.kind === "component" ? null : frame?.contentDocument?.getElementById("root")?.firstElementChild;
		const color = design ? (frame?.contentWindow?.getComputedStyle(design).backgroundColor ?? "") : "";
		const next = color === "rgba(0, 0, 0, 0)" ? "" : color;
		setBackground((current) => (current === next ? current : next));
	};

	useLayoutEffect(() => {
		const html = ref.current?.contentDocument?.documentElement;
		if (!ready || !html || !root?.frame) return;
		let screenHeight = isFixed(root) ? root.frame.height : 900;
		if (mobile) screenHeight = MOBILE_HEIGHT;
		html.style.setProperty("--screen-h", `${screenHeight}px`);
		html.toggleAttribute("data-screen", isFixed(root));
		html.classList.toggle("dark", root.mode === "dark");
		html.style.setProperty("--screen-w", `${mobile ? MOBILE_WIDTH : root.frame.width}px`);
	}, [ready, mobile, root?.kind, root?.frame?.width, root?.frame?.height, root?.mode]);

	useDesignCss((state) => state.version);
	const css = designCss(snapshot);

	useLayoutEffect(() => {
		const design = ref.current?.contentDocument?.getElementById("design");
		if (ready && design && css !== null) {
			const next = canvasCss(css);
			if (design.textContent !== next) design.textContent = next;
		}
	}, [ready, css]);

	const signature = content.text;

	useLayoutEffect(() => {
		const frame = ref.current;
		const doc = frame?.contentDocument;
		if (!ready || !frame || !doc) return;
		return attachShaders(doc, frame);
	}, [ready]);

	useLayoutEffect(() => {
		const doc = ref.current?.contentDocument;
		const mount = doc?.getElementById("root");
		if (!ready || !doc || !mount || typing.current || css === null) return;
		const element = build(doc, id, {
			snapshot,
			selected: null,
			selection: [],
			part: null,
			assets: project?.path ?? "",
			versions: assetVersions,
			svg: false,
			depth: 0,
		});
		if (element) {
			const loaded = new Map<string, HTMLImageElement[]>();
			for (const image of mount.querySelectorAll("img")) {
				if (!image.complete || image.naturalWidth === 0) continue;
				const same = loaded.get(image.src);
				if (same) same.push(image);
				else loaded.set(image.src, [image]);
			}
			for (const image of element.querySelectorAll("img")) {
				image.loading = "eager";
				const kept = loaded.get(image.src)?.pop();
				if (!kept) continue;
				for (const name of kept.getAttributeNames()) if (!image.hasAttribute(name)) kept.removeAttribute(name);
				for (const name of image.getAttributeNames()) {
					const value = image.getAttribute(name) ?? "";
					if (kept.getAttribute(name) !== value) kept.setAttribute(name, value);
				}
				image.replaceWith(kept);
			}
		}
		mount.replaceChildren(...(element ? [element] : []));
		syncBackground();
		let cancelled = false;
		let paintFrame = 0;
		const reveal = () => {
			if (cancelled) return;
			paintFrame = requestAnimationFrame(() => {
				setPainted(doc);
				const edit = pendingEdit.current;
				if (edit) {
					pendingEdit.current = null;
					requestAnimationFrame(() =>
						doc
							.querySelector(`[data-id="${CSS.escape(edit.owner)}"][data-node="${CSS.escape(edit.node)}"]`)
							?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })),
					);
				}
			});
		};
		if (painted !== doc) {
			const images = Array.from(doc.images).filter((image) => image.hasAttribute("src"));
			const decoded = Promise.all(images.map((image) => image.decode().catch(() => undefined)));
			decoded.then(reveal);
			var fallback = window.setTimeout(reveal, 500);
		}
		return () => {
			cancelled = true;
			cancelAnimationFrame(paintFrame);
			clearTimeout(fallback);
		};
	}, [ready, signature, id, project?.path, css === null]);

	useLayoutEffect(() => {
		const mount = ready?.getElementById("root");
		if (!mount || !ready || !hasSelection) return;
		const { selection, selected, part } = useStore.getState();
		const boxes = selection.flatMap((owner) => {
			if (!content.ids.has(owner)) return [];
			const instancePart = selected === owner ? part : null;
			let selector = `[data-id="${CSS.escape(owner)}"]`;
			if (instancePart) selector += `[data-node="${CSS.escape(instancePart)}"]`;
			const target = mount.querySelector(selector);
			if (!target || (target === mount.firstElementChild && owner === id)) return [];
			target.setAttribute("data-selected", "");
			const box = ready.createElement("div");
			box.setAttribute("data-selection-box", "");
			ready.body.append(box);
			return [{ target, box }];
		});
		const place = () => {
			for (const { target, box } of boxes) {
				const rect = target.getBoundingClientRect();
				Object.assign(box.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
			}
		};
		if (boxes.length > 0) place();
		const observer = new ResizeObserver(place);
		if (boxes.length > 0) observer.observe(mount);
		for (const { target } of boxes) observer.observe(target);
		return () => {
			observer.disconnect();
			for (const { target, box } of boxes) {
				target.removeAttribute("data-selected");
				box.remove();
			}
		};
	}, [ready, signature, markKey, id, css === null]);

	function handleLoad() {
		const frame = ref.current;
		const doc = frame?.contentDocument;
		const view = frame?.contentWindow as (Window & typeof globalThis) | null;
		if (!frame || !doc || !view) return;
		const toParent = (event: MouseEvent) => {
			const rect = frame.getBoundingClientRect();
			const scale = rect.width / frame.offsetWidth;
			return { x: rect.left + event.clientX * scale, y: rect.top + event.clientY * scale };
		};
		doc.addEventListener("click", (event) => {
			const previous = previewClick.current;
			if (
				previous &&
				performance.now() - previous.at < 450 &&
				previous.node === (event.target as Element).closest("[data-node]")?.getAttribute("data-node")
			) {
				previewClick.current = null;
				(event.target as Element).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
			}
			event.preventDefault();
			const target = (event.target as Element).closest("[data-id]");
			const owner = target?.getAttribute("data-id") ?? id;
			if (useComments.getState().active) {
				const rect = (target ?? doc.querySelector(`[data-id="${id}"]`))?.getBoundingClientRect();
				useComments.setState({
					draft: { root: id, node: owner, mobile, dx: event.clientX - (rect?.left ?? 0), dy: event.clientY - (rect?.top ?? 0) },
					open: null,
				});
				return;
			}
			const node = target?.getAttribute("data-node");
			select(owner, node && node !== owner ? node : null, event.shiftKey || event.metaKey);
		});
		doc.addEventListener("contextmenu", (event) => {
			event.preventDefault();
			if (typing.current) return;
			const target = (event.target as Element).closest("[data-id]");
			const owner = target?.getAttribute("data-id") ?? id;
			if (!useStore.getState().selection.includes(owner)) select(owner);
			menu.current(toParent(event));
		});
		doc.addEventListener("pointerdown", (event) => {
			if (event.target instanceof view.HTMLImageElement && cropDrag(event, event.target)) return;
			if (event.button !== 1) return;
			event.preventDefault();
			pan.current({ phase: "start", ...toParent(event) });
		});
		doc.addEventListener("pointermove", (event) => {
			if (event.buttons & 4) pan.current({ phase: "move", ...toParent(event) });
		});
		doc.addEventListener("pointerup", (event) => {
			if (event.button === 1) pan.current({ phase: "end", ...toParent(event) });
		});
		doc.addEventListener("auxclick", (event) => event.preventDefault());
		doc.addEventListener("submit", (event) => event.preventDefault());
		doc.addEventListener("dblclick", (event) => {
			if (useComments.getState().active) return;
			const target = (event.target as Element).closest<HTMLElement>("[data-node]");
			const node = target?.getAttribute("data-node");
			const owner = target?.getAttribute("data-id");
			if (target?.tagName === "IMG") return startCrop();
			if (!target || !node || !owner || target.childElementCount > 0 || !target.textContent) return;
			const original = target.textContent;
			let cancelled = false;
			typing.current = true;
			target.contentEditable = "plaintext-only";
			target.focus();
			doc.getSelection()?.selectAllChildren(target);
			const keydown = (key: KeyboardEvent) => {
				if (key.key !== "Escape" && (key.key !== "Enter" || key.shiftKey)) return;
				key.preventDefault();
				cancelled = key.key === "Escape";
				target.blur();
			};
			target.addEventListener("keydown", keydown);
			target.addEventListener(
				"blur",
				async () => {
					target.removeEventListener("keydown", keydown);
					target.removeAttribute("contenteditable");
					doc.getSelection()?.removeAllRanges();
					typing.current = false;
					const text = target.textContent ?? "";
					if (cancelled || text === original) {
						target.textContent = original;
						return;
					}
					const { project, snapshot } = useStore.getState();
					if (!project) return;
					const instance = snapshot.nodes.get(owner);
					const overrides = instance?.overrides ?? {};
					const definition = (snapshot.nodes.get(instance?.component ?? "")?.props ?? {}) as Record<string, PropDef>;
					const bound = Object.keys(definition).find((name) => definition[name].type === "text" && definition[name].node === node);
					let op: Op = { op: "update", id: owner, overrides: { ...overrides, [node]: { ...overrides[node], text } } };
					if (owner === node) op = { op: "update", id: node, text };
					else if (bound) op = { op: "update", id: owner, props: { ...instance?.props, [bound]: text } };
					const report = await api.applyOps(project.id, [op]).catch((error) => ({ applied: [], failed: [{ index: 0, error: errorMessage(error) }] }));
					for (const failed of report.failed) toast.add({ title: t("Could not edit the text"), description: failed.error, type: "error" });
					if (report.failed.length > 0) target.textContent = original;
				},
				{ once: true },
			);
		});
		doc.addEventListener("pointermove", (event) => {
			if (pointer.toClient) {
				pointer.client = pointer.toClient(origin.current.left + event.clientX, origin.current.top + event.clientY);
				return;
			}
			const rect = frame.getBoundingClientRect();
			const scale = rect.width / frame.offsetWidth;
			pointer.client = { x: rect.left + event.clientX * scale, y: rect.top + event.clientY * scale };
		});
		doc.addEventListener(
			"wheel",
			(event) => {
				event.preventDefault();
				const client = pointer.toClient
					? pointer.toClient(origin.current.left + event.clientX, origin.current.top + event.clientY)
					: (() => {
							const rect = frame.getBoundingClientRect();
							const scale = rect.width / frame.offsetWidth;
							return { x: rect.left + event.clientX * scale, y: rect.top + event.clientY * scale };
						})();
				wheel.current({
					deltaX: event.deltaX,
					deltaY: event.deltaY,
					zoom: event.ctrlKey || event.metaKey,
					pinch: event.ctrlKey,
					clientX: client.x,
					clientY: client.y,
				});
			},
			{ passive: false },
		);
		for (const type of ["keydown", "keyup"] as const) {
			doc.addEventListener(type, (event) => {
				if (typing.current) return;
				if (event.target instanceof view.Element && event.target.closest("input, textarea, select, [contenteditable]")) return;
				const forwarded = new KeyboardEvent(type, {
					key: event.key,
					code: event.code,
					metaKey: event.metaKey,
					ctrlKey: event.ctrlKey,
					shiftKey: event.shiftKey,
					altKey: event.altKey,
					cancelable: true,
				});
				window.dispatchEvent(forwarded);
				if (forwarded.defaultPrevented) event.preventDefault();
			});
		}
		setReady(doc);
	}

	let shown = isFixed(root) ? (root?.frame?.height ?? 0) : Math.max(root?.frame?.height ?? 0, contentHeight);
	if (mobile) shown = Math.max(contentHeight, MOBILE_HEIGHT);

	const measured = contentHeight > 0 || (!mobile && isFixed(root));
	useEffect(() => {
		if (!measured || shown <= 0) return;
		measuredHeights(project?.id ?? "").set(frameKey, shown);
		if (interactive && project) api.reportHeight(project.id, mobile ? `${id}:mobile` : id, shown).catch(() => undefined);
	}, [project, id, frameKey, shown, mobile, measured, interactive]);

	if (!root?.frame) return null;

	const frame = root.frame;
	const base = moving?.base[id];
	const shift = moving && base?.x === frame.x && base.y === frame.y ? { x: moving.dx, y: moving.dy } : null;
	const component = root.kind === "component";
	let height = Math.max(root.frame.height, contentHeight, 80);
	if (isFixed(root)) height = root.frame.height;
	if (component) height = contentHeight || root.frame.height || 80;
	if (mobile) height = shown;
	const width = mobile ? MOBILE_WIDTH : frame.width;
	const ringColor = agent?.css ?? (picked ? "var(--primary)" : undefined);
	const paintSize = "calc(100% - min(2%, 2 * var(--canvas-pixel, 1px) / var(--zoom)))";
	const left = frame.x + (mobile ? frame.width + MOBILE_GAP : 0) + (shift?.x ?? 0);
	const top = frame.y + (shift?.y ?? 0);
	origin.current.left = left;
	origin.current.top = top;

	async function saveReference() {
		if (!project) return;
		try {
			await api.addReferenceNode(project.id, id, "");
			useStore.setState((state) => ({ tasteVersion: state.tasteVersion + 1 }));
			toast.add({ title: t("Saved as a reference"), description: t("The agent can use it as a style example."), type: "success" });
		} catch (error) {
			toast.add({ title: t("Could not save the reference"), description: errorMessage(error), type: "error" });
		}
	}

	return (
		<div
			data-frame={mobile ? undefined : id}
			data-mobile={mobile ? id : undefined}
			className={cn("group/frame absolute", shift && "z-10")}
			style={{ left, top, width, height, boxShadow: ringColor ? `0 0 0 calc(2px / var(--zoom)) ${ringColor}` : undefined }}
		>
			<div
				className={cn("absolute bottom-full left-0 flex min-h-6 origin-bottom-left items-center gap-1 pb-1", zoom < 0.15 && !cursor && "hidden")}
				style={{ transform: "scale(calc(1 / var(--zoom)))", width: `calc(${width}px * var(--zoom))` }}
			>
				<button
					type="button"
					title={mobile ? t("{name} · Mobile", { name: root.name || id }) : root.name || root.kind || id}
					onPointerDown={(event) => startMove(event, id, zoom)}
					className={cn("cursor-grab truncate text-xs text-muted-foreground hover:text-foreground active:cursor-grabbing", picked && "text-primary")}
				>
					{mobile ? t("{name} · Mobile", { name: root.name || id }) : root.name || root.kind || id}
				</button>
				{cursor && agent && (
					<span
						className="flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[0.65rem] font-medium"
						style={{ color: agent.css, background: `color-mix(in oklab, ${agent.css} 15%, transparent)` }}
					>
						<span className="size-1.5 rounded-full" style={{ background: agent.css }} />
						{cursor.action === "editing" ? t("{agent} is editing", { agent: cursor.label }) : t("{agent} is reading", { agent: cursor.label })}
					</span>
				)}
				<div className="pointer-events-none -my-0.5 ml-auto hidden items-center text-transparent transition-colors group-hover/frame:pointer-events-auto group-hover/frame:flex group-hover/frame:text-muted-foreground [&_button]:text-inherit [&_button:hover]:text-foreground">
					{!mobile && (root.mode === "dark" || Object.keys(snapshot.darkTokens).length > 0 || signature.includes("dark:")) && (
						<Button
							variant="ghost"
							size="icon-xs"
							aria-label={root.mode === "dark" ? t("Show in light mode") : t("Show in dark mode")}
							title={root.mode === "dark" ? t("Show in light mode") : t("Show in dark mode")}
							onClick={() => {
								const { project } = useStore.getState();
								if (project) api.applyOps(project.id, [{ op: "update", id, mode: root.mode === "dark" ? "light" : "dark" }]);
							}}
						>
							{root.mode === "dark" ? <SunIcon /> : <MoonIcon />}
						</Button>
					)}
					<Button variant="ghost" size="icon-xs" aria-label={t("I like this")} onClick={() => setSignalDraft({ nodeId: id, verdict: "like" })}>
						<ThumbsUpIcon />
					</Button>
					<Button
						variant="ghost"
						size="icon-xs"
						aria-label={t("I don’t like this")}
						onClick={() => setSignalDraft({ nodeId: id, verdict: "dislike" })}
					>
						<ThumbsDownIcon />
					</Button>
					<Button variant="ghost" size="icon-xs" aria-label={t("Save as reference")} onClick={saveReference}>
						<BookmarkPlusIcon />
					</Button>
				</div>
			</div>
			<div
				onClick={(event) => {
					if (showEditor) return;
					const target = event.nativeEvent.composedPath().find((el): el is Element => el instanceof Element && el.hasAttribute("data-id"));
					const owner = target?.getAttribute("data-id") ?? id,
						node = target?.getAttribute("data-node") ?? owner;
					event.preventDefault();
					if (useComments.getState().active) {
						const box = (target ?? event.currentTarget).getBoundingClientRect(),
							scale = event.currentTarget.getBoundingClientRect().width / width;
						useComments.setState({
							draft: { root: id, node: owner, mobile, dx: (event.clientX - box.left) / scale, dy: (event.clientY - box.top) / scale },
							open: null,
						});
					} else {
						const last = previewClick.current;
						if (last?.node === node && performance.now() - last.at < 450) pendingEdit.current = { owner, node };
						previewClick.current = { owner, node, at: performance.now(), x: event.clientX, y: event.clientY };
						select(owner, node === owner ? null : node, event.shiftKey || event.metaKey);
					}
					activation.current(id);
				}}
				onContextMenu={(event) => {
					if (showEditor) return;
					const target = event.nativeEvent.composedPath().find((el): el is Element => el instanceof Element && el.hasAttribute("data-id"));
					const owner = target?.getAttribute("data-id") ?? id;
					if (!useStore.getState().selection.includes(owner)) select(owner);
					activation.current(id);
				}}
				className={cn("relative overflow-clip", !component && !background && "bg-white")}
				style={{
					width,
					height,
					background: background || undefined,
					mask: component ? undefined : `linear-gradient(black, black) center / ${paintSize} ${paintSize} no-repeat`,
				}}
			>
				{interactive && (
					<iframe
						ref={ref}
						title={root.name ?? id}
						data-root={mobile ? undefined : id}
						srcDoc={srcDoc}
						onLoad={handleLoad}
						scrolling="no"
						className={cn("absolute top-0 left-0 block", !component && !background && "bg-white", !showEditor && "invisible")}
						style={{ width, height }}
					/>
				)}
				{!showEditor && (
					<TileContent
						id={id}
						mobile={mobile}
						width={width}
						rootHeight={frame.height}
						kind={root.kind}
						dark={root.mode === "dark"}
						signature={signature}
						css={css}
						path={project?.path ?? ""}
						onHeight={setContentHeight}
					/>
				)}
				<LayoutGrid id={id} kind={root.kind} width={width} />
			</div>
		</div>
	);
});
