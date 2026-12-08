import { type CSSProperties, type RefObject, memo, useEffect, useLayoutEffect, useRef } from "react";
import { build } from "@/canvas/frame";
import { isFixed, MOBILE_HEIGHT } from "@/canvas/geometry";
import { attachShaders, freezeShaders, SHADER_STYLE } from "@/canvas/shaders";
import { canvasCss, shadowSheet } from "@/canvas/styles";
import { useStore } from "@/lib/store";

let baseSheet: CSSStyleSheet | null = null;

function base() {
	if (baseSheet) return baseSheet;
	baseSheet = new CSSStyleSheet();
	baseSheet.replaceSync(
		`:host{display:block;position:absolute;inset:0;overflow:clip;content-visibility:auto;--zoom:1;user-select:none;cursor:default}:host([data-commenting]),:host([data-commenting]) *{cursor:crosshair!important}#root{container-type:inline-size;width:100%}#root[data-screen]{display:flex;flex-direction:column;min-height:var(--screen-h)}#root[data-screen]>*{flex:1 0 auto}textarea,[class*="overflow-auto"],[class*="overflow-scroll"]{overflow:clip!important}[class*="overflow-x-auto"],[class*="overflow-x-scroll"]{overflow-x:clip!important}[class*="overflow-y-auto"],[class*="overflow-y-scroll"]{overflow-y:clip!important}.h-screen,.h-svh,.h-dvh,.h-lvh{height:var(--screen-h)}.min-h-screen,.min-h-svh,.min-h-dvh,.min-h-lvh{min-height:var(--screen-h)}.max-h-screen,.max-h-svh,.max-h-dvh,.max-h-lvh{max-height:var(--screen-h)}.w-screen{width:var(--screen-w)}.min-w-screen{min-width:var(--screen-w)}[contenteditable]{user-select:text;-webkit-user-select:text;cursor:text;outline:var(--selection,2px) solid #3b82f6!important;outline-offset:var(--selection,2px)}${SHADER_STYLE}`,
	);
	return baseSheet;
}

export const TileContent = memo(function TileContent({
	id,
	mobile,
	width,
	rootHeight,
	kind,
	dark,
	theme,
	signature,
	css,
	path,
	commenting,
	interactive,
	typing,
	onHeight,
	onBackground,
}: {
	id: string;
	mobile: boolean;
	width: number;
	rootHeight: number;
	kind?: string;
	dark: boolean;
	theme: string;
	signature: string;
	css: string | null;
	path: string;
	commenting: boolean;
	interactive: boolean;
	typing: RefObject<boolean>;
	onHeight: (height: number) => void;
	onBackground?: (color: string) => void;
}) {
	const ref = useRef<HTMLDivElement>(null);
	const background = useRef(onBackground);
	background.current = onBackground;
	const interactiveRef = useRef(interactive);
	interactiveRef.current = interactive;

	const syncBackground = () => {
		const report = background.current;
		if (!report) return;
		const design = ref.current?.shadowRoot?.getElementById("root")?.firstElementChild;
		if (!design) return;
		const color = getComputedStyle(design).backgroundColor;
		report(color === "rgba(0, 0, 0, 0)" ? "" : color);
	};

	useLayoutEffect(() => {
		const host = ref.current;
		if (!host) return;
		const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });
		const element = document.createElement("div");
		element.id = "root";
		element.style.setProperty("--zoom", "1");
		shadow.replaceChildren(element);
		const observer = new ResizeObserver(() => {
			const measured = element.offsetHeight;
			if (measured > 0) onHeight(measured);
			syncBackground();
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, [onHeight]);

	useLayoutEffect(() => {
		ref.current?.toggleAttribute("data-commenting", commenting);
	}, [commenting]);

	useLayoutEffect(() => {
		const shadow = ref.current?.shadowRoot;
		if (shadow && css !== null) shadow.adoptedStyleSheets = [base(), shadowSheet(canvasCss(css))];
	}, [css]);

	useLayoutEffect(() => {
		const root = ref.current?.shadowRoot?.getElementById("root");
		if (!root) return;
		let screenHeight = isFixed({ kind }) ? rootHeight : 900;
		if (mobile) screenHeight = MOBILE_HEIGHT;
		root.style.setProperty("--screen-h", `${screenHeight}px`);
		root.style.setProperty("--screen-w", `${width}px`);
		root.toggleAttribute("data-screen", isFixed({ kind }));
		root.classList.toggle("dark", dark);
		for (const name of [...root.classList]) if (name.startsWith("theme-") && name !== theme) root.classList.remove(name);
		if (theme) root.classList.add(theme);
	}, [mobile, width, kind, rootHeight, dark, theme]);

	useLayoutEffect(() => {
		const host = ref.current;
		const shadow = host?.shadowRoot;
		if (!interactive || !host || !shadow) return;
		const stop = attachShaders(shadow, host);
		return () => {
			stop();
			const root = shadow.getElementById("root");
			if (root) void freezeShaders(root);
		};
	}, [interactive]);

	useLayoutEffect(() => {
		const element = ref.current?.shadowRoot?.getElementById("root");
		if (!element || css === null || typing.current) return;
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
		});
		if (design) {
			const loaded = new Map<string, HTMLImageElement[]>();
			for (const image of element.querySelectorAll("img")) {
				if (!image.complete || image.naturalWidth === 0) continue;
				const same = loaded.get(image.src);
				if (same) same.push(image);
				else loaded.set(image.src, [image]);
			}
			for (const image of design.querySelectorAll("img")) {
				const kept = loaded.get(image.src)?.pop();
				if (!kept) continue;
				for (const name of kept.getAttributeNames()) if (!image.hasAttribute(name)) kept.removeAttribute(name);
				for (const name of image.getAttributeNames()) {
					const value = image.getAttribute(name) ?? "";
					if (kept.getAttribute(name) !== value) kept.setAttribute(name, value);
				}
				image.replaceWith(kept);
			}
		}
		element.replaceChildren(...(design ? [design] : []));
		if (!interactiveRef.current) void freezeShaders(element);
	}, [signature, path, id, css === null, typing]);

	useEffect(() => {
		if (!onBackground) return;
		const frame = requestAnimationFrame(syncBackground);
		return () => cancelAnimationFrame(frame);
	}, [signature, css, dark, theme, onBackground]);

	return (
		<div className="absolute inset-0" style={{ "--zoom": 1 } as CSSProperties}>
			<div ref={ref} data-frame-preview="" className="absolute inset-0 overflow-hidden" />
		</div>
	);
});
