import type { Frame } from "@/lib/api";
import type { Snapshot } from "@/lib/store";

export const MOBILE_WIDTH = 390;
export const MOBILE_HEIGHT = 844;
export const MOBILE_GAP = 80;

type RootLayout = { kind?: string; frame?: { width: number } };
type View = { x: number; y: number; zoom: number };

export function isResponsive(node: RootLayout | undefined) {
	return node?.kind === "screen" && (node.frame?.width ?? 0) >= 1024;
}

export function isFixed(node: { kind?: string } | undefined) {
	return node?.kind === "screen" || node?.kind === "slide";
}

export function canvasWidth(node: RootLayout | undefined) {
	return (node?.frame?.width ?? 0) + (isResponsive(node) ? MOBILE_GAP + MOBILE_WIDTH : 0);
}

class Heights extends Map<string, number> {
	readonly listeners = new Set<(key: string, height: number) => void>();

	override set(key: string, height: number) {
		if (!Number.isFinite(height) || height <= 0 || this.get(key) === height) return this;
		super.set(key, height);
		for (const notify of this.listeners) notify(key, height);
		return this;
	}
}

const projectHeights = new Map<string, Heights>();

export function measuredHeights(projectId: string) {
	let heights = projectHeights.get(projectId);
	if (!heights) {
		heights = new Heights();
		projectHeights.set(projectId, heights);
	}
	return heights;
}

type Entry = Frame & { id: string; order: number; minHeight: number; fixed: boolean; parent?: Branch };
type Branch = Frame & { children: (Entry | Branch)[]; parent?: Branch };

function fit(branch: Branch) {
	let left = Infinity;
	let top = Infinity;
	let right = -Infinity;
	let bottom = -Infinity;
	for (const child of branch.children) {
		left = Math.min(left, child.x);
		top = Math.min(top, child.y);
		right = Math.max(right, child.x + child.width);
		bottom = Math.max(bottom, child.y + child.height);
	}
	branch.x = left;
	branch.y = top;
	branch.width = right - left;
	branch.height = bottom - top;
}

function partition(entries: Entry[]): Branch {
	const branch: Branch = { x: 0, y: 0, width: 0, height: 0, children: entries };
	fit(branch);
	if (entries.length > 12) {
		const axis = branch.width >= branch.height ? "x" : "y";
		entries.sort((a, b) => a[axis] - b[axis]);
		const middle = entries.length >>> 1;
		branch.children = [partition(entries.slice(0, middle)), partition(entries.slice(middle))];
	}
	for (const child of branch.children) child.parent = branch;
	return branch;
}

export class CanvasGeometry {
	private readonly entries = new Map<string, Entry>();
	private readonly tree?: Branch;
	private readonly heights: Heights;

	constructor(snapshot: Snapshot, roots: readonly string[], heights: Heights) {
		this.heights = heights;
		for (const [order, id] of roots.entries()) {
			const node = snapshot.nodes.get(id);
			const frame = node?.frame;
			if (!frame || frame.width <= 0) continue;
			const fixed = isFixed(node);
			const component = node?.kind === "component";
			const key = `${id}:d`;
			let height = frame.height;
			let minHeight = frame.height;
			if (!fixed) {
				minHeight = component ? 0 : Math.max(80, frame.height);
				const fallback = component ? 400 : 4000;
				height = Math.max(minHeight, heights.get(key) ?? (frame.height || fallback));
			}
			this.entries.set(key, { ...frame, height, id, order, minHeight, fixed });
			if (!isResponsive(node)) continue;
			const mobileKey = `${id}:m`;
			this.entries.set(mobileKey, {
				id,
				order,
				x: frame.x + frame.width + MOBILE_GAP,
				y: frame.y,
				width: MOBILE_WIDTH,
				height: Math.max(MOBILE_HEIGHT, heights.get(mobileKey) ?? frame.height),
				minHeight: MOBILE_HEIGHT,
				fixed: false,
			});
		}
		if (this.entries.size) this.tree = partition([...this.entries.values()]);
	}

	get extent(): Readonly<Frame> | undefined {
		return this.tree;
	}

	bounds(id: string, mobile = false): Readonly<Frame> | undefined {
		return this.entries.get(`${id}:${mobile ? "m" : "d"}`);
	}

	observe(onChange: () => void) {
		const update = (key: string, measured: number) => {
			const entry = this.entries.get(key);
			if (!entry || entry.fixed) return;
			const height = Math.max(entry.minHeight, measured);
			if (entry.height === height) return;
			entry.height = height;
			for (let branch = entry.parent; branch; branch = branch.parent) {
				const previous = branch.height;
				fit(branch);
				if (branch.height === previous) break;
			}
			onChange();
		};
		this.heights.listeners.add(update);
		for (const [key, entry] of this.entries) {
			if (entry.fixed) continue;
			const measured = this.heights.get(key);
			if (measured !== undefined) update(key, measured);
		}
		return () => {
			this.heights.listeners.delete(update);
		};
	}

	query(view: View, width: number, height: number, margin = 0) {
		if (width <= 0 || height <= 0 || view.zoom <= 0) return [];
		return this.intersect(
			(-view.x - width * margin) / view.zoom,
			(-view.y - height * margin) / view.zoom,
			(width * (1 + margin) - view.x) / view.zoom,
			(height * (1 + margin) - view.y) / view.zoom,
		);
	}

	intersect(left: number, top: number, right: number, bottom: number) {
		const hits = new Map<string, number>();
		const stack: (Entry | Branch)[] = this.tree ? [this.tree] : [];
		while (stack.length) {
			const node = stack.pop()!;
			if (node.x > right || node.y > bottom || node.x + node.width < left || node.y + node.height < top) continue;
			if ("children" in node) stack.push(...node.children);
			else hits.set(node.id, node.order);
		}
		return [...hits].sort((a, b) => a[1] - b[1]).map(([id]) => id);
	}
}

export function frameContent(root: string, mobile = false) {
	const wrapper = document.querySelector<HTMLElement>(`[${mobile ? "data-mobile" : "data-frame"}="${CSS.escape(root)}"]`);
	return wrapper?.querySelector("[data-frame-preview]")?.shadowRoot ?? wrapper?.querySelector("iframe")?.contentDocument;
}

export function localBounds(element: Element) {
	const rect = element.getBoundingClientRect();
	const tree = element.getRootNode();
	if (!(tree instanceof ShadowRoot)) return rect;
	const host = tree.host as HTMLElement,
		box = host.getBoundingClientRect(),
		scale = box.width / host.offsetWidth;
	return new DOMRect((rect.left - box.left) / scale, (rect.top - box.top) / scale, rect.width / scale, rect.height / scale);
}
