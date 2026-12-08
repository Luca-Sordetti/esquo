import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { bitmapLayer } from "@/canvas/bitmaps";
import { build, contentSignature, isFixed, MOBILE_GAP, MOBILE_HEIGHT, MOBILE_WIDTH, startMove } from "@/canvas/frame";
import { freezeShaders, SHADER_STYLE } from "@/canvas/shaders";
import { designCss, shadowSheet, useDesignCss } from "@/canvas/styles";
import { useShallow } from "zustand/react/shallow";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

const THUMBS = [64, 128, 256, 512, 1024];

export function thumbWidth(width: number, zoom: number) {
	return THUMBS.find((size) => size >= width * zoom * devicePixelRatio) ?? 0;
}

let baseSheet: CSSStyleSheet | null = null;

function base() {
	if (baseSheet) return baseSheet;
	baseSheet = new CSSStyleSheet();
	baseSheet.replaceSync(
		`:host{display:block;position:absolute;inset:0;overflow:hidden;pointer-events:none}#root{container-type:inline-size;width:100%}#root[data-screen]{display:flex;flex-direction:column;min-height:var(--screen-h)}#root[data-screen]>*{flex:1 0 auto}textarea,[class*="overflow-auto"],[class*="overflow-scroll"]{overflow:clip!important}[class*="overflow-x-auto"],[class*="overflow-x-scroll"]{overflow-x:clip!important}[class*="overflow-y-auto"],[class*="overflow-y-scroll"]{overflow-y:clip!important}.h-screen,.h-svh,.h-dvh,.h-lvh{height:var(--screen-h)}.min-h-screen,.min-h-svh,.min-h-dvh,.min-h-lvh{min-height:var(--screen-h)}.max-h-screen,.max-h-svh,.max-h-dvh,.max-h-lvh{max-height:var(--screen-h)}.w-screen{width:var(--screen-w)}.min-w-screen{min-width:var(--screen-w)}${SHADER_STYLE}`,
	);
	return baseSheet;
}

export const TileContent = memo(function TileContent({
	id,
	mobile,
	width,
	thumb,
	onHeight,
}: {
	id: string;
	mobile: boolean;
	width: number;
	thumb: number;
	onHeight?: (height: number) => void;
}) {
	const ref = useRef<HTMLDivElement>(null);
	const mount = useRef<HTMLDivElement | null>(null);
	const signature = useStore((state) => contentSignature(state.snapshot, id, state.assetVersions).text);
	const root = useStore(
		useShallow((state) => {
			const node = state.snapshot.nodes.get(id);
			return { kind: node?.kind, height: node?.frame?.height ?? 0, mode: node?.mode };
		}),
	);
	const path = useStore((state) => state.project?.path ?? "");
	useDesignCss((state) => state.version);
	const css = useStore((state) => designCss(state.snapshot));
	const height = useRef(onHeight);
	height.current = onHeight;

	useLayoutEffect(() => {
		const host = ref.current;
		if (!host || mount.current) return;
		const shadow = host.attachShadow({ mode: "open" });
		mount.current = document.createElement("div");
		mount.current.id = "root";
		shadow.append(mount.current);
		const element = mount.current;
		const observer = new ResizeObserver(() => height.current?.(element.offsetHeight));
		observer.observe(element);
		return () => observer.disconnect();
	}, []);

	useEffect(() => {
		const shadow = ref.current?.shadowRoot;
		if (shadow && css !== null) shadow.adoptedStyleSheets = [base(), shadowSheet(css)];
	}, [css]);

	useEffect(() => {
		const element = mount.current;
		if (!element) return;
		let screenHeight = isFixed(root) ? root.height : 900;
		if (mobile) screenHeight = MOBILE_HEIGHT;
		element.style.setProperty("--screen-h", `${screenHeight}px`);
		element.style.setProperty("--screen-w", `${width}px`);
		element.toggleAttribute("data-screen", isFixed(root));
		element.classList.toggle("dark", root.mode === "dark");
	}, [mobile, width, root.kind, root.height, root.mode]);

	useEffect(() => {
		const element = mount.current;
		if (!element) return;
		const { snapshot, assetVersions } = useStore.getState();
		const design = build(document, id, {
			snapshot,
			selected: null,
			selection: [],
			part: null,
			assets: path,
			versions: assetVersions,
			svg: false,
			depth: 0,
			thumb,
		});
		element.replaceChildren(...(design ? [design] : []));
		void freezeShaders(element);
	}, [signature, thumb, path, id]);

	return <div ref={ref} style={{ width }} className="absolute inset-y-0 left-0" />;
});

