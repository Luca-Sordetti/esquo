import { round, setClasses, sized } from "@/canvas/classes";
import { elementOf, elements, isLocked, newId, sortedByIndex, toInput } from "@/canvas/commands";
import { toast } from "@/components/ui/toast";
import { api, errorMessage, type Op } from "@/lib/api";
import { t } from "@/lib/i18n";
import { type Snapshot, useStore } from "@/lib/store";

export type Slot = { parent: string; before: string | null };

const LEAVES = new Set([
	"img",
	"input",
	"textarea",
	"select",
	"br",
	"hr",
	"video",
	"audio",
	"iframe",
	"canvas",
	"svg",
	"instance",
	"embed",
	"object",
	"progress",
	"meter",
]);
const OFFSETS = (name: string) => /^-?(left|top|right|bottom|inset|inset-x|inset-y)-/.test(name);

const quiet = new CSSStyleSheet();
quiet.replaceSync("*,*::before,*::after{transition:none!important;user-select:none!important;-webkit-user-select:none!important}");

export function canContain(snapshot: Snapshot, id: string) {
	const node = snapshot.nodes.get(id);
	if (!node || LEAVES.has(node.tag) || isLocked(node)) return false;
	return node.children.length > 0 || !node.text;
}

export function isInside(snapshot: Snapshot, id: string, ancestors: Set<string>) {
	for (let current = id; current; current = snapshot.nodes.get(current)?.parent ?? "") if (ancestors.has(current)) return true;
	return false;
}

export function dragIds(owner: string) {
	const { snapshot } = useStore.getState();
	const chosen = elements();
	if (chosen.some((id) => isInside(snapshot, owner, new Set([id])))) return sortedByIndex(snapshot, chosen);
	return [owner];
}

export const gesture: { cancel: (() => void) | null } = { cancel: null };

