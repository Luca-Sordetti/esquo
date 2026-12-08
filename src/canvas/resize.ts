import { round, setClasses, sized, spacingUnit } from "@/canvas/classes";
import { cancels, gesture, swallowClick } from "@/canvas/drag";
import { localBounds } from "@/canvas/geometry";
import { toast } from "@/components/ui/toast";
import { api, errorMessage, type Op } from "@/lib/api";
import { t } from "@/lib/i18n";
import { useStore } from "@/lib/store";

const HANDLES = {
	n: [0, -1],
	s: [0, 1],
	e: [1, 0],
	w: [-1, 0],
	ne: [1, -1],
	nw: [-1, -1],
	se: [1, 1],
	sw: [-1, 1],
} as const;
const CURSORS: Record<keyof typeof HANDLES, string> = {
	n: "ns-resize",
	s: "ns-resize",
	e: "ew-resize",
	w: "ew-resize",
	ne: "nesw-resize",
	sw: "nesw-resize",
	nw: "nwse-resize",
	se: "nwse-resize",
};

export function addResizeHandles(overlay: HTMLElement, target: HTMLElement, owner: string, part: string | null, badge: HTMLElement) {
	for (const [name, [x, y]] of Object.entries(HANDLES) as [keyof typeof HANDLES, readonly [number, number]][]) {
		const handle = document.createElement("div");
		const corner = x !== 0 && y !== 0;
		handle.className = corner
			? "pointer-events-auto absolute size-[calc(8px/var(--zoom))] -translate-1/2 rounded-[calc(1px/var(--zoom))] border-[length:calc(1px/var(--zoom))] border-[#3b82f6] bg-white"
			: "pointer-events-auto absolute -translate-1/2";
		Object.assign(handle.style, {
			left: `${(x + 1) * 50}%`,
			top: `${(y + 1) * 50}%`,
			cursor: CURSORS[name],
			zIndex: corner ? "2" : "1",
			width: corner ? "" : x === 0 ? "100%" : "calc(8px / var(--zoom))",
			height: corner ? "" : y === 0 ? "100%" : "calc(8px / var(--zoom))",
		});
		handle.addEventListener("pointerdown", (event) => {
			if (event.button !== 0) return;
			event.stopPropagation();
			event.preventDefault();
			startResize(event, target, owner, part, x, y, badge);
		});
		for (const type of ["click", "dblclick"]) handle.addEventListener(type, (event) => event.stopPropagation());
		overlay.append(handle);
	}
}

