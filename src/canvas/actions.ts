import { readImage, readText, writeImage, writeText } from "@tauri-apps/plugin-clipboard-manager";
import { open, save } from "@tauri-apps/plugin-dialog";
import { send } from "@/agent/chat";
import { clipboardMarker, pasteElements } from "@/canvas/commands";
import { canvasWidth, capture, isResponsive, MOBILE_HEIGHT, pointer } from "@/canvas/frame";
import { svgToHtml } from "@/canvas/svg-html";
import { toast } from "@/components/ui/toast";
import { api, errorMessage, type NodeInput, type Op } from "@/lib/api";
import { t } from "@/lib/i18n";
import { pageOf, useStore } from "@/lib/store";

export async function deleteSelection() {
	const { project, snapshot, selection, part, select } = useStore.getState();
	if (!project || selection.length === 0) return;
	if (part) {
		toast.add({ title: t("This element belongs to a component"), description: t("Edit the component itself to remove it."), type: "error" });
		return;
	}
	const picked = new Set(selection);
	const ids = selection.filter((id) => {
		let parent = snapshot.nodes.get(id)?.parent;
		while (parent) {
			if (picked.has(parent)) return false;
			parent = snapshot.nodes.get(parent)?.parent;
		}
		return true;
	});
	const report = await api
		.applyOps(
			project.id,
			ids.map((id) => ({ op: "delete", id })),
		)
		.catch((error) => ({ applied: [], failed: [{ index: 0, error: errorMessage(error) }] }));
	for (const failed of report.failed) toast.add({ title: t("Could not delete"), description: failed.error, type: "error" });
	select(null);
}

let copied: { project: string; ids: string[]; marker: string } | null = null;

export function copyFrames() {
	const { project, snapshot, selection } = useStore.getState();
	const ids = selection.filter((id) => snapshot.roots.includes(id));
	if (!project || ids.length === 0) return false;
	const marker = ids.map((id) => snapshot.nodes.get(id)?.name || id).join("\n");
	copied = { project: project.id, ids, marker };
	writeText(marker).catch(() => {});
	toast.add({ title: ids.length === 1 ? t("Frame copied") : t("{count} frames copied", { count: ids.length }), type: "success" });
	return true;
}

export async function pasteFrames() {
	const { project, snapshot, page, selectMany } = useStore.getState();
	if (!project || !copied) return false;
	try {
		const target = snapshot.pages.some((item) => item.id === page) ? (page as string) : snapshot.pages[0].id;
		const point = pointer.at?.();
		const ids = await api.pasteFrames(copied.project, copied.ids, project.id, target, point ? [point.x, point.y] : null);
		selectMany(ids);
		if (ids[0] && !point) useStore.setState({ reveal: { id: ids[0], at: Date.now() } });
	} catch (error) {
		toast.add({ title: t("Could not paste"), description: errorMessage(error), type: "error" });
	}
	return true;
}

