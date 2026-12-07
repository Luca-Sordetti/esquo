import * as Y from "yjs";
import type { Chat } from "@/agent/chat";
import type { Frame, RootKind } from "@/lib/api";

export const projectPath = "/Demo/Acme website.esquo";
export const projectId = "acme-demo";

type Spec = { tag?: string; name?: string; class?: string; text?: string; attrs?: Record<string, unknown>; children?: Spec[] };
type Root = Spec & { id: string; kind: RootKind; name: string; frame: Frame };

const h = (tag: string, cls: string, content?: string | Spec[], extra: Omit<Spec, "tag" | "class" | "children" | "text"> = {}): Spec =>
	typeof content === "string" ? { tag, class: cls, text: content, ...extra } : { tag, class: cls, children: content ?? [], ...extra };

const button = (label: string, primary: boolean) =>
	h(
		"a",
		primary
			? "inline-flex h-12 items-center rounded-full bg-roast px-6 text-sm font-semibold text-cream"
			: "inline-flex h-12 items-center rounded-full border border-roast/20 px-6 text-sm font-semibold text-roast",
		label,
		{ attrs: { href: "#" } },
	);

const nav = h("header", "flex h-16 items-center justify-between border-b border-roast/10 px-5 lg:h-20 lg:px-16", [
	h("a", "font-display text-xl font-semibold tracking-tight text-roast lg:text-2xl", "Acme Roasters", { attrs: { href: "#" } }),
	h(
		"nav",
		"hidden items-center gap-9 text-sm font-medium text-roast/70 lg:flex",
		["Shop", "Subscriptions", "Story", "Wholesale"].map((label) => h("a", "", label, { attrs: { href: "#" } })),
	),
	h("a", "inline-flex h-10 items-center gap-2 rounded-full bg-roast px-5 text-sm font-semibold text-cream", "Cart · 2", { attrs: { href: "#" } }),
]);
nav.name = "Nav";

const hero = h("section", "grid items-center gap-10 px-5 py-12 lg:grid-cols-2 lg:gap-16 lg:px-16 lg:py-20", [
	h("div", "flex flex-col items-start", [
		h("p", "rounded-full bg-ember/10 px-3 py-1 text-xs font-semibold tracking-wide text-ember uppercase", "Small batch · Roasted every Tuesday"),
		h("h1", "mt-6 font-display text-5xl leading-[0.95] font-semibold tracking-tight text-roast lg:text-7xl", "Coffee worth waking up for"),
		h(
			"p",
			"mt-6 max-w-md text-base leading-7 text-roast/70 lg:text-lg lg:leading-8",
			"Single-origin beans from farms we visit, roasted in our neighbourhood shop and on your doorstep within three days.",
		),
		h("div", "mt-8 flex flex-wrap gap-3 lg:mt-10", [button("Shop beans", true), button("Start a subscription", false)]),
	]),
	h("img", "h-72 w-full rounded-3xl object-cover lg:h-[440px] lg:rounded-[32px]", undefined, {
		attrs: { src: "assets/hero.webp", alt: "A ceramic cup of coffee on a saucer with beans" },
	}),
]);
hero.name = "Hero";

const plan = (name: string, price: string, detail: string, features: string[], featured: boolean) =>
	h("article", featured ? "flex flex-col rounded-3xl bg-roast p-8 text-cream" : "flex flex-col rounded-3xl border border-roast/10 bg-white p-8 text-roast", [
		h("div", "flex items-center justify-between", [
			h("h3", "text-lg font-semibold", name),
			...(featured ? [h("span", "rounded-full bg-ember px-3 py-1 text-xs font-semibold text-white", "Most loved")] : []),
		]),
		h("p", "mt-6 font-display text-5xl font-semibold tracking-tight", price),
		h("p", featured ? "mt-2 text-sm text-cream/70" : "mt-2 text-sm text-roast/60", detail),
		h(
			"ul",
			"mt-8 flex flex-col gap-3 text-sm",
			features.map((feature) => h("li", featured ? "border-t border-cream/15 pt-3" : "border-t border-roast/10 pt-3", feature)),
		),
		h(
			"a",
			featured
				? "mt-10 inline-flex h-12 items-center justify-center rounded-full bg-cream text-sm font-semibold text-roast"
				: "mt-10 inline-flex h-12 items-center justify-center rounded-full border border-roast/20 text-sm font-semibold",
			featured ? "Choose Roastery" : `Choose ${name}`,
			{ attrs: { href: "#" } },
		),
	]);

