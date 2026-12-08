import { localBounds } from "@/canvas/geometry";
import { memo, useEffect, useRef, useState } from "react";
import { pointer } from "@/canvas/frame";
import { useStore } from "@/lib/store";

type Line = { x: number; y: number; length: number; vertical: boolean };
type Measure = { x: number; y: number; box: DOMRect; anchor: DOMRect | null; lines: Line[] };

const label = "absolute origin-top-left rounded-sm bg-redline px-1 font-mono text-[0.65rem] leading-4 font-medium whitespace-nowrap text-white";
const edge = "calc(1px / var(--zoom))";

export const Redlines = memo(function Redlines() {
	const ref = useRef<HTMLDivElement>(null);
	const [measure, setMeasure] = useState<Measure | null>(null);

	useEffect(() => {
		const layer = ref.current?.parentElement;
		if (!layer) return;
		let active = false;
		let hovered: Element | null = null;
		let anchored: Element | null = null;
		let detach: (() => void)[] = [];

		const hide = () => {
			hovered = null;
			anchored = null;
			setMeasure(null);
		};

		const update = (x: number, y: number) => {
			const frame = document.elementFromPoint(x, y);
			const wrapper = frame?.closest<HTMLElement>("[data-frame],[data-mobile]");
			if (!frame || !wrapper || !layer.contains(frame)) return hide();
			const doc = frame.shadowRoot ?? (frame instanceof HTMLIFrameElement ? frame.contentDocument : null);
			if (!doc) return hide();
			const rect = frame.getBoundingClientRect(),
				scale = rect.width / (frame as HTMLElement).offsetWidth;
			const target = (
				doc instanceof ShadowRoot ? doc.elementFromPoint(x, y) : doc.elementFromPoint((x - rect.left) / scale, (y - rect.top) / scale)
			)?.closest("[data-node]");
			if (!target) return hide();
			const { selected, part } = useStore.getState();
			let anchor = selected ? doc.querySelector(`[data-id="${selected}"][data-node="${part ?? selected}"]`) : null;
			if (!anchor || anchor === target) anchor = target.parentElement?.closest("[data-node]") ?? null;
			if (target === hovered && anchor === anchored) return;
			hovered = target;
			anchored = anchor;
			const b = localBounds(target);
			const a = anchor ? localBounds(anchor) : null;
			const lines: Line[] = [];
			if (a) {
				const apartX = a.right <= b.left || b.right <= a.left;
				const apartY = a.bottom <= b.top || b.bottom <= a.top;
				const midX = apartX ? (a.left + a.right) / 2 : (Math.max(a.left, b.left) + Math.min(a.right, b.right)) / 2;
				const midY = apartY ? (a.top + a.bottom) / 2 : (Math.max(a.top, b.top) + Math.min(a.bottom, b.bottom)) / 2;
				const spans: [number, number, boolean][] = [];
				if (apartX) spans.push([Math.min(a.right, b.right), Math.max(a.left, b.left), false]);
				if (apartY) spans.push([Math.min(a.bottom, b.bottom), Math.max(a.top, b.top), true]);
				if (!apartX && !apartY) spans.push([a.left, b.left, false], [a.right, b.right, false], [a.top, b.top, true], [a.bottom, b.bottom, true]);
				for (const [from, to, vertical] of spans) {
					if (Math.abs(to - from) < 0.5) continue;
					lines.push({ x: vertical ? midX : Math.min(from, to), y: vertical ? Math.min(from, to) : midY, length: Math.abs(to - from), vertical });
				}
			}
			setMeasure({ x: wrapper.offsetLeft, y: wrapper.offsetTop, box: b, anchor: a, lines });
		};

		const stop = () => {
			active = false;
			for (const off of detach) off();
			detach = [];
			hide();
		};

		const keydown = (event: KeyboardEvent) => {
			if (event.key !== "Alt" || active) return;
			let focused = document.activeElement;
			while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
			if (focused instanceof HTMLElement && focused.closest("input, textarea, select, [contenteditable]")) return;
			active = true;
			for (const frame of layer.querySelectorAll("iframe")) {
				const doc = frame.contentDocument;
				if (!doc) continue;
				const track = (next: PointerEvent) => {
					if (!next.altKey) return stop();
					const rect = frame.getBoundingClientRect();
					const scale = rect.width / frame.offsetWidth;
					update(rect.left + next.clientX * scale, rect.top + next.clientY * scale);
				};
				doc.addEventListener("pointermove", track);
				doc.documentElement.addEventListener("mouseleave", hide);
				detach.push(() => {
					doc.removeEventListener("pointermove", track);
					doc.documentElement.removeEventListener("mouseleave", hide);
				});
			}
			if (pointer.client) update(pointer.client.x, pointer.client.y);
		};
		const keyup = (event: KeyboardEvent) => event.key === "Alt" && stop();
		const move = (event: PointerEvent) => {
			if (!active) return;
			if (!event.altKey) return stop();
			update(event.clientX, event.clientY);
		};

		window.addEventListener("keydown", keydown);
		window.addEventListener("keyup", keyup);
		window.addEventListener("pointermove", move);
		window.addEventListener("blur", stop);
		return () => {
			stop();
			window.removeEventListener("keydown", keydown);
			window.removeEventListener("keyup", keyup);
			window.removeEventListener("pointermove", move);
			window.removeEventListener("blur", stop);
		};
	}, []);

	return (
		<div ref={ref} className="pointer-events-none absolute top-0 left-0 z-20">
			{measure && (
				<>
					{[measure.box, measure.anchor].map(
						(box, index) =>
							box && (
								<div
									key={index}
									className="absolute"
									style={{
										left: measure.x + box.left,
										top: measure.y + box.top,
										width: box.width,
										height: box.height,
										outline: `${edge} ${index === 0 ? "solid" : "dashed"} var(--redline)`,
										outlineOffset: `calc(-1px / var(--zoom))`,
									}}
								/>
							),
					)}
					{measure.lines.map((line, index) => (
						<div key={index}>
							<div
								className="absolute bg-redline"
								style={{
									left: measure.x + line.x,
									top: measure.y + line.y,
									width: line.vertical ? edge : line.length,
									height: line.vertical ? line.length : edge,
									marginLeft: line.vertical ? `calc(-0.5px / var(--zoom))` : 0,
									marginTop: line.vertical ? 0 : `calc(-0.5px / var(--zoom))`,
								}}
							/>
							<span
								className={label}
								style={{
									left: measure.x + line.x + (line.vertical ? 0 : line.length / 2),
									top: measure.y + line.y + (line.vertical ? line.length / 2 : 0),
									transform: `scale(calc(1 / var(--zoom))) translate(${line.vertical ? "4px" : "-50%"}, ${line.vertical ? "-50%" : "4px"})`,
								}}
							>
								{Math.round(line.length * 100) / 100}
							</span>
						</div>
					))}
					<span
						className={label}
						style={{
							left: measure.x + measure.box.left + measure.box.width / 2,
							top: measure.y + measure.box.bottom,
							transform: "scale(calc(1 / var(--zoom))) translate(-50%, 4px)",
						}}
					>
						{Math.round(measure.box.width * 100) / 100} × {Math.round(measure.box.height * 100) / 100}
					</span>
				</>
			)}
		</div>
	);
});
