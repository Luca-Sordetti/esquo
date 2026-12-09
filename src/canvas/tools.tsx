import { useState } from "react";
import { create } from "zustand";
import { HandIcon } from "lucide-react";
import { FrameIcon, MousePointer2Icon, SquareIcon, TypeIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { spacing, spacingUnit } from "@/canvas/classes";
import { toggleComments } from "@/canvas/comments";
import { newId } from "@/canvas/commands";
import { slotAt } from "@/canvas/drag";
import { api, errorMessage, type NodeInput, type Op } from "@/lib/api";
import { t } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export type Tool = "move" | "hand" | "frame" | "rect" | "text";

export const useTool = create<{ tool: Tool }>(() => ({ tool: "move" }));

const TOOLS: { tool: Tool; key: string; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
	{ tool: "move", key: "V", label: t("Move"), icon: MousePointer2Icon },
	{ tool: "hand", key: "H", label: t("Hand"), icon: HandIcon },
	{ tool: "frame", key: "F", label: t("Frame"), icon: FrameIcon },
	{ tool: "rect", key: "R", label: t("Rectangle"), icon: SquareIcon },
	{ tool: "text", key: "T", label: t("Text"), icon: TypeIcon },
];

export function setTool(tool: Tool) {
	useTool.setState({ tool });
	if (tool !== "move") toggleComments(false);
}

export function toolForKey(key: string) {
	return TOOLS.find((item) => item.key.toLowerCase() === key)?.tool ?? null;
}

export function ToolButtons({ commenting }: { commenting: boolean }) {
	const current = useTool((state) => state.tool);
	return TOOLS.map(({ tool, key, label, icon: Icon }) => {
		const active = current === tool && !commenting;
		return (
			<Button
				key={tool}
				variant="ghost"
				size="icon-sm"
				className={cn("rounded-full text-muted-foreground", active && "bg-selected text-selected-foreground")}
				aria-label={`${label} (${key})`}
				aria-pressed={active}
				title={`${label} (${key})`}
				onClick={() => setTool(tool)}
			>
				<Icon />
			</Button>
		);
	});
}

function editText(id: string) {
	let tries = 0;
	const attempt = () => {
		const element = [...document.querySelectorAll("[data-frame-preview]")]
			.map((preview) => preview.shadowRoot?.querySelector(`[data-id="${CSS.escape(id)}"]`))
			.find(Boolean);
		if (element) return element.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, composed: true }));
		if (++tries < 60) requestAnimationFrame(attempt);
	};
	requestAnimationFrame(attempt);
}