const pricing = h("section", "bg-cream px-5 py-16 lg:px-16 lg:py-24", [
	h("div", "flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between", [
		h("div", "", [
			h("p", "text-xs font-semibold tracking-wide text-ember uppercase", "Subscriptions"),
			h("h2", "mt-3 font-display text-4xl font-semibold tracking-tight text-roast lg:text-5xl", "Fresh beans, on your schedule"),
		]),
		h("p", "max-w-xs text-sm leading-6 text-roast/60", "Pause, skip or change your roast any time. Free delivery on every plan."),
	]),
	h("div", "mt-10 grid gap-4 lg:mt-14 lg:grid-cols-3 lg:gap-5", [
		plan("Starter", "$16", "per month · 250 g", ["One single-origin bag", "Whole bean or ground", "Tasting notes card"], false),
		plan("Roastery", "$28", "per month · 500 g", ["Two rotating origins", "First pick of new lots", "10% off the shop"], true),
		plan("Wholesale", "Custom", "for cafés and offices", ["Weekly roasting slots", "Barista training", "Equipment support"], false),
	]),
]);
pricing.name = "Pricing";

const story = h("section", "grid gap-10 px-5 py-16 lg:grid-cols-2 lg:gap-16 lg:px-16 lg:py-24", [
	h("div", "", [
		h("p", "text-xs font-semibold tracking-wide text-ember uppercase", "Our story"),
		h("h2", "mt-3 font-display text-4xl font-semibold tracking-tight text-roast lg:text-5xl", "Ten years, one corner shop"),
		h(
			"p",
			"mt-6 text-base leading-7 text-roast/70 lg:text-lg lg:leading-8",
			"We started with a 5 kg roaster behind the counter. Today we work directly with twelve farms and still cup every batch before it ships.",
		),
	]),
	h(
		"dl",
		"grid grid-cols-2 gap-3 lg:gap-5",
		[
			["12", "partner farms"],
			["3 days", "roast to door"],
			["4.9", "average rating"],
			["38k", "bags shipped"],
		].map(([value, label]) =>
			h("div", "rounded-3xl border border-roast/10 p-5 lg:p-6", [
				h("dt", "font-display text-3xl font-semibold text-roast lg:text-4xl", value),
				h("dd", "mt-2 text-sm text-roast/60", label),
			]),
		),
	),
]);
story.name = "Story";

const footer = h("footer", "flex flex-col gap-3 bg-roast px-5 py-10 text-sm text-cream/70 lg:flex-row lg:items-center lg:justify-between lg:px-16 lg:py-12", [
	h("p", "font-display text-xl font-semibold text-cream", "Acme Roasters"),
	h("p", "", "14 Market Lane · Open daily 7 am to 4 pm"),
	h("p", "", "© 2026 Acme Roasters"),
]);
footer.name = "Footer";

const bag = (origin: string, notes: string, price: string, color: string) =>
	h("article", "flex flex-col", [
		h("div", `flex aspect-[4/5] items-end justify-center rounded-3xl ${color} pb-6 lg:pb-10`, [
			h("div", "flex h-32 w-24 flex-col items-center justify-center rounded-t-2xl rounded-b-lg bg-cream text-center shadow-xl lg:h-48 lg:w-36", [
				h("p", "font-display text-sm font-semibold text-roast lg:text-lg", origin),
				h("p", "mt-1 text-[8px] font-semibold tracking-widest text-roast/50 uppercase lg:text-[10px]", "Acme Roasters"),
			]),
		]),
		h("div", "mt-3 flex items-start justify-between gap-2 text-sm lg:mt-4 lg:text-base", [
			h("div", "", [h("h3", "font-semibold text-roast", origin), h("p", "mt-1 text-sm text-roast/60", notes)]),
			h("p", "font-semibold text-roast", price),
		]),
	]);

