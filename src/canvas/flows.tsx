import { memo, useEffect, useRef, useState } from "react";
import { pageOf, useStore } from "@/lib/store";

type Arrow = { key: string; from: { x: number; y: number }; to: { x: number; y: number }; right: boolean };

export const FlowArrows = memo(function FlowArrows({ page }: { page: string }) {
	const snapshot = useStore((state) => state.snapshot);
	const moving = useStore((state) => state.moving);
	const [arrows, setArrows] = useState<Arrow[]>([]);
	const [loads, setLoads] = useState(0);
	const ref = useRef<SVGSVGElement>(null);

	useEffect(() => {
		const world = ref.current?.closest("[data-world]");
		if (!world) return;
		const loaded = (event: Event) => {
			if (event.target instanceof HTMLIFrameElement) setLoads((count) => count + 1);
		};
		world.addEventListener("load", loaded, true);
		return () => world.removeEventListener("load", loaded, true);
	}, []);

	useEffect(() => {
		const frame = requestAnimationFrame(() => {
			const offset = (id: string) => {
				const base = moving?.base[id];
				const frame = snapshot.nodes.get(id)?.frame;
				if (!moving || !base || base.x !== frame?.x || base.y !== frame.y) return { x: 0, y: 0 };
				return { x: moving.dx, y: moving.dy };
			};
			const next: Arrow[] = [];
			for (const root of snapshot.roots) {
				const box = snapshot.nodes.get(root)?.frame;
				if (!box || pageOf(snapshot, root) !== page) continue;
				const shift = offset(root);
				const doc = document.querySelector<HTMLIFrameElement>(`iframe[data-root="${root}"]`)?.contentDocument;
				for (const element of doc?.querySelectorAll("[data-link]") ?? []) {
					const target = element.getAttribute("data-link") ?? "";
					const goal = snapshot.nodes.get(target)?.frame;
					if (target === root || !goal || !snapshot.roots.includes(target) || pageOf(snapshot, target) !== page) continue;
					const rect = element.getBoundingClientRect();
					if (rect.width === 0 && rect.height === 0) continue;
					const move = offset(target);
					const left = goal.x + move.x;
					const right = left > box.x + shift.x + rect.right;
					next.push({
						key: `${root}:${element.getAttribute("data-id")}:${element.getAttribute("data-node")}:${target}:${next.length}`,
						from: { x: box.x + shift.x + (right ? rect.right : rect.left), y: box.y + shift.y + rect.top + rect.height / 2 },
						to: { x: right ? left : left + goal.width, y: goal.y + move.y + 40 },
						right,
					});
				}
			}
			setArrows(next);
		});
		return () => cancelAnimationFrame(frame);
	}, [snapshot, page, moving, loads]);

	return (
		<>
			<svg ref={ref} className="pointer-events-none absolute top-0 left-0 overflow-visible" width="1" height="1" aria-hidden>
				{arrows.map(({ key, from, to, right }) => {
					const bend = Math.max(80, Math.abs(to.x - from.x) / 2) * (right ? 1 : -1);
					return (
						<path
							key={key}
							d={`M ${from.x} ${from.y} C ${from.x + bend} ${from.y}, ${to.x - bend} ${to.y}, ${to.x} ${to.y}`}
							fill="none"
							stroke="var(--primary)"
							strokeWidth={1.5}
							vectorEffect="non-scaling-stroke"
						/>
					);
				})}
			</svg>
			{arrows.map(({ key, from, to, right }) => (
				<div key={key} className="contents">
					<span
						className="pointer-events-none absolute size-2 rounded-full border-2 border-primary bg-background"
						style={{ left: from.x, top: from.y, transform: "translate(-50%, -50%) scale(calc(1 / var(--zoom)))" }}
					/>
					<svg
						className="pointer-events-none absolute text-primary"
						width="10"
						height="10"
						viewBox="0 0 10 10"
						style={{
							left: to.x,
							top: to.y,
							transform: `translate(${right ? "-100%" : "0"}, -50%) scale(calc(1 / var(--zoom)))`,
							transformOrigin: right ? "right center" : "left center",
						}}
						aria-hidden
					>
						<path d={right ? "M0 0 L10 5 L0 10 Z" : "M10 0 L0 5 L10 10 Z"} fill="currentColor" />
					</svg>
				</div>
			))}
		</>
	);
});