export const Tile = memo(function Tile({ id, mobile = false, zoom, titled }: { id: string; mobile?: boolean; zoom: number; titled: boolean }) {
	const root = useStore(
		useShallow((state) => {
			const node = state.snapshot.nodes.get(id);
			return { kind: node?.kind, name: node?.name, x: node?.frame?.x, y: node?.frame?.y, width: node?.frame?.width, height: node?.frame?.height };
		}),
	);
	const picked = useStore((state) => state.selection.includes(id));
	const moving = useStore((state) => (state.moving?.base[id] ? state.moving : null));
	const [contentHeight, setContentHeight] = useState(0);
	useEffect(() => {
		if (contentHeight <= 0) return;
		const reported = mobile ? Math.max(contentHeight, MOBILE_HEIGHT) : Math.max(root.height ?? 0, contentHeight);
		bitmapLayer.reportHeight(id, mobile, reported);
	}, [id, mobile, root.height, contentHeight]);
	if (root.x === undefined || root.y === undefined || root.width === undefined || root.height === undefined) return null;
	const frame = { x: root.x, y: root.y, width: root.width, height: root.height };
	const component = root.kind === "component";
	const width = mobile ? MOBILE_WIDTH : frame.width;
	let height = Math.max(frame.height, contentHeight, 80);
	if (isFixed(root)) height = frame.height;
	if (component) height = contentHeight || frame.height || 80;
	if (mobile) height = Math.max(contentHeight, MOBILE_HEIGHT);
	const base = moving?.base[id];
	const shift = moving && base?.x === frame.x && base.y === frame.y ? { x: moving.dx, y: moving.dy } : null;
	const left = frame.x + (mobile ? frame.width + MOBILE_GAP : 0) + (shift?.x ?? 0);
	const top = frame.y + (shift?.y ?? 0);
	let ring = component ? "transparent" : "var(--frame-edge)";
	if (picked) ring = "var(--primary)";

	return (
		<div
			data-frame={mobile ? undefined : id}
			data-mobile={mobile ? id : undefined}
			className={cn("group/frame absolute", shift && "z-10")}
			style={{ left, top, width, height }}
			onClick={(event) => useStore.getState().select(id, null, event.shiftKey || event.metaKey)}
			onContextMenu={() => {
				if (!useStore.getState().selection.includes(id)) useStore.getState().select(id);
			}}
		>
			{titled && (
				<div
					className="absolute bottom-full left-0 flex min-h-6 origin-bottom-left items-center gap-1 pb-1"
					style={{ transform: "scale(calc(1 / var(--zoom)))", width: `calc(${width}px * var(--zoom))` }}
				>
					<button
						type="button"
						onClick={(event) => event.stopPropagation()}
						onPointerDown={(event) => startMove(event, id, zoom)}
						className={cn(
							"cursor-grab truncate text-xs text-muted-foreground hover:text-foreground active:cursor-grabbing",
							picked && "text-primary",
						)}
					>
						{mobile ? t("{name} · Mobile", { name: root.name || id }) : root.name || root.kind || id}
					</button>
				</div>
			)}
			<div
				className={cn("absolute inset-0 overflow-clip", !component && "bg-white")}
				style={{ boxShadow: `0 0 0 calc(${picked ? 2 : 1}px / var(--zoom)) ${ring}` }}
			>
				<TileContent id={id} mobile={mobile} width={width} thumb={component ? 0 : thumbWidth(width, zoom)} onHeight={setContentHeight} />
			</div>
		</div>
	);
});