function startResize(event: PointerEvent, target: HTMLElement, owner: string, part: string | null, x: number, y: number, badge: HTMLElement) {
	const { snapshot, project } = useStore.getState();
	const instance = snapshot.nodes.get(owner);
	const node = snapshot.nodes.get(part ?? owner);
	if (!project || !instance || !node) return;
	const className = (part && instance.overrides?.[part]?.class) ?? node.class;
	const style = target.getAttribute("style");
	const computed = getComputedStyle(target);
	const parent = target.parentElement;
	const parentStyle = parent ? getComputedStyle(parent) : null;
	const absolute = computed.position === "absolute" || computed.position === "fixed";
	const tree = target.getRootNode();
	const host = tree instanceof ShadowRoot ? (tree.host as HTMLElement) : null;
	const screen = (tree instanceof ShadowRoot ? tree.getElementById("root")?.offsetWidth : 0) ?? 0;
	const unit = spacingUnit(snapshot.tokens);
	const start = {
		x: event.clientX,
		y: event.clientY,
		width: target.offsetWidth,
		height: target.offsetHeight,
		left: target.offsetLeft,
		top: target.offsetTop,
	};
	const rect = localBounds(target);
	const box = parent ? localBounds(parent) : null;
	const inset = (side: "Left" | "Right" | "Top" | "Bottom") =>
		(parseFloat(parentStyle?.[`padding${side}`] ?? "") || 0) + (parseFloat(parentStyle?.[`border${side}Width`] ?? "") || 0);
	const room = box && {
		x: x > 0 ? box.right - inset("Right") - rect.right : rect.left - box.left - inset("Left"),
		y: y > 0 ? box.bottom - inset("Bottom") - rect.bottom : rect.top - box.top - inset("Top"),
	};
	const flex = parentStyle?.display.includes("flex") ?? false;
	const column = parentStyle?.flexDirection.startsWith("column") ?? false;
	let size = { width: start.width, height: start.height, fillW: false, fillH: false };
	let last = start as { x: number; y: number };
	let ratio = event.shiftKey;
	let moved = false;

	const measure = () => {
		const scale = host ? host.getBoundingClientRect().width / host.offsetWidth || 1 : 1;
		let width = x === 0 ? start.width : Math.max(1, start.width + (x * (last.x - start.x)) / scale);
		let height = y === 0 ? start.height : Math.max(1, start.height + (y * (last.y - start.y)) / scale);
		if (ratio && x !== 0 && y !== 0 && start.width > 0 && start.height > 0) {
			const factor = Math.max(width / start.width, height / start.height);
			width = start.width * factor;
			height = start.height * factor;
		}
		const snap = (value: number) => Math.max(unit, Math.round(value / unit) * unit);
		const reach = 4 / scale;
		const fillW = x !== 0 && !absolute && room !== null && room.x > reach && width - start.width >= room.x - reach;
		const fillH = y !== 0 && !absolute && room !== null && room.y > reach && height - start.height >= room.y - reach;
		size = {
			width: fillW && room ? start.width + room.x : snap(width),
			height: fillH && room ? start.height + room.y : snap(height),
			fillW,
			fillH,
		};
	};

	const show = () => {
		measure();
		if (x !== 0) target.style.width = `${size.width}px`;
		if (y !== 0) target.style.height = `${size.height}px`;
		if (x !== 0) target.style.flex = "none";
		if (absolute && x < 0) target.style.left = `${start.left + start.width - size.width}px`;
		if (absolute && y < 0) target.style.top = `${start.top + start.height - size.height}px`;
		const width = size.fillW ? t("Fill") : String(round(size.width));
		const height = size.fillH ? t("Fill") : String(round(size.height));
		badge.textContent = `${width} × ${height}`;
	};

	const finish = (commit: boolean) => {
		window.removeEventListener("pointermove", move);
		window.removeEventListener("pointerup", up);
		window.removeEventListener("keydown", key, true);
		window.removeEventListener("keyup", key, true);
		gesture.cancel = null;
		badge.parentElement?.removeAttribute("data-resizing");
		if (!moved) return;
		if (commit) swallowClick();
		else window.addEventListener("pointerup", swallowClick, { once: true });
		const left = start.left + start.width - size.width;
		const top = start.top + start.height - size.height;
		const restore = () => {
			if (style === null) target.removeAttribute("style");
			else target.setAttribute("style", style);
		};
		if (!commit) return restore();
		let next = className;
		if (x !== 0) next = sized(next, "w", size.fillW ? "fill" : "fixed", size.width, flex && !column, screen, snapshot.tokens);
		if (y !== 0) next = sized(next, "h", size.fillH ? "fill" : "fixed", size.height, flex && column, screen, snapshot.tokens);
		if (absolute && (x < 0 || y < 0))
			next = setClasses(next, (name) => (x < 0 && /^-?left-/.test(name)) || (y < 0 && /^-?top-/.test(name)), [
				x < 0 && `left-[${round(left)}px]`,
				y < 0 && `top-[${round(top)}px]`,
			]);
		if (next === className) return restore();
		const overrides = instance.overrides ?? {};
		const op: Op = part
			? { op: "update", id: instance.id, overrides: { ...overrides, [part]: { ...overrides[part], class: next } } }
			: { op: "update", id: node.id, class: next };
		api.applyOps(project.id, [op])
			.then((report) => {
				if (report.failed.length > 0) restore();
				for (const failed of report.failed) toast.add({ title: t("Could not resize the layer"), description: failed.error, type: "error" });
			})
			.catch((error) => {
				restore();
				toast.add({ title: t("Could not resize the layer"), description: errorMessage(error), type: "error" });
			});
	};

	const move = (next: PointerEvent) => {
		last = { x: next.clientX, y: next.clientY };
		ratio = next.shiftKey;
		if (!moved && Math.hypot(last.x - start.x, last.y - start.y) <= 2) return;
		if (!moved) gesture.cancel = () => finish(false);
		moved = true;
		badge.parentElement?.setAttribute("data-resizing", "");
		show();
	};
	const up = (next: PointerEvent) => {
		last = { x: next.clientX, y: next.clientY };
		if (moved) show();
		finish(true);
	};
	const key = (next: KeyboardEvent) => {
		if (moved && cancels(next)) {
			next.preventDefault();
			next.stopImmediatePropagation();
			return finish(false);
		}
		if (next.key !== "Shift") return;
		ratio = next.shiftKey;
		if (moved) show();
	};
	window.addEventListener("pointermove", move);
	window.addEventListener("pointerup", up);
	window.addEventListener("keydown", key, true);
	window.addEventListener("keyup", key, true);
}