async function draw(
	tool: Tool,
	layer: HTMLElement,
	start: { x: number; y: number },
	end: { x: number; y: number },
	toWorld: (x: number, y: number) => { x: number; y: number },
) {
	const { project, snapshot, page, select } = useStore.getState();
	if (!project) return;
	const left = Math.min(start.x, end.x);
	const top = Math.min(start.y, end.y);
	const width = Math.abs(end.x - start.x);
	const height = Math.abs(end.y - start.y);
	const dragged = width > 4 || height > 4;
	layer.style.pointerEvents = "none";
	const hit = slotAt(start.x, start.y, new Set());
	layer.style.pointerEvents = "";
	const unit = spacingUnit(snapshot.tokens);
	const id = newId("n");
	let selected = id;
	let ops: Op[];
	if (hit) {
		const tree = hit.element.getRootNode();
		const host = tree instanceof ShadowRoot ? (tree.host as HTMLElement) : null;
		const scale = host ? host.getBoundingClientRect().width / host.offsetWidth || 1 : 1;
		const snap = (value: number) => Math.max(unit, Math.round(value / scale / unit) * unit);
		const size = `${spacing("w", dragged ? snap(width) : 100, unit)} ${spacing("h", dragged ? snap(height) : 100, unit)} shrink-0`;
		let node: NodeInput = { tag: "div", class: `${size} bg-neutral-300` };
		if (tool === "frame") node = { tag: "div", class: `flex flex-col ${size} bg-neutral-100` };
		if (tool === "text") node = { tag: "p", class: dragged ? spacing("w", snap(width), unit) : "", text: "Text" };
		const parent = snapshot.nodes.get(hit.slot.parent);
		const container = getComputedStyle(hit.element);
		if (parent && parent.tag !== "instance" && !/flex|grid/.test(container.display) && hit.element instanceof HTMLElement) {
			const box = hit.element.getBoundingClientRect();
			const x = Math.round((left - box.left) / scale - hit.element.clientLeft);
			const y = Math.round((top - box.top) / scale - hit.element.clientTop);
			node = { ...node, class: `absolute left-[${x}px] top-[${y}px] ${node.class ?? ""}`.trim() };
			ops = [{ op: "insert", parent: parent.id, node: { ...node, id } }];
			if (container.position === "static") ops.unshift({ op: "update", id: parent.id, class: `${parent.class} relative`.trim() });
		} else {
			const siblings = parent?.children ?? [];
			const index = hit.slot.before ? siblings.indexOf(hit.slot.before) : -1;
			ops = [{ op: "insert", parent: hit.slot.parent, ...(index >= 0 && { index }), node: { ...node, id } }];
		}
	} else {
		const from = toWorld(left, top);
		const to = toWorld(left + width, top + height);
		const frame = {
			x: Math.round(from.x),
			y: Math.round(from.y),
			width: dragged ? Math.max(1, Math.round(to.x - from.x)) : 400,
			height: dragged ? Math.max(1, Math.round(to.y - from.y)) : 300,
		};
		let node: NodeInput = { tag: "div", class: tool === "rect" ? "relative bg-neutral-300" : "relative bg-white" };
		let name = tool === "rect" ? t("Rectangle") : t("Frame");
		if (tool === "text") {
			node = { tag: "div", class: "p-2", children: [{ id, tag: "p", text: "Text" }] };
			name = t("Text");
			frame.height = dragged ? frame.height : 40;
			frame.width = dragged ? frame.width : 240;
		}
		const root = newId("frame");
		if (tool !== "text") selected = root;
		const target = snapshot.pages.some((item) => item.id === page) ? (page as string) : snapshot.pages[0].id;
		ops = [
			{ op: "add_root", kind: "section", name, frame, page: target, node: { ...node, id: root } },
			{ op: "update", id: root, frame },
		];
	}
	useTool.setState({ tool: "move" });
	const report = await api.applyOps(project.id, ops).catch((error) => ({ applied: [], failed: [{ index: 0, error: errorMessage(error) }] }));
	for (const failed of report.failed) toast.add({ title: t("Could not add the layer"), description: failed.error, type: "error" });
	if (report.failed.some((failed) => failed.index === 0)) return;
	select(selected);
	if (tool === "text") editText(id);
}

export function DrawLayer({ toWorld }: { toWorld: (x: number, y: number) => { x: number; y: number } }) {
	const tool = useTool((state) => state.tool);
	const [box, setBox] = useState<{ x: number; y: number; toX: number; toY: number; left: number; top: number } | null>(null);
	if (tool === "move" || tool === "hand") return null;
	return (
		<div
			data-draw-layer
			className={cn("absolute inset-0 z-5", tool === "text" ? "cursor-text" : "cursor-crosshair")}
			onPointerDown={(event) => {
				if (event.button !== 0) return;
				event.preventDefault();
				event.currentTarget.setPointerCapture(event.pointerId);
				const rect = event.currentTarget.getBoundingClientRect();
				setBox({ x: event.clientX, y: event.clientY, toX: event.clientX, toY: event.clientY, left: rect.left, top: rect.top });
			}}
			onPointerMove={(event) => box && setBox({ ...box, toX: event.clientX, toY: event.clientY })}
			onPointerUp={(event) => {
				if (!box) return;
				setBox(null);
				draw(tool, event.currentTarget, { x: box.x, y: box.y }, { x: event.clientX, y: event.clientY }, toWorld);
			}}
		>
			{box && (
				<div
					className="pointer-events-none absolute border border-primary bg-primary/10"
					style={{
						left: Math.min(box.x, box.toX) - box.left,
						top: Math.min(box.y, box.toY) - box.top,
						width: Math.abs(box.toX - box.x),
						height: Math.abs(box.toY - box.y),
					}}
				/>
			)}
		</div>
	);
}
