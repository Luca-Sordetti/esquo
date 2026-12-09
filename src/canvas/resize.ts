import { gapped, padded, round, setClasses, sized, spacingUnit } from "@/canvas/classes";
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
const SIDES = ["Top", "Right", "Bottom", "Left"] as const;
const REPLACED = new Set(["IMG", "SVG", "VIDEO", "CANVAS", "INPUT", "TEXTAREA", "SELECT", "IFRAME", "HR", "BR"]);
const PILL =
	"pointer-events-auto absolute z-[3] -translate-1/2 rounded-full border-[length:calc(4px/var(--zoom))] border-transparent bg-[#ec4899] bg-clip-content";
const BAND = "pointer-events-none absolute hidden bg-[#ec4899]/15";

type Keys = { shiftKey: boolean; altKey: boolean };

function prepare(target: HTMLElement, owner: string, part: string | null) {
	const { snapshot, project } = useStore.getState();
	const instance = snapshot.nodes.get(owner);
	const node = snapshot.nodes.get(part ?? owner);
	if (!project || !instance || !node) return null;
	const style = target.getAttribute("style");
	const tree = target.getRootNode();
	const host = tree instanceof ShadowRoot ? (tree.host as HTMLElement) : null;
	return {
		project: project.id,
		instance,
		node,
		part,
		tokens: snapshot.tokens,
		className: (part && instance.overrides?.[part]?.class) ?? node.class,
		screen: (tree instanceof ShadowRoot ? tree.getElementById("root")?.offsetWidth : 0) ?? 0,
		scale: () => (host ? host.getBoundingClientRect().width / host.offsetWidth || 1 : 1),
		restore: () => {
			if (style === null) target.removeAttribute("style");
			else target.setAttribute("style", style);
		},
	};
}

function save(prepared: NonNullable<ReturnType<typeof prepare>>, next: string, title: string) {
	if (next === prepared.className) return prepared.restore();
	const { instance, node, part } = prepared;
	const overrides = instance.overrides ?? {};
	const op: Op = part
		? { op: "update", id: instance.id, overrides: { ...overrides, [part]: { ...overrides[part], class: next } } }
		: { op: "update", id: node.id, class: next };
	api.applyOps(prepared.project, [op])
		.then((report) => {
			if (report.failed.length > 0) prepared.restore();
			for (const failed of report.failed) toast.add({ title, description: failed.error, type: "error" });
		})
		.catch((error) => {
			prepared.restore();
			toast.add({ title, description: errorMessage(error), type: "error" });
		});
}

function track(event: PointerEvent, badge: HTMLElement, show: (dx: number, dy: number, keys: Keys) => void, end: (commit: boolean) => void) {
	const start = { x: event.clientX, y: event.clientY };
	let last = start;
	let keys: Keys = { shiftKey: event.shiftKey, altKey: event.altKey };
	let moved = false;
	const render = () => show(last.x - start.x, last.y - start.y, keys);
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
		end(commit);
	};
	const move = (next: PointerEvent) => {
		last = { x: next.clientX, y: next.clientY };
		keys = { shiftKey: next.shiftKey, altKey: next.altKey };
		if (!moved && Math.hypot(last.x - start.x, last.y - start.y) <= 2) return;
		if (!moved) gesture.cancel = () => finish(false);
		moved = true;
		badge.parentElement?.setAttribute("data-resizing", "");
		render();
	};
	const up = (next: PointerEvent) => {
		last = { x: next.clientX, y: next.clientY };
		if (moved) render();
		finish(true);
	};
	const key = (next: KeyboardEvent) => {
		if (moved && cancels(next)) {
			next.preventDefault();
			next.stopImmediatePropagation();
			return finish(false);
		}
		if (next.key !== "Shift" && next.key !== "Alt") return;
		keys = { shiftKey: next.shiftKey, altKey: next.altKey };
		if (moved) render();
	};
	window.addEventListener("pointermove", move);
	window.addEventListener("pointerup", up);
	window.addEventListener("keydown", key, true);
	window.addEventListener("keyup", key, true);
}

function grip(overlay: HTMLElement, className: string, style: Partial<CSSStyleDeclaration>, start: (event: PointerEvent) => void) {
	const handle = document.createElement("div");
	handle.className = className;
	Object.assign(handle.style, style);
	handle.addEventListener("pointerdown", (event) => {
		if (event.button !== 0) return;
		event.stopPropagation();
		event.preventDefault();
		start(event);
	});
	for (const type of ["click", "dblclick"]) handle.addEventListener(type, (event) => event.stopPropagation());
	overlay.append(handle);
	return handle;
}

