import { memo, useLayoutEffect, useRef } from "react";
import { build } from "@/canvas/frame";
import { isFixed, MOBILE_HEIGHT } from "@/canvas/geometry";
import { freezeShaders, SHADER_STYLE } from "@/canvas/shaders";
import { canvasCss, shadowSheet } from "@/canvas/styles";
import { useStore } from "@/lib/store";

let baseSheet: CSSStyleSheet | null = null;

function base() {
	if (baseSheet) return baseSheet;
	baseSheet = new CSSStyleSheet();
	baseSheet.replaceSync(
		`:host{display:block;position:absolute;inset:0;overflow:clip;content-visibility:auto;--zoom:1;user-select:none;cursor:default}#root{container-type:inline-size;width:100%}#root[data-screen]{display:flex;flex-direction:column;min-height:var(--screen-h)}#root[data-screen]>*{flex:1 0 auto}textarea,[class*="overflow-auto"],[class*="overflow-scroll"]{overflow:clip!important}[class*="overflow-x-auto"],[class*="overflow-x-scroll"]{overflow-x:clip!important}[class*="overflow-y-auto"],[class*="overflow-y-scroll"]{overflow-y:clip!important}.h-screen,.h-svh,.h-dvh,.h-lvh{height:var(--screen-h)}.min-h-screen,.min-h-svh,.min-h-dvh,.min-h-lvh{min-height:var(--screen-h)}.max-h-screen,.max-h-svh,.max-h-dvh,.max-h-lvh{max-height:var(--screen-h)}.w-screen{width:var(--screen-w)}.min-w-screen{min-width:var(--screen-w)}${SHADER_STYLE}`,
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
	signature,
	css,
	path,
	onHeight,
}: {
	id: string;
	mobile: boolean;
	width: number;
	rootHeight: number;
	kind?: string;
	dark: boolean;
	signature: string;
	css: string | null;
	path: string;
	onHeight: (height: number) => void;
}) {
	const ref = useRef<HTMLDivElement>(null);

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
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, [onHeight]);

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
	}, [mobile, width, kind, rootHeight, dark]);

	useLayoutEffect(() => {
		const element = ref.current?.shadowRoot?.getElementById("root");
		if (!element || css === null) return;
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
		element.replaceChildren(...(design ? [design] : []));
		void freezeShaders(element);
	}, [signature, path, id, css === null]);

	return <div ref={ref} data-frame-preview="" className="absolute inset-0 overflow-hidden" />;
});
