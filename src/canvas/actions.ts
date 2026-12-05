import { writeImage, writeText } from "@tauri-apps/plugin-clipboard-manager";
import { open, save } from "@tauri-apps/plugin-dialog";
import { canvasWidth, capture, isResponsive, MOBILE_HEIGHT } from "@/canvas/frame";
import { toast } from "@/components/ui/toast";
import { api, errorMessage, type Op } from "@/lib/api";
import { pageOf, useStore } from "@/lib/store";

export async function deleteSelection() {
	const { project, snapshot, selection, part, select } = useStore.getState();
	if (!project || selection.length === 0) return;
	if (part) {
		toast.add({ title: "This element belongs to a component", description: "Edit the component itself to remove it.", type: "error" });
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
	for (const failed of report.failed) toast.add({ title: "Could not delete", description: failed.error, type: "error" });
	select(null);
}

let copied: { project: string; ids: string[] } | null = null;

export function copyFrames() {
	const { project, snapshot, selection } = useStore.getState();
	const ids = selection.filter((id) => snapshot.roots.includes(id));
	if (!project || ids.length === 0) return false;
	copied = { project: project.id, ids };
	toast.add({ title: ids.length === 1 ? "Frame copied" : `${ids.length} frames copied`, type: "success" });
	return true;
}

export async function pasteFrames() {
	const { project, snapshot, page, selectMany } = useStore.getState();
	if (!project || !copied) return false;
	try {
		const target = snapshot.pages.some((item) => item.id === page) ? (page as string) : snapshot.pages[0].id;
		const ids = await api.pasteFrames(copied.project, copied.ids, project.id, target);
		selectMany(ids);
		if (ids[0]) useStore.setState({ reveal: { id: ids[0], at: Date.now() } });
	} catch (error) {
		toast.add({ title: "Could not paste", description: errorMessage(error), type: "error" });
	}
	return true;
}

export async function exportSelection(format: "png" | "jpeg" | "svg") {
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
			const folder = await open({ directory: true, title: `Export ${files.length} items` });
			if (typeof folder !== "string") return;
			paths = files.map((file) => `${folder}/${file.name}`);
		}
		for (const [index, file] of files.entries()) {
			if (format !== "svg") {
				await api.writeExport(paths[index], await capture(file.id, format, 2));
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
		toast.add({ title: files.length === 1 ? `Exported ${files[0].name}` : `Exported ${files.length} images`, type: "success" });
	} catch (error) {
		toast.add({ title: "Could not export", description: errorMessage(error), type: "error" });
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
	const progress = toast.add({ title: `Exporting ${frames.length === 1 ? "1 frame" : `${frames.length} frames`}…`, type: "loading", timeout: 0 });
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
		toast.update(progress, { title: `Exported ${path.split("/").pop()}`, type: "success", timeout: 5000 });
	} catch (error) {
		toast.update(progress, { title: "Could not export the PDF", description: errorMessage(error), type: "error", timeout: 5000 });
	}
}

export async function copySelection() {
	const { selection } = useStore.getState();
	if (selection.length !== 1) return;
	try {
		const png = Uint8Array.from(atob(await capture(selection[0], "png", 2)), (char) => char.charCodeAt(0));
		await writeImage(png);
		toast.add({ title: "Copied as PNG", type: "success" });
	} catch (error) {
		toast.add({ title: "Could not copy", description: errorMessage(error), type: "error" });
	}
}

export async function copySvg() {
	const { selection } = useStore.getState();
	if (selection.length !== 1) return;
	try {
		await writeText(await capture(selection[0], "png", 2, false, { vector: true }));
		toast.add({ title: "Copied as SVG", description: "Paste it in Figma to get editable layers.", type: "success" });
	} catch (error) {
		toast.add({ title: "Could not copy", description: errorMessage(error), type: "error" });
	}
}

export async function tidyUp(ids: string[]) {
	const { project, snapshot } = useStore.getState();
	if (!project || ids.length < 2) return;
	const boxes = ids.flatMap((id) => {
		const node = snapshot.nodes.get(id);
		const frame = node?.frame;
		const shown = document.querySelector<HTMLElement>(`[data-frame="${id}"]`)?.offsetHeight;
		const mobile = document.querySelector<HTMLElement>(`[data-mobile="${id}"]`)?.offsetHeight ?? MOBILE_HEIGHT;
		const height = Math.max(shown || Math.max(frame?.height ?? 0, 400), isResponsive(node) ? mobile : 0);
		return frame ? [{ id, frame, width: canvasWidth(node), height }] : [];
	});
	const sorted = [...boxes].sort((a, b) => a.frame.y - b.frame.y || a.frame.x - b.frame.x);
	const rows: (typeof boxes)[] = [];
	for (const box of sorted) {
		const row = rows.at(-1);
		const top = row ? Math.min(...row.map((item) => item.frame.y)) : 0;
		const height = row ? Math.max(...row.map((item) => item.height)) : 0;
		if (row && box.frame.y < top + height / 2) row.push(box);
		else rows.push([box]);
	}
	const left = Math.min(...boxes.map((box) => box.frame.x));
	let y = Math.min(...boxes.map((box) => box.frame.y));
	const ops: Op[] = [];
	for (const row of rows) {
		let x = left;
		for (const box of row.sort((a, b) => a.frame.x - b.frame.x)) {
			ops.push({ op: "update", id: box.id, frame: { ...box.frame, x, y } });
			x += box.width + 160;
		}
		y += Math.max(...row.map((box) => box.height)) + 160;
	}
	const report = await api.applyOps(project.id, ops).catch((error) => ({ applied: [], failed: [{ index: 0, error: errorMessage(error) }] }));
	for (const failed of report.failed) toast.add({ title: "Could not tidy up", description: failed.error, type: "error" });
}

export async function previewScreen() {
	const { project, snapshot, selected, page } = useStore.getState();
	if (!project) return;
	let root = selected ?? "";
	while (snapshot.nodes.get(root)?.parent) root = snapshot.nodes.get(root)?.parent ?? "";
	if (!snapshot.roots.includes(root)) {
		const current = page ?? snapshot.pages[0].id;
		const roots = snapshot.roots.filter((id) => pageOf(snapshot, id) === current);
		root = roots.find((id) => snapshot.nodes.get(id)?.kind === "screen") ?? roots[0] ?? "";
	}
	if (!root) {
		toast.add({ title: "Nothing to preview", description: "Add a screen to this page first.", type: "error" });
		return;
	}
	await api
		.openPreview(project.id, root)
		.catch((error) => toast.add({ title: "Could not open the preview", description: errorMessage(error), type: "error" }));
}

export async function shareScreens() {
	const { project } = useStore.getState();
	if (!project) return null;
	try {
		const url = await api.publishShare(project.id);
		await writeText(url);
		toast.add({ title: "Link copied", description: url, type: "success" });
		return url;
	} catch (error) {
		toast.add({ title: "Could not share", description: errorMessage(error), type: "error" });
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
			title: root ? "Frame restored" : "Design restored",
			type: "success",
			actionProps: { children: "Undo", onClick: () => api.undo(project.id, false) },
		});
	} catch (error) {
		toast.add({ title: "Could not restore", description: errorMessage(error), type: "error" });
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
			toast.add({ title: `${formats[format]} code copied`, type: "success" });
			return;
		}
		const folder = await open({ directory: true, title: `Export ${formats[format]} code to` });
		if (!folder) return;
		const { dir, files } = await api.exportCode(project.id, root, format, folder);
		toast.add({ title: `Exported ${files.length === 1 ? "1 file" : `${files.length} files`}`, description: dir ?? undefined, type: "success" });
	} catch (error) {
		toast.add({ title: "Could not export the code", description: errorMessage(error), type: "error" });
	}
}