export function addResizeHandles(overlay: HTMLElement, target: HTMLElement, owner: string, part: string | null, badge: HTMLElement) {
	for (const [name, [x, y]] of Object.entries(HANDLES) as [keyof typeof HANDLES, readonly [number, number]][]) {
		const corner = x !== 0 && y !== 0;
		const className = corner
			? "pointer-events-auto absolute size-[calc(8px/var(--zoom))] -translate-1/2 rounded-[calc(1px/var(--zoom))] border-[length:calc(1px/var(--zoom))] border-[#3b82f6] bg-white"
			: "pointer-events-auto absolute -translate-1/2";
		let width = "";
		if (!corner) width = x === 0 ? "100%" : "calc(8px / var(--zoom))";
		let height = "";
		if (!corner) height = y === 0 ? "100%" : "calc(8px / var(--zoom))";
		grip(
			overlay,
			className,
			{ left: `${(x + 1) * 50}%`, top: `${(y + 1) * 50}%`, cursor: CURSORS[name], zIndex: corner ? "2" : "1", width, height },
			(event) => startResize(event, target, owner, part, x, y, badge),
		);
	}
}

function startResize(event: PointerEvent, target: HTMLElement, owner: string, part: string | null, x: number, y: number, badge: HTMLElement) {
	const prepared = prepare(target, owner, part);
	if (!prepared) return;
	const computed = getComputedStyle(target);
	const parent = target.parentElement;
	const parentStyle = parent ? getComputedStyle(parent) : null;
	const absolute = computed.position === "absolute" || computed.position === "fixed";
	const unit = spacingUnit(prepared.tokens);
	const start = { width: target.offsetWidth, height: target.offsetHeight, left: target.offsetLeft, top: target.offsetTop };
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

	track(
		event,
		badge,
		(dx, dy, keys) => {
			const scale = prepared.scale();
			let width = x === 0 ? start.width : Math.max(1, start.width + (x * dx) / scale);
			let height = y === 0 ? start.height : Math.max(1, start.height + (y * dy) / scale);
			if (keys.shiftKey && x !== 0 && y !== 0 && start.width > 0 && start.height > 0) {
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
			if (x !== 0) target.style.width = `${size.width}px`;
			if (y !== 0) target.style.height = `${size.height}px`;
			if (x !== 0) target.style.flex = "none";
			if (absolute && x < 0) target.style.left = `${start.left + start.width - size.width}px`;
			if (absolute && y < 0) target.style.top = `${start.top + start.height - size.height}px`;
			const shownWidth = size.fillW ? t("Fill") : String(round(size.width));
			const shownHeight = size.fillH ? t("Fill") : String(round(size.height));
			badge.textContent = `${shownWidth} × ${shownHeight}`;
		},
		(commit) => {
			if (!commit) return prepared.restore();
			const { screen, tokens } = prepared;
			let next = prepared.className;
			if (x !== 0) next = sized(next, "w", size.fillW ? "fill" : "fixed", size.width, flex && !column, screen, tokens);
			if (y !== 0) next = sized(next, "h", size.fillH ? "fill" : "fixed", size.height, flex && column, screen, tokens);
			if (absolute && (x < 0 || y < 0))
				next = setClasses(next, (name) => (x < 0 && /^-?left-/.test(name)) || (y < 0 && /^-?top-/.test(name)), [
					x < 0 && `left-[${round(start.left + start.width - size.width)}px]`,
					y < 0 && `top-[${round(start.top + start.height - size.height)}px]`,
				]);
			save(prepared, next, t("Could not resize the layer"));
		},
	);
}

export function addSpacingHandles(overlay: HTMLElement, target: HTMLElement, owner: string, part: string | null, badge: HTMLElement) {
	if (REPLACED.has(target.tagName.toUpperCase())) return;
	const bands: HTMLElement[] = [];
	const pills: { pill: HTMLElement; place: () => void }[] = [];
	const highlight = (shown: boolean) => {
		for (const band of bands) band.classList.toggle("hidden", !shown);
	};
	const layout = () => {
		for (const { place } of pills) place();
	};
	const pixels = (name: string) => parseFloat(getComputedStyle(target).getPropertyValue(name)) || 0;
	const hover = (pill: HTMLElement) => {
		pill.addEventListener("pointerenter", () => highlight(true));
		pill.addEventListener("pointerleave", () => !overlay.hasAttribute("data-resizing") && highlight(false));
	};

	for (const [index, side] of SIDES.entries()) {
		const vertical = side === "Top" || side === "Bottom";
		const band = document.createElement("div");
		band.className = BAND;
		overlay.append(band);
		bands.push(band);
		const pill = grip(
			overlay,
			PILL,
			{
				cursor: vertical ? "ns-resize" : "ew-resize",
				width: vertical ? "calc(24px / var(--zoom))" : "calc(12px / var(--zoom))",
				height: vertical ? "calc(12px / var(--zoom))" : "calc(24px / var(--zoom))",
			},
			(event) => startSpacing(event, target, owner, part, badge, { side: index }, layout, highlight),
		);
		hover(pill);
		pills.push({
			pill,
			place: () => {
				const screen = target.getBoundingClientRect();
				pill.style.display = (vertical ? screen.height : screen.width) >= 48 && (vertical ? screen.width : screen.height) >= 32 ? "" : "none";
				const border = pixels(`border-${side.toLowerCase()}-width`);
				const padding = pixels(`padding-${side.toLowerCase()}`);
				const offset = `max(${border + padding / 2}px, calc(8px / var(--zoom)))`;
				const edge = side === "Top" || side === "Left" ? offset : `calc(100% - ${offset})`;
				Object.assign(pill.style, vertical ? { left: "50%", top: edge } : { top: "50%", left: edge });
				const along = `${border}px`;
				Object.assign(
					band.style,
					vertical
						? { left: "0", right: "0", height: `${padding}px`, top: side === "Top" ? along : "", bottom: side === "Bottom" ? along : "" }
						: { top: "0", bottom: "0", width: `${padding}px`, left: side === "Left" ? along : "", right: side === "Right" ? along : "" },
				);
			},
		});
	}

	const style = getComputedStyle(target);
	const children = [...target.children].filter((child): child is HTMLElement => {
		if (!("offsetWidth" in child)) return false;
		const own = getComputedStyle(child);
		return own.display !== "none" && own.position !== "absolute" && own.position !== "fixed";
	});
	if (style.display.includes("flex") && style.flexWrap === "nowrap" && children.length > 1) {
		const column = style.flexDirection.startsWith("column");
		for (let index = 0; index < children.length - 1; index++) {
			const band = document.createElement("div");
			band.className = BAND;
			overlay.append(band);
			bands.push(band);
			const pill = grip(
				overlay,
				PILL,
				{
					cursor: column ? "ns-resize" : "ew-resize",
					width: column ? "calc(24px / var(--zoom))" : "calc(12px / var(--zoom))",
					height: column ? "calc(12px / var(--zoom))" : "calc(24px / var(--zoom))",
				},
				(event) => startSpacing(event, target, owner, part, badge, { gap: column }, layout, highlight),
			);
			hover(pill);
			pills.push({
				pill,
				place: () => {
					const box = localBounds(target);
					const rects = children.map(localBounds).sort((a, b) => (column ? a.top - b.top : a.left - b.left));
					const before = rects[index];
					const after = rects[index + 1];
					if (!before || !after) return;
					const start = column ? before.bottom - box.top : before.right - box.left;
					const end = column ? after.top - box.top : after.left - box.left;
					const middle = `${(start + end) / 2}px`;
					const screen = target.getBoundingClientRect();
					pill.style.display = (column ? screen.width : screen.height) >= 32 ? "" : "none";
					Object.assign(pill.style, column ? { left: "50%", top: middle } : { top: "50%", left: middle });
					Object.assign(
						band.style,
						column
							? { left: "0", right: "0", top: `${start}px`, height: `${Math.max(0, end - start)}px` }
							: { top: "0", bottom: "0", left: `${start}px`, width: `${Math.max(0, end - start)}px` },
					);
				},
			});
		}
	}
	layout();
}

function startSpacing(
	event: PointerEvent,
	target: HTMLElement,
	owner: string,
	part: string | null,
	badge: HTMLElement,
	handle: { side: number } | { gap: boolean },
	layout: () => void,
	highlight: (shown: boolean) => void,
) {
	const prepared = prepare(target, owner, part);
	if (!prepared) return;
	const computed = getComputedStyle(target);
	const unit = spacingUnit(prepared.tokens);
	const padding = SIDES.map((side) => parseFloat(computed[`padding${side}`]) || 0);
	const gap = parseFloat("gap" in handle && handle.gap ? computed.rowGap : computed.columnGap) || 0;
	let values = [...padding];
	let spacing = gap;
	highlight(true);

	track(
		event,
		badge,
		(dx, dy, keys) => {
			const scale = prepared.scale();
			const snap = (value: number) => Math.max(0, Math.round(value / unit) * unit);
			if ("gap" in handle) {
				spacing = snap(gap + (handle.gap ? dy : dx) / scale);
				target.style.gap = `${spacing}px`;
				badge.textContent = `${t("Gap")} ${round(spacing)}`;
			} else {
				const side = handle.side;
				const delta = [dy, -dx, -dy, dx][side] / scale;
				const value = snap(padding[side] + delta);
				values = padding.map((current, index) => {
					if (keys.shiftKey || index === side || (keys.altKey && index % 2 === side % 2)) return value;
					return current;
				});
				for (const [index, name] of SIDES.entries()) target.style.setProperty(`padding-${name.toLowerCase()}`, `${values[index]}px`);
				badge.textContent = `${t("Padding")} ${round(value)}`;
			}
			layout();
		},
		(commit) => {
			highlight(false);
			if (!commit) {
				prepared.restore();
				return layout();
			}
			const next =
				"gap" in handle
					? gapped(prepared.className, spacing, prepared.screen, prepared.tokens)
					: padded(prepared.className, values, prepared.screen, prepared.tokens);
			save(prepared, next, t("Could not change the spacing"));
		},
	);
	window.addEventListener("pointerup", () => !badge.parentElement?.hasAttribute("data-resizing") && highlight(false), { once: true });
}

export function addFrameHandles(outer: HTMLElement, box: HTMLElement, id: string) {
	const overlay = document.createElement("div");
	overlay.className = "pointer-events-none absolute inset-0 z-40";
	const badge = document.createElement("div");
	badge.className =
		"absolute top-full left-1/2 mt-1 hidden origin-top rounded bg-[#3b82f6] px-1 py-[3px] text-[11px] leading-none font-medium whitespace-nowrap text-white tabular-nums [text-box:trim-both_cap_alphabetic] in-data-resizing:block";
	badge.style.transform = "translateX(-50%) scale(calc(1 / var(--zoom)))";
	overlay.append(badge);
	for (const [name, [x, y]] of Object.entries(HANDLES) as [keyof typeof HANDLES, readonly [number, number]][]) {
		const corner = x !== 0 && y !== 0;
		const className = corner
			? "pointer-events-auto absolute size-[calc(8px/var(--zoom))] -translate-1/2 rounded-[calc(1px/var(--zoom))] border-[length:calc(1px/var(--zoom))] border-[#3b82f6] bg-white"
			: "pointer-events-auto absolute -translate-1/2";
		let width = "";
		if (!corner) width = x === 0 ? "100%" : "calc(8px / var(--zoom))";
		let height = "";
		if (!corner) height = y === 0 ? "100%" : "calc(8px / var(--zoom))";
		grip(
			overlay,
			className,
			{ left: `${(x + 1) * 50}%`, top: `${(y + 1) * 50}%`, cursor: CURSORS[name], zIndex: corner ? "2" : "1", width, height },
			(event) => {
				const { snapshot, project } = useStore.getState();
				const frame = snapshot.nodes.get(id)?.frame;
				if (!project || !frame) return;
				const styles = [outer.getAttribute("style"), box.getAttribute("style")];
				const restore = () => {
					for (const [element, style] of [
						[outer, styles[0]],
						[box, styles[1]],
					] as const) {
						if (style === null) element.removeAttribute("style");
						else element.setAttribute("style", style);
					}
				};
				const start = { width: outer.offsetWidth, height: outer.offsetHeight };
				let next = frame;
				track(
					event,
					badge,
					(dx, dy, keys) => {
						const scale = outer.getBoundingClientRect().width / outer.offsetWidth || 1;
						let width = x === 0 ? start.width : Math.max(1, start.width + (x * dx) / scale);
						let height = y === 0 ? start.height : Math.max(1, start.height + (y * dy) / scale);
						if (keys.shiftKey && corner) {
							const factor = Math.max(width / start.width, height / start.height);
							width = start.width * factor;
							height = start.height * factor;
						}
						width = Math.round(width);
						height = Math.round(height);
						next = {
							...frame,
							x: x < 0 ? frame.x + start.width - width : frame.x,
							y: y < 0 ? frame.y + start.height - height : frame.y,
							width: x === 0 ? frame.width : width,
							height: y === 0 ? frame.height : height,
						};
						Object.assign(outer.style, { width: `${width}px`, height: `${height}px` });
						if (x < 0) outer.style.left = `${next.x}px`;
						if (y < 0) outer.style.top = `${next.y}px`;
						Object.assign(box.style, { width: `${width}px`, height: `${height}px` });
						badge.textContent = `${width} × ${height}`;
					},
					(commit) => {
						const same = next.x === frame.x && next.y === frame.y && next.width === frame.width && next.height === frame.height;
						if (!commit || same) return restore();
						const title = t("Could not resize the layer");
						api.applyOps(project.id, [{ op: "update", id, frame: next }])
							.then((report) => {
								if (report.failed.length > 0) restore();
								for (const failed of report.failed) toast.add({ title, description: failed.error, type: "error" });
							})
							.catch((error) => {
								restore();
								toast.add({ title, description: errorMessage(error), type: "error" });
							});
					},
				);
			},
		);
	}
	outer.append(overlay);
	return () => overlay.remove();
}