const menu = h("div", "min-h-full bg-white font-sans", [
	{ ...nav, name: "Nav" },
	h("section", "px-5 pt-10 pb-16 lg:px-16 lg:pt-16 lg:pb-24", [
		h("div", "flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between", [
			h("h1", "font-display text-4xl font-semibold tracking-tight text-roast lg:text-6xl", "This week's roasts"),
			h(
				"div",
				"flex flex-wrap gap-2 text-sm font-medium",
				["All", "Filter", "Espresso", "Decaf"].map((label, index) =>
					h(
						"span",
						index === 0 ? "rounded-full bg-roast px-4 py-2 text-cream" : "rounded-full border border-roast/15 px-4 py-2 text-roast/70",
						label,
					),
				),
			),
		]),
		h("div", "mt-8 grid grid-cols-2 gap-x-4 gap-y-8 lg:mt-12 lg:grid-cols-3 lg:gap-x-6 lg:gap-y-12", [
			bag("Huila", "Red apple, caramel", "$18", "bg-[#e9d8c4]"),
			bag("Sidamo", "Jasmine, bergamot", "$21", "bg-[#d9e3d0]"),
			bag("Cerrado", "Cocoa, hazelnut", "$16", "bg-[#ecc9b5]"),
			bag("Kirinyaga", "Blackcurrant, lime", "$23", "bg-[#d5d9ea]"),
			bag("Antigua", "Brown sugar, orange", "$19", "bg-[#f1e2b8]"),
			bag("House decaf", "Milk chocolate, plum", "$17", "bg-[#e3d5e6]"),
		]),
	]),
]);

const line = (name: string, detail: string, price: string) =>
	h("div", "flex items-center gap-4 border-b border-roast/10 py-4", [
		h("div", "flex size-14 items-center justify-center rounded-2xl bg-[#e9d8c4] font-display text-sm font-semibold text-roast", name.slice(0, 2)),
		h("div", "flex-1", [h("p", "font-semibold text-roast", name), h("p", "mt-0.5 text-sm text-roast/60", detail)]),
		h("p", "font-semibold text-roast", price),
	]);

const checkout = h("div", "flex min-h-full flex-col bg-white px-5 pt-16 pb-8 font-sans", [
	h("div", "flex items-center justify-between", [
		h("p", "text-sm font-medium text-roast/60", "Back"),
		h("p", "font-semibold text-roast", "Checkout"),
		h("p", "text-sm font-medium text-roast/60", "Help"),
	]),
	h("div", "mt-8", [line("Huila", "500 g · Whole bean", "$18"), line("Sidamo", "250 g · Filter grind", "$21")]),
	h("div", "mt-6 rounded-3xl bg-cream p-5", [
		h("p", "text-xs font-semibold tracking-wide text-ember uppercase", "Delivery"),
		h("p", "mt-2 font-semibold text-roast", "Thursday, Dec 10"),
		h("p", "mt-1 text-sm text-roast/60", "14 Market Lane, Apt 3"),
	]),
	h(
		"dl",
		"mt-6 flex flex-col gap-3 text-sm",
		[
			["Subtotal", "$39"],
			["Delivery", "Free"],
			["Total", "$39"],
		].map(([label, value], index) =>
			h(
				"div",
				index === 2 ? "flex justify-between border-t border-roast/10 pt-3 text-base font-semibold text-roast" : "flex justify-between text-roast/70",
				[h("dt", "", label), h("dd", "", value)],
			),
		),
	),
	h("a", "mt-auto inline-flex h-14 items-center justify-center rounded-full bg-roast text-base font-semibold text-cream", "Pay $39", {
		attrs: { href: "#" },
	}),
]);

const roots: (Root & { page: string })[] = [
	{
		...h("div", "min-h-full bg-white font-sans", [nav, hero, pricing, story, footer]),
		id: "home",
		kind: "screen",
		name: "Home",
		page: "website",
		frame: { x: 0, y: 0, width: 1280, height: 2000 },
	},
	{ ...menu, id: "menu", kind: "screen", name: "Menu", page: "shop", frame: { x: 0, y: 0, width: 1280, height: 1640 } },
	{ ...checkout, id: "checkout", kind: "screen", name: "Checkout", page: "shop", frame: { x: 1910, y: 0, width: 390, height: 844 } },
];

