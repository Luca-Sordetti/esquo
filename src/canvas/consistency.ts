import type { Issue } from "@/canvas/audit";
import type { DocNode, Snapshot } from "@/lib/store";

const PALETTE =
	/^-?(bg|text|border(-[xytrbl])?|ring|fill|stroke|from|via|to|outline|divide|decoration|shadow|accent|caret|placeholder)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}(\/\d+)?$/;
const ARBITRARY_COLOR =
	/^-?(bg|text|border(-[xytrbl])?|ring|fill|stroke|from|via|to|outline|divide|decoration|shadow|accent|caret|placeholder)-\[(#|rgb|hsl|oklch|oklab|color)/;
const SPACING = /^(-?(?:p[xytrbl]?|m[xytrbl]?|gap(?:-[xy])?|space-[xy]))-\[(\d+(?:\.\d+)?)px\]$/;
const FONT_SIZE = /^text-\[(\d+(?:\.\d+)?)(px|rem)\]$/;
const RADIUS = /^(rounded(?:-[a-z]{1,2})?)-\[(\d+(?:\.\d+)?)px\]$/;
const SIZES: [string, number][] = [
	["xs", 12],
	["sm", 14],
	["base", 16],
	["lg", 18],
	["xl", 20],
	["2xl", 24],
	["3xl", 30],
	["4xl", 36],
	["5xl", 48],
	["6xl", 60],
	["7xl", 72],
	["8xl", 96],
	["9xl", 128],
];
const RADII: [string, number][] = [
	["xs", 2],
	["sm", 4],
	["md", 6],
	["lg", 8],
	["xl", 12],
	["2xl", 16],
	["3xl", 24],
	["4xl", 32],
];
const SHARED = new Set(["header", "nav", "footer", "aside"]);
const BUTTON_PROPS = /^(p[xytrbl]?-|h-|rounded|text-(xs|sm|base|lg|\d?xl|\[)|font-(normal|medium|semibold|bold))/;

function utility(name: string) {
	return name.replace(/^(?:(?:\[[^\]]*\]|[^:[\]]+):)*!?/, "");
}

function nearest(scale: [string, number][], value: number) {
	return scale.reduce((best, item) => (Math.abs(item[1] - value) < Math.abs(best[1] - value) ? item : best))[0];
}

function label(node: DocNode) {
	return node.name || `<${node.tag}>`;
}

export function consistency(snapshot: Snapshot, root: string): Issue[] {
	const issues: Issue[] = [];
	const report = (node: DocNode, rule: string, message: string) => {
		if (!issues.some((issue) => issue.node === node.id && issue.rule === rule)) issues.push({ id: node.id, node: node.id, rule, message });
	};
	const tokens = snapshot.tokens.map(([name]) => name);
	const colors = tokens.filter((name) => name.startsWith("--color-")).map((name) => name.slice(8));
	const radii = tokens.filter((name) => name.startsWith("--radius-")).map((name) => `rounded-${name.slice(9)}`);
	const texts = tokens.filter((name) => name.startsWith("--text-")).map((name) => `text-${name.slice(7)}`);
	const colorHint = colors.length > 0 ? ` (tokens: ${colors.slice(0, 5).join(", ")}${colors.length > 5 ? "…" : ""})` : "";

	const subtree = (id: string): DocNode[] => {
		const node = snapshot.nodes.get(id);
		if (!node || node.tag === "instance") return [];
		return [node, ...node.children.flatMap(subtree)];
	};
	const signature = (id: string, depth: number): string => {
		const node = snapshot.nodes.get(id);
		if (!node) return "";
		if (node.tag === "instance") return `instance:${node.component}`;
		const children = depth > 0 ? node.children.map((child) => signature(child, depth - 1)).join(",") : String(node.children.length);
		return `${node.tag}.${node.class}(${children})`;
	};
	const nodes = subtree(root);

	for (const node of nodes) {
		const classes = node.class.split(/\s+/).filter(Boolean);
		const raw: string[] = [];
		const spacing: string[] = [];
		for (const name of classes) {
			const base = utility(name);
			if (colors.length > 0 && (PALETTE.test(base) || ARBITRARY_COLOR.test(base))) raw.push(name);
			const space = base.match(SPACING);
			if (space) {
				const pixels = Number(space[2]);
				spacing.push(pixels % 2 === 0 ? `${name} → ${space[1]}-${pixels / 4}` : `${name} is off the 4 px grid`);
			}
			const size = base.match(FONT_SIZE);
			if (size) {
				const pixels = Number(size[1]) * (size[2] === "rem" ? 16 : 1);
				report(node, "type", `${name} is off the type scale: use ${texts.length > 0 ? texts.join(", ") : `text-${nearest(SIZES, pixels)}`}`);
			}
			const radius = base.match(RADIUS);
			if (radius)
				report(
					node,
					"radius",
					`${name} is off the radius scale: use ${radii.length > 0 ? radii.join(", ") : `${radius[1]}-${nearest(RADII, Number(radius[2]))}`}`,
				);
		}
		if (colors.length > 0 && Object.keys(node.style).some((key) => /color|background|fill|stroke/i.test(key))) raw.push("inline style");
		if (raw.length > 0) report(node, "token", `Raw color ${raw.slice(0, 4).join(", ")} instead of a design token${colorHint}`);
		if (spacing.length > 0) report(node, "spacing", `Arbitrary spacing: ${spacing.slice(0, 4).join(", ")}`);
	}

	const others = new Map<string, string>();
	for (const other of snapshot.roots) {
		const kind = snapshot.nodes.get(other)?.kind;
		if (other === root || kind === "component") continue;
		for (const node of subtree(other)) if (SHARED.has(node.tag)) others.set(signature(node.id, 2), other);
	}
	for (const node of nodes) {
		if (!SHARED.has(node.tag)) continue;
		const match = others.get(signature(node.id, 2));
		const screen = match ? snapshot.nodes.get(match) : undefined;
		if (screen) report(node, "component", `<${node.tag}> is copied on "${label(screen)}" instead of being a component: convert it with make_component`);
	}

	for (const node of nodes) {
		const groups = new Map<string, string[]>();
		for (const child of node.children) {
			if (subtree(child).length < 4) continue;
			const key = signature(child, 8);
			groups.set(key, [...(groups.get(key) ?? []), child]);
		}
		for (const ids of groups.values()) {
			const first = snapshot.nodes.get(ids[0]);
			if (ids.length >= 3 && first)
				report(first, "component", `${ids.length} identical <${first.tag}> blocks: make one component and use instances with overrides`);
		}
	}

	const buttons = new Map<string, { node: DocNode; props: string }[]>();
	for (const node of nodes) {
		if (node.tag !== "button" && node.tag !== "a") continue;
		const base = node.class.split(/\s+/).filter((name) => name && !name.includes(":"));
		const fill = base.find((name) => /^bg-(?!clip|cover|contain|center|no-repeat|fixed|gradient|linear|none)/.test(name));
		if (!fill) continue;
		const props = base
			.filter((name) => BUTTON_PROPS.test(name))
			.sort()
			.join(" ");
		buttons.set(fill, [...(buttons.get(fill) ?? []), { node, props }]);
	}
	for (const [fill, group] of buttons) {
		const variants = [...new Set(group.map((item) => item.props))];
		if (variants.length < 3) continue;
		const odd = group.find((item) => item.props !== group[0].props);
		if (odd)
			report(
				odd.node,
				"button",
				`${variants.length} different styles for ${fill} buttons (${variants
					.slice(0, 3)
					.map((variant) => variant || "no padding")
					.join(" / ")}): use one size or a button component`,
			);
	}

	return issues;
}