export async function exportSelection(format: "png" | "jpeg" | "svg", scale = 2) {
	const { snapshot, selection } = useStore.getState();
	if (selection.length === 0) return;
	const extension = format === "jpeg" ? "jpg" : format;
	const names = new Map<string, number>();
	const files = selection.map((id) => {
		const node = snapshot.nodes.get(id);
		const base = (node?.name || node?.text?.slice(0, 40) || node?.tag || id).replace(/[\\/:*?"<>|]+/g, "-").trim() || id;
		const count = names.get(base) ?? 0;
		names.set(base, count + 1);
		return { id, name: `${count > 0 ? `${base} ${count + 1}` : base}.${extension}` };
	});
	try {
		let paths: string[] = [];
		if (files.length === 1) {
			const path = await save({ defaultPath: files[0].name, filters: [{ name: extension.toUpperCase(), extensions: [extension] }] });
			if (!path) return;
			paths = [path];
		} else {
			const folder = await open({ directory: true, title: t("Export {count} items", { count: files.length }) });
			if (typeof folder !== "string") return;
			paths = files.map((file) => `${folder}/${file.name}`);
		}
		for (const [index, file] of files.entries()) {
			if (format !== "svg") {
				await api.writeExport(paths[index], await capture(file.id, format, scale));
				continue;
			}
			const svg = await capture(file.id, "png", 2, false, { vector: true });
			const data: string = await new Promise((resolve, reject) => {
				const reader = new FileReader();
				reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
				reader.onerror = () => reject(reader.error);
				reader.readAsDataURL(new Blob([svg], { type: "image/svg+xml" }));
			});
			await api.writeExport(paths[index], data);
		}
		toast.add({
			title: files.length === 1 ? t("Exported {name}", { name: files[0].name }) : t("Exported {count} images", { count: files.length }),
			type: "success",
		});
	} catch (error) {
		toast.add({ title: t("Could not export"), description: errorMessage(error), type: "error" });
	}
}

export async function exportPdf(ids: string[]) {
	const { project, snapshot } = useStore.getState();
	const frames = ids.flatMap((id) => {
		const frame = snapshot.nodes.get(id)?.frame;
		return frame ? [{ id, frame }] : [];
	});
	if (!project || frames.length === 0) return;
	frames.sort((a, b) => a.frame.y - b.frame.y || a.frame.x - b.frame.x);
	const path = await save({ defaultPath: `${project.name}.pdf`, filters: [{ name: "PDF", extensions: ["pdf"] }] });
	if (!path) return;
	const progress = toast.add({
		title: frames.length === 1 ? t("Exporting 1 frame…") : t("Exporting {count} frames…", { count: frames.length }),
		type: "loading",
		timeout: 0,
	});
	try {
		const encoder = new TextEncoder();
		const chunks: Uint8Array[] = [];
		const offsets: number[] = [];
		let length = 0;
		const write = (part: string | Uint8Array) => {
			const bytes = typeof part === "string" ? encoder.encode(part) : part;
			chunks.push(bytes);
			length += bytes.length;
		};
		write("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
		const kids = frames.map((_, index) => `${3 + index * 3} 0 R`).join(" ");
		offsets[1] = length;
		write("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
		offsets[2] = length;
		write(`2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${frames.length} >>\nendobj\n`);
		for (const [index, { id }] of frames.entries()) {
			const data = await capture(id, "jpeg", 2);
			const image = new Image();
			image.src = `data:image/jpeg;base64,${data}`;
			await image.decode();
			const jpeg = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
			const width = (image.naturalWidth / 2) * 0.75;
			const height = (image.naturalHeight / 2) * 0.75;
			const page = 3 + index * 3;
			const content = `q ${width} 0 0 ${height} 0 0 cm /Im0 Do Q`;
			offsets[page] = length;
			write(
				`${page} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im0 ${page + 1} 0 R >> >> /Contents ${page + 2} 0 R >>\nendobj\n`,
			);
			offsets[page + 1] = length;
			write(
				`${page + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${image.naturalWidth} /Height ${image.naturalHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
			);
			write(jpeg);
			write("\nendstream\nendobj\n");
			offsets[page + 2] = length;
			write(`${page + 2} 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`);
		}
		const start = length;
		const count = offsets.length;
		write(
			`xref\n0 ${count}\n0000000000 65535 f \n${offsets
				.slice(1)
				.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
				.join("")}`,
		);
		write(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
		const pdf = new Uint8Array(length);
		let position = 0;
		for (const chunk of chunks) {
			pdf.set(chunk, position);
			position += chunk.length;
		}
		let binary = "";
		for (let index = 0; index < pdf.length; index += 0x8000) binary += String.fromCharCode(...pdf.subarray(index, index + 0x8000));
		await api.writeExport(path, btoa(binary));
		toast.update(progress, { title: t("Exported {name}", { name: path.split("/").pop() ?? "" }), type: "success", timeout: 5000 });
	} catch (error) {
		toast.update(progress, { title: t("Could not export the PDF"), description: errorMessage(error), type: "error", timeout: 5000 });
	}
}

export async function copySelection() {
	const { selection } = useStore.getState();
	if (selection.length !== 1) return;
	try {
		const png = Uint8Array.from(atob(await capture(selection[0], "png", 2)), (char) => char.charCodeAt(0));
		await writeImage(png);
		toast.add({ title: t("Copied as PNG"), type: "success" });
	} catch (error) {
		toast.add({ title: t("Could not copy"), description: errorMessage(error), type: "error" });
	}
}

export async function copySvg() {
	const { selection } = useStore.getState();
	if (selection.length !== 1) return;
	try {
		await writeText(await capture(selection[0], "png", 2, false, { vector: true }));
		toast.add({ title: t("Copied as SVG"), description: t("Paste it in Figma to get editable layers."), type: "success" });
	} catch (error) {
		toast.add({ title: t("Could not copy"), description: errorMessage(error), type: "error" });
	}
}

export type Transform = "flip-x" | "flip-y" | "rotate";

export function transformable() {
	const { snapshot, selection } = useStore.getState();
	const roots = new Set(snapshot.roots);
	return selection.length > 0 && selection.every((id) => snapshot.nodes.has(id) && !roots.has(id));
}

export async function transformSelection(transform: Transform) {
	const { project, snapshot, selection, part } = useStore.getState();
	if (!project || !transformable()) return;
	const toggle = (classes: string[], name: string) => (classes.includes(name) ? classes.filter((item) => item !== name) : [...classes, name]);
	const ops: Op[] = selection.flatMap((id): Op[] => {
		const instance = snapshot.nodes.get(id);
		const node = part ? snapshot.nodes.get(part) : instance;
		if (!instance || !node) return [];
		const patch = part ? instance.overrides?.[part] : undefined;
		let classes = (patch?.class ?? node.class).split(/\s+/).filter(Boolean);
		if (transform === "flip-x") classes = toggle(classes, "-scale-x-100");
		else if (transform === "flip-y") classes = toggle(classes, "-scale-y-100");
		else {
			const current = classes.find((item) => /^-?rotate-\d+$/.test(item));
			const degrees = current ? Number(current.replace(/^-?rotate-/, "")) * (current.startsWith("-") ? -1 : 1) : 0;
			const next = (((degrees + 90) % 360) + 360) % 360;
			classes = classes.filter((item) => item !== current);
			if (next !== 0) classes.push(`rotate-${next}`);
		}
		const value = classes.join(" ");
		if (!part) return [{ op: "update", id, class: value }];
		const overrides = instance.overrides ?? {};
		return [{ op: "update", id, overrides: { ...overrides, [part]: { ...overrides[part], class: value } } }];
	});
	await api
		.applyOps(project.id, ops)
		.catch((error) => toast.add({ title: t("Could not transform the selection"), description: errorMessage(error), type: "error" }));
}

export function matchingLayers() {
	const { snapshot, selected, selection, part } = useStore.getState();
	const node = selected && selection.length === 1 && !part ? snapshot.nodes.get(selected) : undefined;
	const roots = new Set(snapshot.roots);
	if (!node || roots.has(node.id)) return [];
	let root: string | undefined = node.id;
	while (root && !roots.has(root)) root = snapshot.nodes.get(root)?.parent;
	if (!root) return [];
	const page = pageOf(snapshot, root);
	const classes = node.class.split(/\s+/).filter(Boolean).sort().join(" ");
	const matches: string[] = [];
	const stack = snapshot.roots.filter((id) => pageOf(snapshot, id) === page);
	while (stack.length > 0) {
		const other = snapshot.nodes.get(stack.pop() as string);
		if (!other) continue;
		stack.push(...other.children);
		if (roots.has(other.id)) continue;
		if (
			node.component
				? other.component === node.component
				: other.tag === node.tag && other.class.split(/\s+/).filter(Boolean).sort().join(" ") === classes
		)
			matches.push(other.id);
	}
	return matches;
}

export function selectMatching() {
	const matches = matchingLayers();
	if (matches.length > 1) useStore.getState().selectMany(matches);
}

export async function tidyUp(ids: string[]) {
	const { project, snapshot } = useStore.getState();
	if (!project || ids.length < 2) return;
	const boxes = ids.flatMap((id) => {
		const node = snapshot.nodes.get(id);
		const frame = node?.frame;
		if (!frame || (node.section && snapshot.nodes.has(node.section))) return [];
		const shown = document.querySelector<HTMLElement>(`[data-frame="${id}"]`)?.offsetHeight;
		const mobile = document.querySelector<HTMLElement>(`[data-mobile="${id}"]`)?.offsetHeight ?? MOBILE_HEIGHT;
		const height = Math.max(shown || Math.max(frame.height, 400), isResponsive(node) ? mobile : 0);
		return [{ ids: [id], x: frame.x, y: frame.y, width: canvasWidth(node), height }];
	});
	if (boxes.length < 2) return;
	const sorted = [...boxes].sort((a, b) => a.y - b.y || a.x - b.x);
	const rows: (typeof boxes)[] = [];
	for (const box of sorted) {
		const row = rows.at(-1);
		const top = row ? Math.min(...row.map((item) => item.y)) : 0;
		const height = row ? Math.max(...row.map((item) => item.height)) : 0;
		if (row && box.y < top + height / 2) row.push(box);
		else rows.push([box]);
	}
	const left = Math.min(...boxes.map((box) => box.x));
	let y = Math.min(...boxes.map((box) => box.y));
	const ops: Op[] = [];
	for (const row of rows) {
		let x = left;
		for (const box of row.sort((a, b) => a.x - b.x)) {
			for (const id of box.ids) {
				const frame = snapshot.nodes.get(id)?.frame;
				if (frame) ops.push({ op: "update", id, frame: { ...frame, x: frame.x + x - box.x, y: frame.y + y - box.y } });
			}
			x += box.width + 160;
		}
		y += Math.max(...row.map((box) => box.height)) + 160;
	}
	const report = await api.applyOps(project.id, ops).catch((error) => ({ applied: [], failed: [{ index: 0, error: errorMessage(error) }] }));
	for (const failed of report.failed) toast.add({ title: t("Could not tidy up"), description: failed.error, type: "error" });
}

export function previewRoot() {
	const { snapshot, selected, page } = useStore.getState();
	let root = selected ?? "";
	while (snapshot.nodes.get(root)?.parent) root = snapshot.nodes.get(root)?.parent ?? "";
	if (snapshot.roots.includes(root)) return root;
	const current = page ?? snapshot.pages[0].id;
	const roots = snapshot.roots.filter((id) => pageOf(snapshot, id) === current);
	const found = roots.find((id) => snapshot.nodes.get(id)?.kind === "screen") ?? roots[0];
	if (!found) toast.add({ title: t("Nothing to preview"), description: t("Add a screen to this page first."), type: "error" });
	return found ?? null;
}

export async function previewScreen() {
	const { project } = useStore.getState();
	const root = previewRoot();
	if (!project || !root) return;
	await api
		.openPreview(project.id, root)
		.catch((error) => toast.add({ title: t("Could not open the preview"), description: errorMessage(error), type: "error" }));
}

export async function shareScreens() {
	const { project } = useStore.getState();
	if (!project) return null;
	try {
		const url = await api.publishShare(project.id);
		await writeText(url);
		toast.add({ title: t("Link copied"), description: url, type: "success" });
		return url;
	} catch (error) {
		toast.add({ title: t("Could not share"), description: errorMessage(error), type: "error" });
		return null;
	}
}

export async function restoreCheckpoint(id: string, root: string | null) {
	const { project } = useStore.getState();
	if (!project) return;
	try {
		const restored = await api.restoreCheckpoint(project.id, id, root);
		if (root && restored[0]) useStore.setState({ reveal: { id: root, at: Date.now() } });
		toast.add({
			title: root ? t("Frame restored") : t("Design restored"),
			type: "success",
			actionProps: { children: t("Undo"), onClick: () => api.undo(project.id, false) },
		});
	} catch (error) {
		toast.add({ title: t("Could not restore"), description: errorMessage(error), type: "error" });
	}
}

const formats = { react: "React", vue: "Vue", html: "HTML" } as const;

export async function exportCode(root: string, format: keyof typeof formats, save: boolean) {
	const { project } = useStore.getState();
	if (!project) return;
	try {
		if (!save) {
			const { files } = await api.exportCode(project.id, root, format, null);
			await writeText(files[0].content);
			toast.add({ title: t("{format} code copied", { format: formats[format] }), type: "success" });
			return;
		}
		const folder = await open({ directory: true, title: t("Export {format} code to", { format: formats[format] }) });
		if (!folder) return;
		const { dir, files } = await api.exportCode(project.id, root, format, folder);
		toast.add({
			title: files.length === 1 ? t("Exported 1 file") : t("Exported {count} files", { count: files.length }),
			description: dir ?? undefined,
			type: "success",
		});
	} catch (error) {
		toast.add({ title: t("Could not export the code"), description: errorMessage(error), type: "error" });
	}
}

export async function designStates(root: string) {
	const node = useStore.getState().snapshot.nodes.get(root);
	if (!node) return;
	await send(
		[
			{ type: "text", text: "Read the states skill and design the missing states of " },
			{ type: "chip", kind: "node", id: root, name: node.name || `<${node.tag}>` },
			{ type: "text", text: " as copies beside it, keeping everything else identical." },
		],
		{ solo: true },
	);
}

export async function darkTheme(update: boolean) {
	await send(
		[
			{
				type: "text",
				text: update
					? "Read the dark-mode skill and update the dark theme of this project: fix dark token values, rewrite raw colors left in frames, and check every screen in dark mode."
					: "Read the dark-mode skill and give this project a dark theme: dark values for every color token, raw colors in frames replaced by tokens, and every screen checked in dark mode.",
			},
		],
		{ solo: true },
	);
}

async function addFrame(name: string, width: number, height: number, node: NodeInput) {
	const { project, snapshot, page, selectMany } = useStore.getState();
	if (!project) return false;
	const target = snapshot.pages.some((item) => item.id === page) ? (page as string) : snapshot.pages[0].id;
	const id = `pasted-${crypto.randomUUID().slice(0, 8)}`;
	const frame = { x: 0, y: 0, width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
	const point = pointer.at?.();
	const ops: Op[] = [{ op: "add_root", kind: "section", name, frame, page: target, node: { ...node, id } }];
	if (point) ops.push({ op: "update", id, frame: { ...frame, x: Math.round(point.x - frame.width / 2), y: Math.round(point.y - frame.height / 2) } });
	const report = await api.applyOps(project.id, ops);
	if (report.failed.some((failed) => failed.index === 0)) throw new Error(report.failed[0].error);
	selectMany([id]);
	if (!point) useStore.setState({ reveal: { id, at: Date.now() } });
	return true;
}

async function pasteImage(blob: Blob, name: string) {
	const { project } = useStore.getState();
	if (!project) return;
	const extension = { "image/jpeg": "jpg", "image/svg+xml": "svg" }[blob.type] ?? blob.type.split("/")[1] ?? "png";
	const bitmap = await createImageBitmap(blob).catch(() => null);
	const scale = bitmap ? Math.min(1, 1920 / bitmap.width) : 1;
	const width = bitmap ? bitmap.width * scale : 400;
	const height = bitmap ? bitmap.height * scale : 400;
	bitmap?.close();
	const src = await api.pasteAsset(project.id, blob, extension);
	await addFrame(name, width, height, { tag: "div", children: [{ tag: "img", class: "block h-auto w-full", attrs: { src, alt: "" } }] });
}

async function pasteSvg(markup: string, name: string) {
	const parsed = new DOMParser().parseFromString(markup, "image/svg+xml").documentElement;
	if (parsed.tagName !== "svg" || parsed.querySelector("parsererror")) throw new Error(t("The clipboard SVG is not valid"));
	const original = new XMLSerializer().serializeToString(parsed);
	const viewBox = parsed
		.getAttribute("viewBox")
		?.split(/[\s,]+/)
		.map(Number);
	const size = (key: "width" | "height", index: number) => {
		const value = parsed.getAttribute(key) ?? "";
		if (/^[\d.]+(px)?$/.test(value.trim())) return parseFloat(value);
		return viewBox?.length === 4 && viewBox[index] > 0 ? viewBox[index] : 400;
	};
	const width = size("width", 2);
	const height = size("height", 3);
	if (!viewBox) parsed.setAttribute("viewBox", `0 0 ${width} ${height}`);
	parsed.setAttribute("width", String(width));
	parsed.setAttribute("height", String(height));

	const prefix = `p${crypto.randomUUID().slice(0, 6)}-`;
	const ids = new Set([...parsed.querySelectorAll("[id]")].map((element) => element.id));
	const scope = (value: string) =>
		value.replace(/url\(\s*(['"]?)#([^'")\s]+)\1\s*\)/g, (match, quote, id) => (ids.has(id) ? `url(${quote}#${prefix}${id}${quote})` : match));
	const { project } = useStore.getState();
	const images = new Map<string, string>();
	for (const element of parsed.querySelectorAll("*")) {
		for (const attribute of [...element.attributes]) {
			const value = attribute.value;
			if (attribute.name === "id") element.setAttribute("id", `${prefix}${value}`);
			else if ((attribute.name === "href" || attribute.name === "xlink:href") && value.startsWith("#") && ids.has(value.slice(1)))
				element.setAttribute(attribute.name, `#${prefix}${value.slice(1)}`);
			else if ((attribute.name === "href" || attribute.name === "xlink:href") && value.startsWith("data:image/") && project) {
				if (!images.has(value)) {
					const blob = await (await fetch(value)).blob();
					const extension = { "image/jpeg": "jpg", "image/svg+xml": "svg" }[blob.type] ?? blob.type.split("/")[1] ?? "png";
					images.set(value, await api.pasteAsset(project.id, blob, extension));
				}
				element.setAttribute(attribute.name, images.get(value) as string);
			} else if (value.includes("url(")) element.setAttribute(attribute.name, scope(value));
		}
		if (element.tagName === "style" && element.textContent)
			element.textContent = scope(element.textContent.replace(/#([\w-]+)/g, (match, id) => (ids.has(id) ? `#${prefix}${id}` : match)));
	}

	const host = document.createElement("div");
	host.style.cssText = "position:fixed;left:-100000px;top:0;opacity:0;pointer-events:none;contain:strict;width:100000px;height:100000px";
	const svg = document.importNode(parsed, true) as unknown as SVGSVGElement;
	host.append(svg);
	document.body.append(host);
	let node: NodeInput | null = null;
	try {
		node = svgToHtml(svg);
	} finally {
		host.remove();
	}
	const count = (item: NodeInput): number => 1 + (item.children ?? []).reduce((total, child) => total + count(child), 0);
	if (node && count(node) <= 5000 && (await addFrame(name, width, height, node).catch(() => false))) return;
	await pasteImage(new Blob([original], { type: "image/svg+xml" }), name);
}

function isSvg(text: string) {
	return /^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!doctype[^>]*>\s*)?<svg[\s>]/i.test(text.trim());
}

export async function pasteClipboard(data: DataTransfer | null) {
	try {
		const file = [...(data?.files ?? [])].find((item) => item.type.startsWith("image/"));
		const label = file?.name.replace(/\.[^.]+$/, "");
		if (file?.type === "image/svg+xml") return await pasteSvg(await file.text(), label || t("Pasted SVG"));
		if (file) return await pasteImage(file, label || t("Pasted image"));
		const text = data?.getData("text/plain") ?? "";
		if (isSvg(text)) return await pasteSvg(text, t("Pasted SVG"));
		if (copied && text === copied.marker) return await pasteFrames();
		if (text && text === clipboardMarker()) return await pasteElements();
		const plain = data ? text : await readText().catch(() => "");
		if (isSvg(plain)) return await pasteSvg(plain, t("Pasted SVG"));
		if (copied && plain === copied.marker) return await pasteFrames();
		if (plain && plain === clipboardMarker()) return await pasteElements();
		const image = await readImage().catch(() => null);
		if (image) {
			const { width, height } = await image.size();
			const canvas = document.createElement("canvas");
			canvas.width = width;
			canvas.height = height;
			canvas.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(await image.rgba()), width, height), 0, 0);
			const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
			if (png) return await pasteImage(png, t("Pasted image"));
		}
		if (copied && !plain) await pasteFrames();
	} catch (error) {
		toast.add({ title: t("Could not paste"), description: errorMessage(error), type: "error" });
	}
}

export async function pickFigmaFile() {
	const path = await open({ filters: [{ name: t("Figma file"), extensions: ["fig"] }], title: t("Choose a Figma file to import") });
	return typeof path === "string" ? path : null;
}

export async function importFigma(projectId: string, path: string) {
	const progress = toast.add({ title: t("Importing {name}…", { name: path.split("/").pop() ?? "" }), type: "loading", timeout: 0 });
	try {
		const report = await api.importFigma(projectId, path);
		const counts = { frames: report.frames, pages: report.pages };
		let title = t("Imported {frames} frames on {pages} pages", counts);
		if (report.frames === 1 && report.pages === 1) title = t("Imported 1 frame on 1 page");
		else if (report.frames === 1) title = t("Imported 1 frame on {pages} pages", counts);
		else if (report.pages === 1) title = t("Imported {frames} frames on 1 page", counts);
		toast.update(progress, {
			title,
			description:
				report.failed.length > 0 ? t("{count} could not be imported: {first}", { count: report.failed.length, first: report.failed[0] }) : undefined,
			type: report.frames > 0 ? "success" : "error",
			timeout: 6000,
		});
	} catch (error) {
		toast.update(progress, { title: t("Could not import the Figma file"), description: errorMessage(error), type: "error", timeout: 6000 });
	}
}
