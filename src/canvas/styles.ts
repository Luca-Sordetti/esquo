import { compile } from "tailwindcss";
import index from "tailwindcss/index.css?raw";
import preflight from "tailwindcss/preflight.css?raw";
import theme from "tailwindcss/theme.css?raw";
import utilities from "tailwindcss/utilities.css?raw";
import { create } from "zustand";
import type { Snapshot } from "@/lib/store";

type Compiler = { build: (candidates: string[]) => string; seen: Set<string> };

const stylesheets: Record<string, string> = {
	tailwindcss: index,
	"tailwindcss/preflight": preflight,
	"tailwindcss/preflight.css": preflight,
	"./preflight.css": preflight,
	"tailwindcss/theme": theme,
	"tailwindcss/theme.css": theme,
	"./theme.css": theme,
	"tailwindcss/utilities": utilities,
	"tailwindcss/utilities.css": utilities,
	"./utilities.css": utilities,
};

const compilers = new Map<string, Promise<Compiler>>();
const ready = new Map<string, Compiler>();
const built = new WeakMap<Snapshot, string>();

export const useDesignCss = create<{ version: number }>(() => ({ version: 0 }));

function compiler(input: string) {
	let pending = compilers.get(input);
	if (pending) return pending;
	const source = input.includes("@import") ? input : `@import "tailwindcss";${input}`;
	pending = compile(source, {
		base: "/",
		loadStylesheet: async (id, base) => {
			const content = stylesheets[id];
			if (content === undefined) throw new Error(`Unsupported @import "${id}"`);
			return { path: `virtual:${id}`, base, content };
		},
	}).then((result) => {
		const entry = { build: result.build, seen: new Set<string>() };
		ready.set(input, entry);
		useDesignCss.setState((state) => ({ version: state.version + 1 }));
		return entry;
	});
	compilers.set(input, pending);
	return pending;
}

export async function previewCss(theme: string, classes: Set<string>) {
	return (await compiler(theme)).build([...classes]);
}

function candidates(snapshot: Snapshot, entry: Compiler) {
	const fresh: string[] = [];
	const add = (value: string | undefined) => {
		if (!value || entry.seen.has(value)) return;
		entry.seen.add(value);
		for (const name of value.split(/\s+/)) if (name) fresh.push(name);
	};
	for (const node of snapshot.nodes.values()) {
		add(node.class);
		for (const patch of Object.values(node.overrides ?? {})) add(patch.class);
	}
	return fresh;
}

export function designCss(snapshot: Snapshot) {
	const cached = built.get(snapshot);
	if (cached !== undefined) return cached;
	const entry = ready.get(snapshot.theme);
	if (!entry) {
		compiler(snapshot.theme);
		return null;
	}
	const css = entry.build(candidates(snapshot, entry));
	built.set(snapshot, css);
	return css;
}

const COMPOSITED_TRANSITIONS = new Set([
	"transform",
	"translate",
	"scale",
	"rotate",
	"opacity",
	"filter",
	"backdrop-filter",
	"-webkit-backdrop-filter",
	"clip-path",
]);
const SAFE_ALL_TRANSITIONS = "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, box-shadow";

let canvasCssSource = "";
let canvasCssResult = "";

export function canvasCss(css: string) {
	if (css === canvasCssSource) return canvasCssResult;
	canvasCssSource = css;
	canvasCssResult = css
		.replace(/transition-property\s*:\s*([^;}]+)/g, (_match, raw: string) => {
			const list = raw
				.split(",")
				.map((item) => item.trim())
				.filter(Boolean);
			if (list.length === 1 && list[0] === "all") return `transition-property: ${SAFE_ALL_TRANSITIONS}`;
			const kept = list.filter((item) => !COMPOSITED_TRANSITIONS.has(item));
			return `transition-property: ${kept.length > 0 ? kept.join(", ") : "none"}`;
		})
		.replace(/will-change\s*:\s*[^;}]+/g, "will-change: auto");
	canvasCssResult += `
@layer base {
	:where(.overflow-hidden, .overflow-clip) :where(.overflow-hidden, .overflow-clip):where([class*="rounded"][class*="bg-"]) {
		will-change: opacity;
	}
}`;
	return canvasCssResult;
}

export async function loadDesignCss(snapshot: Snapshot) {
	await compiler(snapshot.theme);
	return designCss(snapshot) ?? "";
}

const shadowSheets = new Map<string, CSSStyleSheet>();
const globalRules = document.createElement("style");
let globalCss = "";

export function shadowSheet(css: string) {
	let sheet = shadowSheets.get(css);
	if (sheet) return sheet;
	const imports = css.match(/@import url\([^)]*\)[^;]*;/g) ?? [];
	const properties = css.match(/@property [^{]+\{[^}]*\}/g) ?? [];
	const shared = [...imports, ...properties].join("\n");
	if (shared !== globalCss) {
		globalCss = shared;
		globalRules.textContent = shared;
		if (!globalRules.isConnected) document.head.append(globalRules);
	}
	sheet = new CSSStyleSheet();
	sheet.replaceSync(css.replace(/@import url\([^)]*\)[^;]*;/g, "").replaceAll("@media (width", "@container (width"));
	shadowSheets.clear();
	shadowSheets.set(css, sheet);
	return sheet;
}
