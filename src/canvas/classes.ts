export type Tokens = [string, string][];

export const DISPLAYS = ["block", "flex", "grid", "inline", "inline-block", "inline-flex", "hidden"] as const;
const DISPLAY = new Set<string>([...DISPLAYS, "inline-grid", "flow-root", "contents", "table", "list-item"]);

const RADIUS: Record<string, number> = { none: 0, xs: 2, sm: 4, md: 6, lg: 8, xl: 12, "2xl": 16, "3xl": 24, "4xl": 32 };
const TEXT: Record<string, number> = {
	xs: 12,
	sm: 14,
	base: 16,
	lg: 18,
	xl: 20,
	"2xl": 24,
	"3xl": 30,
	"4xl": 36,
	"5xl": 48,
	"6xl": 60,
	"7xl": 72,
	"8xl": 96,
	"9xl": 128,
};
export const WEIGHTS: Record<string, number> = {
	thin: 100,
	extralight: 200,
	light: 300,
	normal: 400,
	medium: 500,
	semibold: 600,
	bold: 700,
	extrabold: 800,
	black: 900,
};
export const TRACKING: Record<string, number> = { tighter: -0.05, tight: -0.025, normal: 0, wide: 0.025, wider: 0.05, widest: 0.1 };
export const SHADOWS = ["none", "2xs", "xs", "sm", "md", "lg", "xl", "2xl"] as const;
const PALETTE =
	/^(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d+$|^(white|black|transparent|current|inherit)$|^\[(#|rgb|hsl|oklch|color|var\(--color)/;

function isBase(name: string) {
	return !name.replace(/\[[^\]]*\]/g, "").includes(":");
}

function classList(className: string) {
	return className.split(/\s+/).filter(Boolean);
}

export function baseClass(className: string, test: (name: string) => boolean, variant = "") {
	return classList(className)
		.find((name) => name.startsWith(variant) && isBase(name.slice(variant.length)) && test(name.slice(variant.length)))
		?.slice(variant.length);
}

export function setClasses(className: string, test: (name: string) => boolean, add: (string | false | null | undefined)[], variant = "") {
	const kept = classList(className).filter((name) => !name.startsWith(variant) || !isBase(name.slice(variant.length)) || !test(name.slice(variant.length)));
	return [...kept, ...add.filter((item): item is string => Boolean(item)).map((item) => variant + item)].join(" ");
}

export function activeVariant(className: string, test: (name: string) => boolean, width: number, tokens: Tokens) {
	const points: Record<string, number> = { sm: 640, md: 768, lg: 1024, xl: 1280, "2xl": 1536, ...tokenScale(tokens, "--breakpoint-") };
	let variant = "";
	let reached = -1;
	for (const name of classList(className)) {
		const split = name.indexOf(":");
		const prefix = name.slice(0, split);
		const at = points[prefix];
		if (split < 0 || at === undefined || at > width || at <= reached || !isBase(name.slice(split + 1)) || !test(name.slice(split + 1))) continue;
		variant = `${prefix}:`;
		reached = at;
	}
	return variant;
}

function px(value: string) {
	const number = parseFloat(value);
	if (Number.isNaN(number)) return null;
	if (value.trim().endsWith("rem")) return number * 16;
	return number;
}

function tokenScale(tokens: Tokens, prefix: string) {
	return Object.fromEntries(
		tokens.flatMap(([name, value]) => {
			if (!name.startsWith(prefix) || name.slice(prefix.length).includes("--")) return [];
			const size = px(value);
			return size === null ? [] : [[name.slice(prefix.length), size]];
		}),
	) as Record<string, number>;
}

export function spacingUnit(tokens: Tokens) {
	const value = tokens.find(([name]) => name === "--spacing")?.[1];
	return (value && px(value)) || 4;
}

export function round(value: number) {
	return Math.round(value * 100) / 100;
}

export function spacing(prefix: string, value: number, unit: number) {
	const steps = value / unit;
	if (value === 0) return `${prefix}-0`;
	if (Math.abs(steps * 4 - Math.round(steps * 4)) < 0.001) return `${prefix}-${round(steps)}`;
	return `${prefix}-[${round(value)}px]`;
}

function scaled(prefix: string, value: number, scale: Record<string, number>) {
	const found = Object.entries(scale).find(([, size]) => Math.abs(size - value) < 0.01);
	if (found) return found[0] === "" ? prefix : `${prefix}-${found[0]}`;
	return `${prefix}-[${round(value)}px]`;
}

export function radiusClass(value: number, tokens: Tokens) {
	if (value >= 9999) return "rounded-full";
	if (value === 0) return "rounded-none";
	return scaled("rounded", value, { ...RADIUS, ...tokenScale(tokens, "--radius-") });
}

export function textSizeClass(value: number, tokens: Tokens) {
	return scaled("text", value, { ...TEXT, ...tokenScale(tokens, "--text-") });
}

export const groups = {
	display: (name: string) => DISPLAY.has(name),
	position: (name: string) => /^(static|relative|absolute|fixed|sticky)$/.test(name),
	direction: (name: string) => /^flex-(row|col)(-reverse)?$/.test(name),
	wrap: (name: string) => /^flex-(wrap|nowrap|wrap-reverse)$/.test(name),
	justify: (name: string) => /^justify-(start|center|end|between|around|evenly|stretch|normal)$/.test(name),
	items: (name: string) => /^items-(start|center|end|stretch|baseline)$/.test(name),
	gap: (name: string) => /^gap(-[xy])?-/.test(name),
	columns: (name: string) => /^grid-cols-/.test(name),
	padding: (name: string) => /^p[xytrblse]?-/.test(name),
	margin: (name: string) => /^-?m[xytrblse]?-/.test(name),
	size: (name: string) => /^size-/.test(name),
	opacity: (name: string) => /^opacity-/.test(name),
	radius: (name: string) => /^rounded(-|$)/.test(name),
	overflow: (name: string) => /^overflow(-[xy])?-(hidden|clip|visible|auto|scroll)$/.test(name),
	borderWidth: (name: string) => /^border(-[xytrblse])?(-\d+|-\[\d[^\]]*\])?$/.test(name),
	align: (name: string) => /^text-(left|center|right|justify|start|end)$/.test(name),
	weight: (name: string) => /^font-/.test(name) && name.slice(5) in WEIGHTS,
	leading: (name: string) => /^leading-/.test(name),
	tracking: (name: string) => /^tracking-/.test(name),
	shadow: (name: string) => /^shadow(-(2xs|xs|sm|md|lg|xl|2xl|none|\[.+\]))?$/.test(name),
};

export function sized(className: string, axis: "w" | "h", mode: string, pixels: number, grows: boolean, screen: number, tokens: Tokens) {
	const other = axis === "w" ? "h" : "w";
	const size = baseClass(className, groups.size, activeVariant(className, groups.size, screen, tokens));
	const test = (name: string) => name.startsWith(`${axis}-`) || name.startsWith("size-") || (grows && (name === "flex-1" || name === "grow"));
	const keep = size ? `${other}-${size.slice(5)}` : null;
	const modes: Record<string, (string | null)[]> = {
		auto: [keep],
		hug: [keep, `${axis}-fit`],
		fill: [keep, grows ? "flex-1" : `${axis}-full`],
		fixed: [keep, spacing(axis, pixels, spacingUnit(tokens))],
	};
	return setClasses(className, test, modes[mode] ?? modes.fixed, activeVariant(className, test, screen, tokens));
}

function spaced(className: string, test: (name: string) => boolean, add: string[], screen: number, tokens: Tokens) {
	const variant = activeVariant(className, test, screen, tokens);
	return setClasses(className, test, variant ? add : add.filter((item) => !item.endsWith("-0")), variant);
}

export function padded(className: string, [top, right, bottom, left]: number[], screen: number, tokens: Tokens) {
	const unit = spacingUnit(tokens);
	let add = [spacing("pt", top, unit), spacing("pr", right, unit), spacing("pb", bottom, unit), spacing("pl", left, unit)];
	if (top === bottom && left === right) add = [spacing("px", left, unit), spacing("py", top, unit)];
	if (top === right && right === bottom && bottom === left) add = [spacing("p", top, unit)];
	return spaced(className, groups.padding, add, screen, tokens);
}

export function gapped(className: string, value: number, screen: number, tokens: Tokens) {
	return spaced(className, groups.gap, [spacing("gap", value, spacingUnit(tokens))], screen, tokens);
}

export function textSizeTest(tokens: Tokens) {
	const names = new Set(Object.keys({ ...TEXT, ...tokenScale(tokens, "--text-") }));
	return (name: string) => name.startsWith("text-") && (names.has(name.slice(5)) || /^text-\[\d[\d.]*(px|rem|em)\]$/.test(name));
}

export function fontFamilyTest(tokens: Tokens) {
	const names = new Set(["sans", "serif", "mono", ...tokens.filter(([name]) => name.startsWith("--font-")).map(([name]) => name.slice(7))]);
	return (name: string) => name.startsWith("font-") && names.has(name.slice(5));
}

export function colorTest(prefix: string, tokens: Tokens) {
	const names = new Set(tokens.filter(([name]) => name.startsWith("--color-")).map(([name]) => name.slice(8)));
	return (name: string) => {
		if (!name.startsWith(`${prefix}-`)) return false;
		const color = name.slice(prefix.length + 1).replace(/\/(\d+|\[[^\]]+\])$/, "");
		return PALETTE.test(color) || names.has(color);
	};
}

export function colorName(className: string, prefix: string, tokens: Tokens, variant = "") {
	const found = baseClass(className, colorTest(prefix, tokens), variant);
	return found ? found.slice(prefix.length + 1) : null;
}

export function toHex(color: string) {
	const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
	if (!context || !color) return "#000000";
	context.clearRect(0, 0, 1, 1);
	context.fillStyle = color;
	context.fillRect(0, 0, 1, 1);
	const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
	if (alpha === 0) return null;
	return `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}
