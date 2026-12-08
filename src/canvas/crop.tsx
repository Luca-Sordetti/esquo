import { create } from "zustand";
import { useEffect } from "react";
import { toast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import { t } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type Target = { root: string; owner: string; node: string };

export const useCrop = create<{ target: Target | null }>(() => ({ target: null }));

const FIT = /^object-(contain|cover|fill|none|scale-down)$/;
const POSITION = /^object-(center|top|bottom|left|right)(-(top|bottom|left|right))?$|^object-\[.+\]$/;

function frames(root: string): (Document | ShadowRoot)[] {
	const escaped = CSS.escape(root);
	return [
		...document.querySelectorAll<HTMLElement>(
			`[data-frame="${escaped}"] [data-frame-preview], [data-mobile="${escaped}"] [data-frame-preview], [data-frame="${escaped}"] iframe, [data-mobile="${escaped}"] iframe`,
		),
	].flatMap((frame) => {
		const content = frame.shadowRoot ?? (frame instanceof HTMLIFrameElement ? frame.contentDocument : null);
		return content ? [content] : [];
	});
}

function classesOf(target: Target, snapshot = useStore.getState().snapshot) {
	const node = snapshot.nodes.get(target.node);
	const patch = target.owner !== target.node ? snapshot.nodes.get(target.owner)?.overrides?.[target.node] : undefined;
	return (patch?.class ?? node?.class ?? "").split(/\s+/).filter(Boolean);
}

async function save(target: Target, change: (classes: string[]) => string[]) {
	const { project, snapshot } = useStore.getState();
	if (!project) return;
	const value = change(classesOf(target)).join(" ");
	const instance = snapshot.nodes.get(target.owner);
	const overrides = instance?.overrides ?? {};
	const op =
		target.owner === target.node
			? { op: "update" as const, id: target.node, class: value }
			: { op: "update" as const, id: target.owner, overrides: { ...overrides, [target.node]: { ...overrides[target.node], class: value } } };
	await api.applyOps(project.id, [op]).catch((error) => toast.add({ title: t("Could not crop the image"), description: errorMessage(error), type: "error" }));
}

export function croppable() {
	const { snapshot, selected, part, selection } = useStore.getState();
	if (selection.length !== 1 || !selected) return null;
	const node = snapshot.nodes.get(part ?? selected);
	if (node?.tag !== "img") return null;
	let root = selected;
	while (snapshot.nodes.get(root)?.parent) root = snapshot.nodes.get(root)?.parent ?? "";
	return { root, owner: selected, node: node.id };
}

export function startCrop() {
	const target = croppable();
	if (!target) return;
	for (const doc of frames(target.root)) {
		let style = doc.getElementById("crop");
		if (!style) {
			style = (doc instanceof ShadowRoot ? document : doc).createElement("style");
			style.id = "crop";
			(doc instanceof ShadowRoot ? doc : doc.head).appendChild(style);
		}
		style.textContent = `[data-id="${target.owner}"][data-node="${target.node}"]{cursor:move!important;outline:var(--selection,2px) dashed #3b82f6;outline-offset:calc(var(--selection,2px) * -1)}`;
	}
	useCrop.setState({ target });
}

export function endCrop() {
	const target = useCrop.getState().target;
	if (!target) return;
	for (const doc of frames(target.root)) doc.getElementById("crop")?.remove();
	useCrop.setState({ target: null });
}

export function cropDrag(event: PointerEvent, image: HTMLImageElement) {
	const target = useCrop.getState().target;
	if (!target || event.button !== 0 || image.dataset.id !== target.owner || image.dataset.node !== target.node) return false;
	event.preventDefault();
	const view = image.ownerDocument.defaultView;
	if (!view) return false;
	const style = view.getComputedStyle(image);
	const contain = style.objectFit === "contain";
	if (!contain) image.style.objectFit = "cover";
	const width = image.clientWidth;
	const height = image.clientHeight;
	const rect = image.getBoundingClientRect();
	const viewScale = width > 0 && rect.width > 0 ? rect.width / width : 1;
	const natural = { width: image.naturalWidth || width, height: image.naturalHeight || height };
	const scale = contain ? Math.min(width / natural.width, height / natural.height) : Math.max(width / natural.width, height / natural.height);
	const spare = { x: natural.width * scale - width, y: natural.height * scale - height };
	const [startX, startY] = style.objectPosition.split(" ").map((value, index) => {
		if (value.endsWith("%")) return Number.parseFloat(value);
		const room = index === 0 ? -spare.x : -spare.y;
		return room === 0 ? 50 : (Number.parseFloat(value) / room) * 100;
	});
	const start = { x: event.clientX, y: event.clientY };
	let position = { x: startX ?? 50, y: startY ?? 50 };
	const clamp = (value: number) => Math.round(Math.min(100, Math.max(0, value)));
	const move = (next: PointerEvent) => {
		position = {
			x: spare.x === 0 ? position.x : clamp((startX ?? 50) - ((next.clientX - start.x) / viewScale / spare.x) * 100),
			y: spare.y === 0 ? position.y : clamp((startY ?? 50) - ((next.clientY - start.y) / viewScale / spare.y) * 100),
		};
		image.style.objectPosition = `${position.x}% ${position.y}%`;
	};
	const up = () => {
		image.removeEventListener("pointermove", move);
		image.removeEventListener("pointerup", up);
		if (position.x === startX && position.y === startY) {
			image.style.objectFit = "";
			image.style.objectPosition = "";
			return;
		}
		save(target, (classes) => [
			...classes.filter((item) => !POSITION.test(item) && (contain || !FIT.test(item))),
			...(contain ? [] : ["object-cover"]),
			`object-[${position.x}%_${position.y}%]`,
		]);
	};
	image.setPointerCapture(event.pointerId);
	image.addEventListener("pointermove", move);
	image.addEventListener("pointerup", up);
	return true;
}

export function CropBar() {
	const target = useCrop((state) => state.target);
	const selected = useStore((state) => state.selected);
	const fit = useStore((state) => (target ? classesOf(target, state.snapshot).find((item) => FIT.test(item)) : undefined));

	useEffect(() => {
		if (target && selected !== target.owner) endCrop();
	}, [target, selected]);

	if (!target) return null;
	const setFit = (value: "object-cover" | "object-contain") =>
		save(target, (classes) => [...classes.filter((item) => !FIT.test(item) && !POSITION.test(item)), value]);
	const segment = "h-7 rounded-md px-2.5 text-[13px] transition-colors duration-150 ease-out";

	return (
		<div className="absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-xl border bg-popover p-1 shadow-lg animate-in fade-in-0 duration-150">
			<span className="px-2 text-[13px] text-muted-foreground">{t("Drag the image to crop it")}</span>
			<div className="flex rounded-lg bg-muted p-0.5">
				<button
					type="button"
					onClick={() => setFit("object-cover")}
					className={cn(segment, fit !== "object-contain" ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}
				>
					{t("Fill")}
				</button>
				<button
					type="button"
					onClick={() => setFit("object-contain")}
					className={cn(segment, fit === "object-contain" ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}
				>
					{t("Fit")}
				</button>
			</div>
			<Button variant="ghost" size="sm" onClick={() => save(target, (classes) => classes.filter((item) => !POSITION.test(item)))}>
				{t("Reset")}
			</Button>
			<Button size="sm" onClick={endCrop}>
				{t("Done")}
			</Button>
		</div>
	);
}
