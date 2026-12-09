import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { create } from "zustand";
import { deleteSelection } from "@/canvas/actions";
import { localBounds } from "@/canvas/geometry";
import { toast } from "@/components/ui/toast";
import { api, errorMessage, type NodeInput, type Op } from "@/lib/api";
import { t } from "@/lib/i18n";
import { type DocNode, type Override, type PropDef, resolveProps, type Snapshot, useStore } from "@/lib/store";

export const useRename = create<{ id: string | null }>(() => ({ id: null }));

let clipboard: { project: string; nodes: NodeInput[]; marker: string } | null = null;

const DISPLAY = new Set(["block", "inline-block", "inline", "grid", "inline-grid", "flex", "inline-flex", "flow-root", "contents", "table", "hidden"]);

export function clipboardMarker() {
	return clipboard?.marker ?? null;
}

export function newId(prefix: string) {
	return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

async function apply(ops: Op[], failure: string) {
	const project = useStore.getState().project;
	if (!project || ops.length === 0) return false;
	const report = await api.applyOps(project.id, ops).catch((error) => ({ applied: [], failed: [{ index: 0, error: errorMessage(error) }] }));
	for (const failed of report.failed) toast.add({ title: failure, description: failed.error, type: "error" });
	return report.failed.length === 0;
}

function isRoot(snapshot: Snapshot, id: string) {
	return snapshot.roots.includes(id);
}

export function rootOf(snapshot: Snapshot, id: string) {
	let root = id;
	while (snapshot.nodes.get(root)?.parent) root = snapshot.nodes.get(root)?.parent ?? "";
	return root;
}

export function elementOf(id: string, part?: string | null) {
	const { snapshot } = useStore.getState();
	const mount = document.querySelector(`[data-frame="${CSS.escape(rootOf(snapshot, id))}"] [data-frame-preview]`)?.shadowRoot;
	let selector = `[data-id="${CSS.escape(id)}"]`;
	if (part) selector += `[data-node="${CSS.escape(part)}"]`;
	return mount?.querySelector<HTMLElement>(selector) ?? null;
}

export function isLocked(node: DocNode | undefined) {
	const value = node?.attrs["data-locked"];
	return value !== undefined && value !== null && value !== false;
}

export function isHidden(node: DocNode | undefined) {
	const value = node?.attrs["data-hidden"];
	return value !== undefined && value !== null && value !== false;
}

export function elements() {
	const { snapshot, selection, part } = useStore.getState();
	if (part) return [];
	const picked = new Set(selection);
	return selection.filter((id) => {
		if (!snapshot.nodes.has(id) || isRoot(snapshot, id)) return false;
		let parent = snapshot.nodes.get(id)?.parent;
		while (parent) {
			if (picked.has(parent)) return false;
			parent = snapshot.nodes.get(parent)?.parent;
		}
		return true;
	});
}

export function toInput(snapshot: Snapshot, id: string, overrides?: Record<string, Override>): NodeInput | null {
	const node = snapshot.nodes.get(id);
	if (!node) return null;
	if (node.tag === "instance")
		return { tag: "instance", component: node.component, overrides: node.overrides ?? {}, props: node.props ?? {}, class: node.class, attrs: node.attrs };
	const patch = overrides?.[id];
	if (patch?.hidden) return null;
	const text = patch?.text ?? node.text;
	return {
		tag: node.tag,
		class: patch?.class ?? node.class,
		...(text !== undefined && { text }),
		attrs: { ...node.attrs, ...patch?.attrs },
		style: node.style,
		children: node.children.flatMap((child) => toInput(snapshot, child, overrides) ?? []),
	};
}

export function sortedByIndex(snapshot: Snapshot, ids: string[]) {
	const index = (id: string) => snapshot.nodes.get(snapshot.nodes.get(id)?.parent ?? "")?.children.indexOf(id) ?? 0;
	return [...ids].sort((a, b) => index(a) - index(b));
}

export function canCopyElements() {
	return elements().length > 0;
}

export function copyElements() {
	const { project, snapshot } = useStore.getState();
	const ids = sortedByIndex(snapshot, elements());
	if (!project || ids.length === 0) return false;
	const nodes = ids.flatMap((id) => toInput(snapshot, id) ?? []);
	const marker = `esquo:${ids.length}:${crypto.randomUUID()}`;
	clipboard = { project: project.id, nodes, marker };
	writeText(marker).catch(() => {});
	return true;
}

export async function cutElements() {
	if (!copyElements()) return false;
	await deleteSelection();
	return true;
}

export async function pasteElements(replace = false) {
	const { project, snapshot, selected, selection, part, select, selectMany } = useStore.getState();
	if (!project || !clipboard) return false;
	if (clipboard.project !== project.id) {
		toast.add({ title: t("Could not paste"), description: t("Layers can only be pasted in the project they were copied from."), type: "error" });
		return true;
	}
	const target = selected && !part ? snapshot.nodes.get(selected) : undefined;
	const nodes = clipboard.nodes.map((node) => ({ ...node, id: newId("n") }));
	let ops: Op[];
	if (!target) {
		ops = nodes.map((node) => ({ op: "add_root", kind: "section", name: t("Pasted layers"), node }));
	} else if (replace && !isRoot(snapshot, target.id)) {
		const parent = snapshot.nodes.get(target.parent);
		const index = parent?.children.indexOf(target.id) ?? 0;
		ops = [
			...nodes.map((node, offset): Op => ({ op: "insert", parent: target.parent, index: index + offset, node })),
			...selection.filter((id) => !isRoot(snapshot, id)).map((id): Op => ({ op: "delete", id })),
		];
	} else {
		const container = target.tag !== "instance" && (isRoot(snapshot, target.id) || target.children.length > 0);
		const parent = container ? target.id : target.parent;
		const index = container ? target.children.length : (snapshot.nodes.get(target.parent)?.children.indexOf(target.id) ?? -1) + 1;
		ops = nodes.map((node, offset) => ({ op: "insert", parent, index: index + offset, node }));
	}
	if (await apply(ops, t("Could not paste"))) {
		if (nodes.length === 1) select(nodes[0].id as string);
		else selectMany(nodes.map((node) => node.id as string));
	}
	return true;
}

export async function duplicateElements() {
	const { snapshot, selectMany } = useStore.getState();
	const ids = sortedByIndex(snapshot, elements());
	if (ids.length === 0) return;
	const created: string[] = [];
	const shift = new Map<string, number>();
	const ops = ids.flatMap((id): Op[] => {
		const node = snapshot.nodes.get(id);
		const input = toInput(snapshot, id);
		if (!node || !input) return [];
		const copy = newId("n");
		created.push(copy);
		const offset = shift.get(node.parent) ?? 0;
		shift.set(node.parent, offset + 1);
		const index = (snapshot.nodes.get(node.parent)?.children.indexOf(id) ?? 0) + 1 + offset;
		return [{ op: "insert", parent: node.parent, index, node: { ...input, id: copy } }];
	});
	if (await apply(ops, t("Could not duplicate"))) selectMany(created);
}

function groupableRoots() {
	const { snapshot, selection } = useStore.getState();
	if (selection.length === 0 || !selection.every((id) => isRoot(snapshot, id))) return [];
	if (selection.some((id) => snapshot.roots.some((other) => snapshot.nodes.get(other)?.section === id))) return [];
	return selection;
}

function sectionsWithMembers() {
	const { snapshot, selection } = useStore.getState();
	const sections = selection.filter((id) => snapshot.roots.some((other) => snapshot.nodes.get(other)?.section === id));
	return sections.length === selection.length ? sections : [];
}

export function canGroup() {
	const { snapshot } = useStore.getState();
	const ids = elements();
	if (groupableRoots().length > 0) return true;
	return ids.length > 0 && new Set(ids.map((id) => snapshot.nodes.get(id)?.parent)).size === 1;
}

export async function groupSelection() {
	const { snapshot, select } = useStore.getState();
	if (!canGroup()) return;
	const roots = groupableRoots();
	if (roots.length > 0) {
		const section = newId("section");
		if (await apply([{ op: "group", ids: roots, id: section, name: "Section" }], t("Could not group"))) select(section);
		return;
	}
	const ids = sortedByIndex(snapshot, elements());
	const parent = snapshot.nodes.get(snapshot.nodes.get(ids[0])?.parent ?? "");
	if (!parent) return;
	const classes = parent.class.split(/\s+/);
	const flex = classes.includes("flex") || classes.includes("inline-flex");
	const wrapper = flex ? ["flex", ...classes.filter((name) => /^(flex-col|flex-row|gap-|items-)/.test(name))].join(" ") : "";
	const group = newId("group");
	const ops: Op[] = [
		{ op: "insert", parent: parent.id, index: parent.children.indexOf(ids[0]), node: { id: group, tag: "div", class: wrapper } },
		...ids.map((id, index): Op => ({ op: "move", id, parent: group, index })),
	];
	if (await apply(ops, t("Could not group"))) select(group);
}

export function canUngroup() {
	const { snapshot } = useStore.getState();
	const ids = elements();
	if (sectionsWithMembers().length > 0) return true;
	return ids.length > 0 && ids.every((id) => (snapshot.nodes.get(id)?.children.length ?? 0) > 0);
}

export async function ungroupSelection() {
	const { snapshot, selectMany } = useStore.getState();
	if (!canUngroup()) return;
	const sections = sectionsWithMembers();
	if (sections.length > 0) {
		const freed = snapshot.roots.filter((id) => sections.includes(snapshot.nodes.get(id)?.section ?? ""));
		if (
			await apply(
				sections.map((id): Op => ({ op: "delete", id })),
				t("Could not ungroup"),
			)
		)
			selectMany(freed);
		return;
	}
	const freed: string[] = [];
	const ops = elements().flatMap((id): Op[] => {
		const node = snapshot.nodes.get(id);
		const parent = node && snapshot.nodes.get(node.parent);
		if (!node || !parent) return [];
		const index = parent.children.indexOf(id);
		freed.push(...node.children);
		return [...node.children.map((child, offset): Op => ({ op: "move", id: child, parent: parent.id, index: index + offset })), { op: "delete", id }];
	});
	if (await apply(ops, t("Could not ungroup"))) selectMany(freed);
}

export function canAddFlex() {
	const { snapshot, selection, part } = useStore.getState();
	const node = selection.length === 1 && !part ? snapshot.nodes.get(selection[0]) : undefined;
	if (!node || node.tag === "instance" || node.children.length === 0) return false;
	const classes = node.class.split(/\s+/);
	return !classes.includes("flex") && !classes.includes("inline-flex");
}

export async function addFlexLayout() {
	const { snapshot, selection } = useStore.getState();
	if (!canAddFlex()) return;
	const node = snapshot.nodes.get(selection[0]) as DocNode;
	const boxes = node.children.flatMap((child) => {
		const element = elementOf(child);
		return element ? [localBounds(element)] : [];
	});
	const spread = (start: (box: DOMRect) => number) => Math.max(...boxes.map(start)) - Math.min(...boxes.map(start));
	const row = boxes.length > 1 && spread((box) => box.left + box.width / 2) > spread((box) => box.top + box.height / 2);
	const sorted = [...boxes].sort((a, b) => (row ? a.left - b.left : a.top - b.top));
	const gaps = sorted.slice(1).map((box, index) => (row ? box.left - sorted[index].right : box.top - sorted[index].bottom));
	const gap = gaps.length > 0 ? Math.max(0, Math.round(gaps.reduce((total, value) => total + value, 0) / gaps.length / 4)) : 0;
	const kept = node.class.split(/\s+/).filter((name) => name && !DISPLAY.has(name) && !/^(flex-(row|col)(-reverse)?|gap-)/.test(name));
	const next = [...kept, "flex", row ? "" : "flex-col", gap > 0 ? `gap-${gap}` : ""].filter(Boolean).join(" ");
	await apply([{ op: "update", id: node.id, class: next }], t("Could not add flex layout"));
}

export function canMakeComponent() {
	const { snapshot } = useStore.getState();
	const ids = elements();
	const node = snapshot.nodes.get(ids[0]);
	return ids.length === 1 && node?.tag !== "instance" && node?.kind !== "component";
}

export async function makeComponent() {
	const { snapshot } = useStore.getState();
	if (!canMakeComponent()) return;
	const node = snapshot.nodes.get(elements()[0]) as DocNode;
	const name = node.name || node.text?.slice(0, 32) || node.attrs["aria-label"]?.toString() || t("Component");
	if (await apply([{ op: "make_component", id: node.id, name }], t("Could not create the component")))
		toast.add({ title: t("“{name}” created", { name }), type: "success" });
}

function selectedInstance() {
	const { snapshot, selected, selection } = useStore.getState();
	const node = selected && selection.length === 1 ? snapshot.nodes.get(selected) : undefined;
	return node?.tag === "instance" ? node : undefined;
}

export function canGoToMain() {
	return Boolean(selectedInstance()?.component);
}

export function goToMainComponent() {
	const { snapshot, part, revealNode } = useStore.getState();
	const instance = selectedInstance();
	if (!instance?.component) return;
	revealNode(part && snapshot.nodes.has(part) ? part : instance.component);
}

export function canDetach() {
	return Boolean(selectedInstance()) && !useStore.getState().part;
}

export async function detachInstance() {
	const { snapshot, select } = useStore.getState();
	const instance = selectedInstance();
	const component = instance?.component ? snapshot.nodes.get(instance.component) : undefined;
	if (!instance || !component || !canDetach()) return;
	const overrides = resolveProps(component.id, (component.props ?? {}) as Record<string, PropDef>, instance.props ?? {}, instance.overrides ?? {});
	const input = toInput(snapshot, component.id, overrides);
	const parent = snapshot.nodes.get(instance.parent);
	if (!input || !parent) return;
	const id = newId("n");
	const attrs = { ...input.attrs, ...instance.attrs };
	const className = [input.class, instance.class].filter(Boolean).join(" ");
	const ops: Op[] = [
		{ op: "insert", parent: parent.id, index: parent.children.indexOf(instance.id), node: { ...input, id, class: className, attrs } },
		{ op: "delete", id: instance.id },
	];
	if (await apply(ops, t("Could not detach the instance"))) select(id);
}

export type Arrange = "front" | "forward" | "backward" | "back";

export function canArrange() {
	return elements().length > 0;
}

export async function arrangeSelection(arrange: Arrange) {
	const { snapshot } = useStore.getState();
	const ids = sortedByIndex(snapshot, elements());
	if (ids.length === 0) return;
	const ordered = arrange === "front" || arrange === "forward" ? [...ids].reverse() : ids;
	const counts = new Map<string, number>();
	const ops = ordered.flatMap((id): Op[] => {
		const node = snapshot.nodes.get(id);
		const siblings = node && snapshot.nodes.get(node.parent)?.children;
		if (!node || !siblings) return [];
		const placed = counts.get(node.parent) ?? 0;
		counts.set(node.parent, placed + 1);
		const current = siblings.indexOf(id);
		const last = siblings.length - 1;
		const index = {
			front: last - placed,
			forward: Math.min(current + 1, last),
			backward: Math.max(current - 1, 0),
			back: placed,
		}[arrange];
		return index === current ? [] : [{ op: "move", id, parent: node.parent, index }];
	});
	await apply(ops, t("Could not reorder"));
}

export function canToggle() {
	const { snapshot, selection, part } = useStore.getState();
	if (part) return selection.length === 1;
	return selection.length > 0 && selection.every((id) => snapshot.nodes.has(id) && !isRoot(snapshot, id));
}

export async function toggleHidden(ids?: string[]) {
	const { snapshot, selection, part } = useStore.getState();
	if (!ids && part) {
		const instance = snapshot.nodes.get(selection[0]);
		if (!instance) return;
		const overrides = instance.overrides ?? {};
		const patch = { ...overrides[part] };
		if (patch.hidden) delete patch.hidden;
		else patch.hidden = true;
		await apply([{ op: "update", id: instance.id, overrides: { ...overrides, [part]: patch } }], t("Could not hide the layer"));
		return;
	}
	const targets = (ids ?? selection).filter((id) => snapshot.nodes.has(id) && !isRoot(snapshot, id));
	const hide = !targets.every((id) => isHidden(snapshot.nodes.get(id)));
	await apply(
		targets.map((id) => ({ op: "update", id, attrs: { "data-hidden": hide ? true : null } })),
		t("Could not hide the layer"),
	);
}

export async function toggleLocked(ids?: string[]) {
	const { snapshot, selection } = useStore.getState();
	const targets = (ids ?? selection).filter((id) => snapshot.nodes.has(id) && !isRoot(snapshot, id));
	const lock = !targets.every((id) => isLocked(snapshot.nodes.get(id)));
	await apply(
		targets.map((id) => ({ op: "update", id, attrs: { "data-locked": lock ? true : null } })),
		t("Could not lock the layer"),
	);
}

export function canRename() {
	const { selection, part } = useStore.getState();
	return selection.length === 1 && !part;
}

export function startRename() {
	const { selection } = useStore.getState();
	if (canRename()) useRename.setState({ id: selection[0] });
}

export async function renameLayer(id: string, name: string) {
	const node = useStore.getState().snapshot.nodes.get(id);
	useRename.setState({ id: null });
	if (!node || name.trim() === (node.name ?? "")) return;
	await apply([{ op: "update", id, name: name.trim() }], t("Could not rename the layer"));
}

function componentChildren(snapshot: Snapshot, id: string) {
	return snapshot.nodes.get(id)?.children ?? [];
}

export function selectChild() {
	const { snapshot, selected, selection, part, select } = useStore.getState();
	const node = selected && selection.length === 1 ? snapshot.nodes.get(selected) : undefined;
	if (!node) return false;
	if (node.tag === "instance") {
		const children = componentChildren(snapshot, part ?? node.component ?? "");
		if (children.length === 0) return false;
		select(node.id, children[0]);
		return true;
	}
	const child = node.children.find((id) => !isHidden(snapshot.nodes.get(id)));
	if (!child) return false;
	select(child);
	return true;
}

export function selectParent() {
	const { snapshot, selected, selection, part, select } = useStore.getState();
	const node = selected && selection.length === 1 ? snapshot.nodes.get(selected) : undefined;
	if (!node) return false;
	if (part) {
		const parent = snapshot.nodes.get(part)?.parent;
		if (!parent || parent === node.component) select(node.id);
		else select(node.id, parent);
		return true;
	}
	if (!node.parent) return false;
	select(node.parent);
	return true;
}

export function selectSibling(step: 1 | -1) {
	const { snapshot, selected, selection, part, select } = useStore.getState();
	const node = selected && selection.length === 1 ? snapshot.nodes.get(selected) : undefined;
	if (!node) return false;
	const current = part ?? node.id;
	const parent = snapshot.nodes.get(snapshot.nodes.get(current)?.parent ?? "");
	if (!parent || parent.children.length < 2) return false;
	const index = parent.children.indexOf(current);
	const next = parent.children[(index + step + parent.children.length) % parent.children.length];
	if (part) select(node.id, next);
	else select(next);
	return true;
}

export type Command = {
	id: string;
	label: string;
	shortcut?: string;
	keys?: (event: KeyboardEvent) => boolean;
	enabled: () => boolean;
	run: () => unknown;
	destructive?: boolean;
};

const plain = (event: KeyboardEvent) => !event.metaKey && !event.ctrlKey && !event.altKey;
const command = (event: KeyboardEvent) => (event.metaKey || event.ctrlKey) && !event.altKey;

export const layerCommands: Command[][] = [
	[
		{ id: "copy", label: t("Copy"), shortcut: "⌘C", enabled: canCopyElements, run: copyElements },
		{ id: "cut", label: t("Cut"), shortcut: "⌘X", enabled: canCopyElements, run: cutElements },
		{ id: "paste", label: t("Paste"), shortcut: "⌘V", enabled: () => clipboard !== null, run: () => pasteElements() },
		{
			id: "paste-replace",
			label: t("Paste to replace"),
			shortcut: "⇧⌘R",
			keys: (event) => command(event) && event.shiftKey && event.code === "KeyR",
			enabled: () => clipboard !== null && canCopyElements(),
			run: () => pasteElements(true),
		},
		{
			id: "duplicate",
			label: t("Duplicate"),
			shortcut: "⌘D",
			keys: (event) => command(event) && !event.shiftKey && event.code === "KeyD",
			enabled: canCopyElements,
			run: duplicateElements,
		},
	],
	[
		{
			id: "group",
			label: t("Group selection"),
			shortcut: "⌘G",
			keys: (event) => command(event) && !event.shiftKey && event.code === "KeyG",
			enabled: canGroup,
			run: groupSelection,
		},
		{
			id: "ungroup",
			label: t("Ungroup selection"),
			shortcut: "⇧⌘G",
			keys: (event) => command(event) && event.shiftKey && event.code === "KeyG",
			enabled: canUngroup,
			run: ungroupSelection,
		},
		{
			id: "flex",
			label: t("Add flex layout"),
			shortcut: "⇧A",
			keys: (event) => plain(event) && event.shiftKey && event.code === "KeyA",
			enabled: canAddFlex,
			run: addFlexLayout,
		},
	],
	[
		{
			id: "component",
			label: t("Create component"),
			shortcut: "⌥⌘K",
			keys: (event) => (event.metaKey || event.ctrlKey) && event.altKey && event.code === "KeyK",
			enabled: canMakeComponent,
			run: makeComponent,
		},
		{ id: "main", label: t("Go to main component"), enabled: canGoToMain, run: goToMainComponent },
		{
			id: "detach",
			label: t("Detach instance"),
			shortcut: "⌥⌘B",
			keys: (event) => (event.metaKey || event.ctrlKey) && event.altKey && event.code === "KeyB",
			enabled: canDetach,
			run: detachInstance,
		},
	],
	[
		{
			id: "front",
			label: t("Bring to front"),
			shortcut: "⌥⌘]",
			keys: (event) => (event.metaKey || event.ctrlKey) && event.altKey && event.code === "BracketRight",
			enabled: canArrange,
			run: () => arrangeSelection("front"),
		},
		{
			id: "forward",
			label: t("Bring forward"),
			shortcut: "⌘]",
			keys: (event) => command(event) && event.code === "BracketRight",
			enabled: canArrange,
			run: () => arrangeSelection("forward"),
		},
		{
			id: "backward",
			label: t("Send backward"),
			shortcut: "⌘[",
			keys: (event) => command(event) && event.code === "BracketLeft",
			enabled: canArrange,
			run: () => arrangeSelection("backward"),
		},
		{
			id: "back",
			label: t("Send to back"),
			shortcut: "⌥⌘[",
			keys: (event) => (event.metaKey || event.ctrlKey) && event.altKey && event.code === "BracketLeft",
			enabled: canArrange,
			run: () => arrangeSelection("back"),
		},
	],
	[
		{
			id: "hide",
			label: t("Show/Hide"),
			shortcut: "⇧⌘H",
			keys: (event) => command(event) && event.shiftKey && event.code === "KeyH",
			enabled: canToggle,
			run: () => toggleHidden(),
		},
		{
			id: "lock",
			label: t("Lock/Unlock"),
			shortcut: "⇧⌘L",
			keys: (event) => command(event) && event.shiftKey && event.code === "KeyL",
			enabled: () => canToggle() && !useStore.getState().part,
			run: () => toggleLocked(),
		},
		{
			id: "rename",
			label: t("Rename"),
			shortcut: "⌘R",
			keys: (event) => command(event) && !event.shiftKey && event.code === "KeyR",
			enabled: canRename,
			run: startRename,
		},
	],
];

const navigation: Command[] = [
	{ id: "child", label: t("Select child"), keys: (event) => plain(event) && !event.shiftKey && event.key === "Enter", enabled: () => true, run: selectChild },
	{
		id: "parent",
		label: t("Select parent"),
		keys: (event) => plain(event) && event.shiftKey && event.key === "Enter",
		enabled: () => true,
		run: selectParent,
	},
	{
		id: "next",
		label: t("Select next sibling"),
		keys: (event) => plain(event) && !event.shiftKey && event.key === "Tab",
		enabled: () => true,
		run: () => selectSibling(1),
	},
	{
		id: "previous",
		label: t("Select previous sibling"),
		keys: (event) => plain(event) && event.shiftKey && event.key === "Tab",
		enabled: () => true,
		run: () => selectSibling(-1),
	},
];

export function runShortcut(event: KeyboardEvent) {
	if (useStore.getState().selection.length === 0) return false;
	const active = document.activeElement;
	const free = !active || active === document.body || active.hasAttribute("data-frame-preview");
	for (const item of [...(free ? navigation : []), ...layerCommands.flat()]) {
		if (!item.keys?.(event)) continue;
		if (!item.enabled()) return false;
		event.preventDefault();
		const result = item.run();
		return result !== false;
	}
	return false;
}

export function hasLayerCommands() {
	return layerCommands.flat().some((item) => item.enabled());
}