export function cancels(event: KeyboardEvent) {
	return event.type === "keydown" && (event.key === "Escape" || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z"));
}

export function swallowClick() {
	const swallow = (event: MouseEvent) => {
		event.stopPropagation();
		event.preventDefault();
	};
	window.addEventListener("click", swallow, { capture: true, once: true });
	setTimeout(() => window.removeEventListener("click", swallow, { capture: true }));
}

export function indicator(kind: "line" | "box") {
	const element = document.createElement("div");
	element.className = "pointer-events-none fixed z-[2147483647] hidden";
	if (kind === "line") element.style.cssText = "background:#3b82f6;border-radius:1px";
	else element.style.cssText = "box-shadow:inset 0 0 0 1px #3b82f6;border-radius:2px";
	document.body.append(element);
	return element;
}

export function place(element: HTMLElement, rect: { left: number; top: number; width: number; height: number } | null) {
	element.classList.toggle("hidden", !rect);
	if (rect) Object.assign(element.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
}

export async function drop(ids: string[], slot: Slot, copy: boolean) {
	const { project, snapshot, selectMany } = useStore.getState();
	const children = snapshot.nodes.get(slot.parent)?.children ?? [];
	const created: string[] = [];
	let ops: Op[] = [];
	const dragged = snapshot.nodes.get(ids[0]);
	if (dragged && !dragged.parent) {
		const component = dragged.kind === "component";
		const input = component ? { tag: "instance", component: dragged.id } : toInput(snapshot, dragged.id);
		if (!input) return;
		if (!component && dragged.frame) {
			const names = (input.class ?? "").split(/\s+/);
			let className = input.class ?? "";
			if (!names.some((name) => /^(w|size)-/.test(name))) className = sized(className, "w", "fixed", dragged.frame.width, false, 0, snapshot.tokens);
			if (!names.some((name) => /^(h|size)-/.test(name))) className = sized(className, "h", "fixed", dragged.frame.height, false, 0, snapshot.tokens);
			if (!names.includes("shrink-0")) className = `${className} shrink-0`;
			input.class = className.trim();
		}
		const copyId = newId("n");
		created.push(copyId);
		ops = [{ op: "insert", parent: slot.parent, index: slot.before ? children.indexOf(slot.before) : children.length, node: { ...input, id: copyId } }];
		if (!copy && !component) ops.push({ op: "delete", id: dragged.id });
	} else if (copy) {
		const start = slot.before ? children.indexOf(slot.before) : children.length;
		ops = ids.flatMap((id): Op[] => {
			const input = toInput(snapshot, id);
			if (!input) return [];
			const copyId = newId("n");
			created.push(copyId);
			return [{ op: "insert", parent: slot.parent, index: start + created.length - 1, node: { ...input, id: copyId } }];
		});
	} else {
		const current = [...children];
		ops = ids.map((id, offset): Op => {
			const from = current.indexOf(id);
			if (from >= 0) current.splice(from, 1);
			let index = current.length;
			if (offset > 0) index = current.indexOf(ids[offset - 1]) + 1;
			else if (slot.before) index = current.indexOf(slot.before);
			current.splice(index, 0, id);
			return { op: "move", id, parent: slot.parent, index };
		});
		created.push(...ids);
		if (ids.every((id) => snapshot.nodes.get(id)?.parent === slot.parent) && current.join() === children.join()) ops = [];
	}
	if (!project) return;
	if (ops.length === 0) return selectMany(ids);
	const report = await api.applyOps(project.id, ops).catch((error) => ({ applied: [], failed: [{ index: 0, error: errorMessage(error) }] }));
	for (const failed of report.failed) toast.add({ title: t("Could not move the layer"), description: failed.error, type: "error" });
	if (report.failed.length === 0) selectMany(created);
}

export function slotAt(x: number, y: number, skip: Set<string>) {
	const shadow = document.elementFromPoint(x, y)?.closest("[data-frame], [data-mobile]")?.querySelector("[data-frame-preview]")?.shadowRoot;
	if (!shadow) return null;
	const { snapshot } = useStore.getState();
	let hit: Element | null = null;
	for (const element of shadow.elementsFromPoint(x, y)) {
		if (!element.hasAttribute("data-id") || (element instanceof SVGElement && element.tagName.toLowerCase() !== "svg")) continue;
		let item: Element | null = null;
		for (let up: Element | null = element; up?.hasAttribute("data-id"); up = up.parentElement)
			if (up.getAttribute("data-id") !== up.getAttribute("data-node")) item = up;
		while (item && item.parentElement?.getAttribute("data-id") === item.getAttribute("data-id")) item = item.parentElement;
		const id = (item ?? element).getAttribute("data-id") ?? "";
		if (skip.has(id) || isLocked(snapshot.nodes.get(id))) continue;
		hit = item ?? element;
		break;
	}
	if (!hit) return null;
	const bounds = hit.getBoundingClientRect();
	const edge = Math.min(12, bounds.width / 4, bounds.height / 4);
	const inside = x - bounds.left > edge && bounds.right - x > edge && y - bounds.top > edge && bounds.bottom - y > edge;
	let container: Element | null = hit;
	if (!inside && snapshot.nodes.get(hit.getAttribute("data-id") ?? "")?.parent) container = hit.parentElement;
	while (container && !(container.hasAttribute("data-id") && canContain(snapshot, container.getAttribute("data-id") ?? "")))
		container = container.parentElement?.closest("[data-id]") ?? null;
	if (!container) return null;
	const parent = container.getAttribute("data-id") ?? "";
	const box = container.getBoundingClientRect();
	const style = getComputedStyle(container);
	const horizontal = (style.display.includes("flex") && style.flexDirection.startsWith("row")) || style.display.includes("grid");
	const items = [...container.children].filter((child) => {
		const id = child.getAttribute("data-id");
		const rect = child.getBoundingClientRect();
		return id && !skip.has(id) && rect.width + rect.height > 0;
	});
	if (items.length === 0) {
		const left = box.left + parseFloat(style.paddingLeft);
		const top = box.top + parseFloat(style.paddingTop);
		return {
			slot: { parent, before: null },
			element: container,
			box,
			line: { left, top: top - 1, width: Math.max(box.right - parseFloat(style.paddingRight) - left, 2), height: 2 },
		};
	}
	let best = { score: Infinity, before: null as string | null, line: { left: 0, top: 0, width: 0, height: 0 } };
	items.forEach((child, index) => {
		const rect = child.getBoundingClientRect();
		const [crossStart, crossEnd, main, cross] = horizontal ? [rect.top, rect.bottom, x, y] : [rect.left, rect.right, y, x];
		const crossGap = Math.max(crossStart - cross, 0, cross - crossEnd);
		const edges: [number, string | null][] = [
			[horizontal ? rect.left : rect.top, child.getAttribute("data-id")],
			[horizontal ? rect.right : rect.bottom, items[index + 1]?.getAttribute("data-id") ?? null],
		];
		for (const [at, before] of edges) {
			const score = Math.abs(main - at) + 4 * crossGap;
			if (score >= best.score) continue;
			let line = { left: rect.left, top: at - 1, width: rect.width, height: 2 };
			if (horizontal) line = { left: at - 1, top: rect.top, width: 2, height: rect.height };
			best = { score, before, line };
		}
	});
	return { slot: { parent, before: best.before }, element: container, box, line: best.line };
}

export function startElementDrag(event: PointerEvent, pressed: Element, owner: string) {
	const start = { x: event.clientX, y: event.clientY };
	let last = start;
	let copy = event.altKey;
	let moved = false;
	let frame = 0;
	let shown = "";
	let slot: Slot | null = null;
	let ids: string[] = [];
	let previews: { element: HTMLElement; style: string | null; scale: number }[] = [];
	let absolute = false;
	const line = indicator("line");
	const outline = indicator("box");
	const shadows = [...document.querySelectorAll("[data-frame-preview]")].flatMap((host) => (host.shadowRoot ? [host.shadowRoot] : []));
	const boxes = [...document.querySelectorAll<HTMLElement>("[data-selection-box]")];

	const begin = () => {
		ids = dragIds(owner);
		const tree = pressed.getRootNode();
		previews = ids.flatMap((id) => {
			const found = (tree instanceof ShadowRoot ? tree.querySelector(`[data-id="${CSS.escape(id)}"]`) : null) ?? elementOf(id);
			if (!(found instanceof HTMLElement)) return [];
			const root = found.getRootNode();
			const host = root instanceof ShadowRoot ? (root.host as HTMLElement) : null;
			const scale = host ? host.getBoundingClientRect().width / host.offsetWidth || 1 : 1;
			return [{ element: found, style: found.getAttribute("style"), scale }];
		});
		absolute = previews.length === 1 && ["absolute", "fixed"].includes(getComputedStyle(previews[0].element).position);
		for (const { element } of previews) {
			if (getComputedStyle(element).position === "static") element.style.position = "relative";
			element.style.zIndex = "2147483647";
			element.style.pointerEvents = "none";
		}
		for (const shadow of shadows) shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, quiet];
		for (const box of boxes) box.style.visibility = "hidden";
		document.getSelection()?.removeAllRanges();
	};

	const show = () => {
		const key = `${last.x}:${last.y}`;
		if (key === shown) return;
		shown = key;
		const dx = last.x - start.x;
		const dy = last.y - start.y;
		for (const { element, scale } of previews) element.style.translate = `${dx / scale}px ${dy / scale}px`;
		if (absolute) return;
		const found = slotAt(last.x, last.y, new Set(ids));
		slot = found?.slot ?? null;
		place(line, found?.line ?? null);
		place(outline, found?.box ?? null);
	};

	const follow = () => {
		show();
		frame = requestAnimationFrame(follow);
	};

	const finish = (commit: boolean) => {
		window.removeEventListener("pointermove", move);
		window.removeEventListener("pointerup", up);
		window.removeEventListener("keydown", key, true);
		window.removeEventListener("keyup", key, true);
		cancelAnimationFrame(frame);
		gesture.cancel = null;
		line.remove();
		outline.remove();
		if (!moved) return;
		if (commit) swallowClick();
		else window.addEventListener("pointerup", swallowClick, { once: true });
		const dx = last.x - start.x;
		const dy = last.y - start.y;
		const offset = previews[0] && {
			left: previews[0].element.offsetLeft + dx / previews[0].scale,
			top: previews[0].element.offsetTop + dy / previews[0].scale,
		};
		for (const { element, style } of previews) {
			if (style === null) element.removeAttribute("style");
			else element.setAttribute("style", style);
		}
		for (const shadow of shadows) shadow.adoptedStyleSheets = shadow.adoptedStyleSheets.filter((sheet) => sheet !== quiet);
		for (const box of boxes) box.style.visibility = "";
		if (!commit) return;
		if (!absolute) {
			if (slot) drop(ids, slot, copy);
			return;
		}
		const { project, snapshot, selectMany } = useStore.getState();
		const node = snapshot.nodes.get(ids[0]);
		if (!project || !node || !offset || (dx === 0 && dy === 0)) return;
		const className = setClasses(node.class, OFFSETS, [`left-[${round(offset.left)}px]`, `top-[${round(offset.top)}px]`]);
		const { element, style } = previews[0];
		if (!copy) Object.assign(element.style, { left: `${offset.left}px`, top: `${offset.top}px`, right: "auto", bottom: "auto" });
		const restore = () => {
			if (style === null) element.removeAttribute("style");
			else element.setAttribute("style", style);
		};
		const input = toInput(snapshot, node.id);
		const copyId = newId("n");
		let op: Op = { op: "update", id: node.id, class: className };
		if (copy && input)
			op = {
				op: "insert",
				parent: node.parent,
				index: (snapshot.nodes.get(node.parent)?.children.indexOf(node.id) ?? 0) + 1,
				node: { ...input, id: copyId, class: className },
			};
		api.applyOps(project.id, [op])
			.then((report) => {
				if (report.failed.length > 0) restore();
				for (const failed of report.failed) toast.add({ title: t("Could not move the layer"), description: failed.error, type: "error" });
				if (report.failed.length === 0) selectMany([op.op === "insert" ? copyId : node.id]);
			})
			.catch((error) => {
				restore();
				toast.add({ title: t("Could not move the layer"), description: errorMessage(error), type: "error" });
			});
	};

	const move = (next: PointerEvent) => {
		last = { x: next.clientX, y: next.clientY };
		copy = next.altKey;
		if (moved || Math.hypot(last.x - start.x, last.y - start.y) <= 3) return;
		moved = true;
		gesture.cancel = () => finish(false);
		begin();
		follow();
	};
	const up = (next: PointerEvent) => {
		last = { x: next.clientX, y: next.clientY };
		copy = next.altKey;
		finish(true);
	};
	const key = (next: KeyboardEvent) => {
		copy = next.altKey;
		if (!moved || !cancels(next)) return;
		next.preventDefault();
		next.stopImmediatePropagation();
		finish(false);
	};
	window.addEventListener("pointermove", move);
	window.addEventListener("pointerup", up);
	window.addEventListener("keydown", key, true);
	window.addEventListener("keyup", key, true);
}