const tokens: Record<string, string> = {
	"--color-roast": "#2b1d16",
	"--color-cream": "#f6efe6",
	"--color-ember": "#c8642f",
	"--font-display": '"Fraunces", serif',
	"--font-sans": '"Inter", sans-serif',
	"google:Fraunces": "opsz,wght@9..144,400..700",
	"google:Inter": "wght@400..700",
};

const escape = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

const toHtml = (spec: Spec): string => {
	const tag = spec.tag ?? "div";
	const attrs = Object.entries({ class: spec.class, ...spec.attrs })
		.filter(([, value]) => value !== undefined && value !== "")
		.map(([name, value]) => ` ${name}="${escape(String(value))}"`)
		.join("");
	return `<${tag}${attrs}>${escape(spec.text ?? "")}${(spec.children ?? []).map(toHtml).join("")}</${tag}>`;
};

export const preview = { width: roots[0].frame.width, html: toHtml(roots[0]) };

export function createDocument() {
	const doc = new Y.Doc();
	const nodes = doc.getMap<Y.Map<unknown>>("nodes");
	let next = 0;
	const insert = (spec: Spec, parent: string, id = `n${(next += 1)}`) => {
		const node = new Y.Map<unknown>();
		const children = new Y.Array<string>();
		nodes.set(id, node);
		node.set("tag", spec.tag ?? "div");
		node.set("class", spec.class ?? "");
		if (spec.text !== undefined) node.set("text", spec.text);
		node.set("attrs", spec.attrs ?? {});
		node.set("style", {});
		node.set("parent", parent);
		if (spec.name) node.set("name", spec.name);
		node.set("children", children);
		children.push((spec.children ?? []).map((child) => insert(child, id)));
		return id;
	};
	doc.transact(() => {
		doc.getMap("pages").set("website", { name: "Website", order: 0 });
		doc.getMap("pages").set("shop", { name: "Shop", order: 1 });
		for (const [name, value] of Object.entries(tokens)) doc.getMap("tokens").set(name, value);
		for (const root of roots) {
			insert(root, "", root.id);
			const node = nodes.get(root.id) as Y.Map<unknown>;
			node.set("kind", root.kind);
			node.set("frame", root.frame);
			node.set("page", root.page);
			doc.getArray<string>("root").push([root.id]);
		}
	});
	return doc;
}

export const started = Date.now() - 2 * 60 * 60 * 1000;

export const chat: Chat = {
	id: "acme-chat",
	title: "Make the hero more compact and add the plans below",
	created: started,
	updated: started + 49000,
	provider: "claude",
	model: "claude-opus-5-5",
	effort: "medium",
	agents: { count: 1, mode: "divide", explore: 0, focus: "style" },
	resume: {},
	turns: [
		{
			id: "turn-1",
			parts: [{ type: "text", text: "Make the hero more compact and add the plans below" }],
			runs: [
				{
					id: "run-1",
					label: "Claude Opus 5.5",
					slot: 0,
					live: "",
					liveThinking: "",
					running: false,
					started,
					ended: started + 49000,
					steps: [
						{ kind: "tool", id: "s1", name: "read_skill", text: "landing-page", at: started + 1200 },
						{ kind: "tool", id: "s2", name: "get_document", text: "", at: started + 2100 },
						{ kind: "tool", id: "s3", name: "edit_document", text: "3 changes", at: started + 21000 },
						{ kind: "tool", id: "s4", name: "edit_document", text: "1 changes", at: started + 38000 },
						{ kind: "tool", id: "s5", name: "view_frame", text: "", at: started + 44000 },
						{
							kind: "text",
							id: "s6",
							text: "I cut the hero to 560px and moved the CTA above the fold. Below it there are now three plans: Starter, Roastery and Wholesale, with the middle one highlighted.",
							at: started + 48500,
						},
					],
				},
			],
		},
	],
};

export const chatSummary = { id: chat.id, title: chat.title, updated: chat.updated };
