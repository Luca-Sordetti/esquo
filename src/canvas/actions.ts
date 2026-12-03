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

export async function exportSelection(format: "png" | "jpeg") {
	const { snapshot, selection } = useStore.getState();
	if (selection.length === 0) return;
	const extension = format === "png" ? "png" : "jpg";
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
		for (const [index, file] of files.entries()) await api.writeExport(paths[index], await capture(file.id, format, 2));
		toast.add({ title: files.length === 1 ? `Exported ${files[0].name}` : `Exported ${files.length} images`, type: "success" });
	} catch (error) {
		toast.add({ title: "Could not export", description: errorMessage(error), type: "error" });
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
