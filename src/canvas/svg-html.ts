import type { NodeInput } from "@/lib/api";

type Box = { x: number; y: number; width: number; height: number };

const SKIPPED = new Set([
	"defs",
	"clipPath",
	"mask",
	"pattern",
	"linearGradient",
	"radialGradient",
	"filter",
	"style",
	"title",
	"desc",
	"metadata",
	"symbol",
	"marker",
]);
const CONTAINERS = new Set(["g", "a", "svg", "switch"]);
const HTML_SHAPES = new Set(["rect", "circle", "ellipse", "image", "text"]);
const INHERITED: Record<string, string> = {
	fill: "",
	"fill-opacity": "1",
	"fill-rule": "nonzero",
	stroke: "none",
	"stroke-width": "1",
	"stroke-opacity": "1",
	"stroke-linecap": "butt",
	"stroke-linejoin": "miter",
	"stroke-dasharray": "none",
};

const round = (value: number) => Math.round(value * 100) / 100;
const px = (value: number) => `${round(value)}px`;

function hex(color: string, alpha = 1) {
	const match = color.match(/rgba?\(([^)]+)\)/);
	if (!match) return null;
	const [r, g, b, a = "1"] = match[1].split(/[\s,/]+/).filter(Boolean);
	const opacity = Math.max(0, Math.min(1, Number(a) * alpha));
	if (opacity === 0) return null;
	const base = [r, g, b].map((channel) => Math.round(Number(channel)).toString(16).padStart(2, "0")).join("");
	return opacity >= 1
		? `#${base}`
		: `#${base}${Math.round(opacity * 255)
				.toString(16)
				.padStart(2, "0")}`;
}

function reference(value: string) {
	return value.match(/url\(\s*["']?#([^"')\s]+)/)?.[1] ?? null;
}

export function toNode(element: Element): NodeInput | null {
	const tag = element.tagName;
	if (/^(script|foreignobject)$/i.test(tag)) return null;
	const attrs: Record<string, string> = {};
	for (const attribute of element.attributes) {
		const key = attribute.name === "xlink:href" ? "href" : attribute.name;
		if (key === "class" || key.startsWith("xmlns") || key.toLowerCase().startsWith("on") || /^\s*javascript:/i.test(attribute.value)) continue;
		attrs[key] = attribute.value;
	}
	const children = [...element.children].flatMap((child) => toNode(child) ?? []);
	const text = [...element.childNodes]
		.filter((child) => child.nodeType === Node.TEXT_NODE || child.nodeType === Node.CDATA_SECTION_NODE)
		.map((child) => child.textContent ?? "")
		.join("")
		.trim();
	return { tag, class: element.getAttribute("class") ?? "", attrs, children, ...(text ? { text } : {}) };
}

function shadows(filter: Element | null, drop = false) {
	if (!filter) return null;
	const list: string[] = [];
	let dx = 0;
	let dy = 0;
	let blur = 0;
	let spread = 0;
	let inset = false;
	for (const primitive of filter.children) {
		const number = (name: string) => parseFloat(primitive.getAttribute(name) ?? "0") || 0;
		if (primitive.tagName === "feOffset") [dx, dy] = [number("dx"), number("dy")];
		if (primitive.tagName === "feGaussianBlur") blur = number("stdDeviation") * 2;
		if (primitive.tagName === "feMorphology") spread = number("radius") * (primitive.getAttribute("operator") === "erode" ? -1 : 1);
		if (primitive.tagName === "feComposite" && primitive.getAttribute("operator") === "arithmetic") inset = true;
		if (primitive.tagName !== "feColorMatrix" || primitive.getAttribute("in") === "SourceAlpha") continue;
		const values = (primitive.getAttribute("values") ?? "")
			.trim()
			.split(/[\s,]+/)
			.map(Number);
		if (values.length !== 20) continue;
		const color = `rgba(${Math.round(values[4] * 255)}, ${Math.round(values[9] * 255)}, ${Math.round(values[14] * 255)}, ${round(values[18])})`;
		if (drop && !inset) list.push(`drop-shadow(${dx}px ${dy}px ${blur / 2}px ${color})`);
		if (!drop) list.push(`${inset ? "inset " : ""}${dx}px ${dy}px ${blur}px ${spread}px ${color}`);
		[dx, dy, blur, spread, inset] = [0, 0, 0, 0, false];
	}
	return list.length > 0 ? list.join(drop ? " " : ", ") : null;
}

export function svgToHtml(svg: SVGSVGElement): NodeInput {
	const base = svg.getBoundingClientRect();
	const byId = (id: string) => svg.querySelector(`[id="${CSS.escape(id)}"]`);

	const boxOf = (element: Element): Box => {
		const rect = element.getBoundingClientRect();
		return { x: rect.left - base.left, y: rect.top - base.top, width: rect.width, height: rect.height };
	};
	const place = (box: Box, parent: Box) => `absolute left-[${px(box.x - parent.x)}] top-[${px(box.y - parent.y)}] w-[${px(box.width)}] h-[${px(box.height)}]`;
	const rotated = (element: SVGGraphicsElement) => {
		const matrix = element.getScreenCTM();
		return !!matrix && (Math.abs(matrix.b) > 1e-3 || Math.abs(matrix.c) > 1e-3);
	};
	const scaleOf = (element: SVGGraphicsElement) => Math.abs(element.getScreenCTM()?.a ?? 1);

	const references = (element: Element, found = new Set<string>()) => {
		const add = (id: string) => {
			const target = byId(id);
			if (!target || found.has(id)) return;
			found.add(id);
			references(target, found);
		};
		for (const node of [element, ...element.querySelectorAll("*")])
			for (const attribute of node.attributes) {
				for (const match of attribute.value.matchAll(/url\(\s*["']?#([^"')\s]+)/g)) add(match[1]);
				if ((attribute.name === "href" || attribute.name === "xlink:href") && attribute.value.startsWith("#")) add(attribute.value.slice(1));
			}
		return found;
	};

	const fragment = (element: SVGGraphicsElement, parent: Box): NodeInput | null => {
		const box = boxOf(element);
		if (box.width === 0 && box.height === 0) return null;
		const screen = element.getScreenCTM();
		if (!screen) return null;
		const matrix = new DOMMatrix([screen.a, screen.b, screen.c, screen.d, screen.e - base.left, screen.f - base.top]);
		const clone = element.cloneNode(true) as SVGGraphicsElement;
		clone.removeAttribute("transform");
		const style = getComputedStyle(element);
		for (const [name, fallback] of Object.entries(INHERITED)) {
			const value = style.getPropertyValue(name).replace(/url\("?(#[^")]+)"?\)/, "url($1)");
			if (value && value !== fallback && value !== `${fallback}px` && !clone.hasAttribute(name)) clone.setAttribute(name, value);
		}
		const width = Math.max(box.width, 1);
		const height = Math.max(box.height, 1);
		const node = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		node.setAttribute("viewBox", `${round(box.x)} ${round(box.y)} ${round(width)} ${round(height)}`);
		node.setAttribute("fill", "none");
		node.setAttribute("overflow", "visible");
		const ids = references(element);
		if (ids.size > 0) {
			const defs = document.createElementNS(node.namespaceURI, "defs");
			for (const id of ids) defs.append(byId(id)?.cloneNode(true) as Node);
			node.append(defs);
		}
		const group = document.createElementNS(node.namespaceURI, "g");
		if (!matrix.isIdentity) group.setAttribute("transform", `matrix(${[matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f].map(round).join(" ")})`);
		group.append(clone);
		node.append(group);
		const result = toNode(node);
		if (result) result.class = place({ ...box, width, height }, parent);
		return result;
	};

	const background = (element: SVGGraphicsElement, fill: string, box: Box): Pick<NodeInput, "class" | "style"> | "image" | null => {
		const style = getComputedStyle(element);
		const color = hex(fill, parseFloat(style.fillOpacity || "1"));
		if (color) return { class: `bg-[${color}]` };
		const id = reference(fill);
		const target = id ? byId(id) : null;
		if (!target) return { class: "" };
		if (target.tagName === "pattern") return "image";
		const gradient = target as SVGGradientElement;
		let stops = [...gradient.querySelectorAll("stop")];
		const inherited = gradient.getAttribute("href") ?? gradient.getAttribute("xlink:href");
		if (stops.length === 0 && inherited?.startsWith("#")) stops = [...(byId(inherited.slice(1))?.querySelectorAll("stop") ?? [])];
		const colorOf = (stop: Element) => {
			const value = stop.getAttribute("stop-color") ?? getComputedStyle(stop).stopColor ?? "black";
			const opacity = parseFloat(stop.getAttribute("stop-opacity") ?? "1");
			return opacity < 1 ? `color-mix(in srgb, ${value} ${round(opacity * 100)}%, transparent)` : value;
		};
		const offsetOf = (stop: Element) => {
			const value = stop.getAttribute("offset") ?? "0";
			return value.endsWith("%") ? parseFloat(value) / 100 : parseFloat(value);
		};
		if (target.tagName === "radialGradient")
			return {
				style: {
					backgroundImage: `radial-gradient(ellipse at center, ${stops.map((stop) => `${colorOf(stop)} ${round(offsetOf(stop) * 100)}%`).join(", ")})`,
				},
			};
		const bbox = element.getBBox();
		const user = target.getAttribute("gradientUnits") === "userSpaceOnUse";
		const number = (name: string, fallback: number) => {
			const value = target.getAttribute(name);
			if (value === null) return fallback;
			return value.endsWith("%") ? parseFloat(value) / 100 : parseFloat(value);
		};
		const transform = (target as SVGGradientElement).gradientTransform.baseVal.consolidate()?.matrix;
		const screen = element.getScreenCTM();
		const point = (x: number, y: number) => {
			let local = user ? new DOMPoint(x, y) : new DOMPoint(bbox.x + x * bbox.width, bbox.y + y * bbox.height);
			if (transform) local = local.matrixTransform(transform);
			const moved = screen ? local.matrixTransform(screen) : local;
			return { x: moved.x - base.left - box.x - box.width / 2, y: moved.y - base.top - box.y - box.height / 2 };
		};
		const start = point(number("x1", 0), number("y1", 0));
		const end = point(number("x2", 1), number("y2", 0));
		const angle = Math.atan2(end.x - start.x, -(end.y - start.y));
		const direction = { x: Math.sin(angle), y: -Math.cos(angle) };
		const length = Math.abs(box.width * direction.x) + Math.abs(box.height * direction.y) || 1;
		const position = (offset: number) => {
			const x = start.x + (end.x - start.x) * offset;
			const y = start.y + (end.y - start.y) * offset;
			return round(((x * direction.x + y * direction.y) / length + 0.5) * 100);
		};
		const list = stops.map((stop) => `${colorOf(stop)} ${position(offsetOf(stop))}%`).join(", ");
		return { style: { backgroundImage: `linear-gradient(${round((angle * 180) / Math.PI)}deg, ${list})` } };
	};

	const patternImage = (fill: string) => {
		const pattern = byId(reference(fill) ?? "");
		let image = pattern?.querySelector("image");
		const use = pattern?.querySelector("use");
		const linked = use?.getAttribute("href") ?? use?.getAttribute("xlink:href");
		if (!image && linked?.startsWith("#")) image = byId(linked.slice(1)) as SVGImageElement | null;
		return image?.getAttribute("href") ?? image?.getAttribute("xlink:href") ?? null;
	};

	const textNodes = (element: SVGTextElement, parent: Box): NodeInput[] => {
		const spans = [...element.querySelectorAll("tspan")].filter((span) => span.textContent?.trim() && span.querySelector("tspan") === null);
		const items: Element[] = spans.length > 0 ? spans : [element];
		const own = boxOf(element);
		const wrap = items.length > 1;
		const nodes = items.map((item): NodeInput => {
			const style = getComputedStyle(item);
			const box = boxOf(item);
			const color = hex(style.fill, parseFloat(style.fillOpacity || "1"));
			const spacing =
				style.letterSpacing && style.letterSpacing !== "normal" && parseFloat(style.letterSpacing) !== 0 ? ` tracking-[${style.letterSpacing}]` : "";
			return {
				tag: wrap ? "span" : "p",
				class: `${place(box, wrap ? own : parent)} whitespace-pre text-[${px(parseFloat(style.fontSize))}] leading-[${px(box.height)}] font-[${style.fontWeight}]${style.fontStyle === "italic" ? " italic" : ""}${color ? ` text-[${color}]` : ""}${spacing}`,
				style: { fontFamily: style.fontFamily },
				text: item.textContent ?? "",
			};
		});
		return wrap ? [{ tag: "p", class: place(own, parent), children: nodes }] : nodes;
	};

	const visit = (element: SVGGraphicsElement, parent: Box, shadow: string | null): NodeInput[] => {
		const tag = element.tagName;
		if (SKIPPED.has(tag)) return [];
		const style = getComputedStyle(element);
		if (style.display === "none" || style.visibility === "hidden") return [];
		const opacity = parseFloat(element.getAttribute("opacity") ?? "1");
		const fade = opacity < 1 ? ` opacity-[${round(opacity)}]` : "";

		if (CONTAINERS.has(tag)) {
			const children = [...element.children].filter(
				(child): child is SVGGraphicsElement => !SKIPPED.has(child.tagName) && child instanceof SVGGraphicsElement,
			);
			const vector = !element.querySelector("text, image, rect, circle, ellipse");
			const mask = element.getAttribute("mask");
			if (vector || mask || (rotated(element) && element.querySelector("text"))) return [fragment(element, parent) ?? []].flat();
			const filter = byId(reference(element.getAttribute("filter") ?? "") ?? "");
			const clip = byId(reference(element.getAttribute("clip-path") ?? "") ?? "");
			const clipRect = clip?.children.length === 1 && clip.firstElementChild?.tagName === "rect" ? (clip.firstElementChild as SVGRectElement) : null;
			if (clip && !clipRect) return [fragment(element, parent) ?? []].flat();
			if (!clipRect && !fade && (!filter || children.length === 1))
				return children.flatMap((child) => visit(child, parent, filter ? shadows(filter) : shadow));
			let box = boxOf(element);
			let radius = "";
			if (clipRect) {
				const own = clipRect.transform.baseVal.consolidate()?.matrix ?? new DOMMatrix();
				const screen = element.getScreenCTM();
				const matrix = screen ? new DOMMatrix([screen.a, screen.b, screen.c, screen.d, screen.e, screen.f]).multiply(own) : own;
				const length = (name: "x" | "y" | "width" | "height") => clipRect[name].baseVal.value;
				const corners = [new DOMPoint(length("x"), length("y")), new DOMPoint(length("x") + length("width"), length("y") + length("height"))].map(
					(corner) => corner.matrixTransform(matrix),
				);
				box = {
					x: Math.min(corners[0].x, corners[1].x) - base.left,
					y: Math.min(corners[0].y, corners[1].y) - base.top,
					width: Math.abs(corners[1].x - corners[0].x),
					height: Math.abs(corners[1].y - corners[0].y),
				};
				const rx = clipRect.rx.baseVal.value || clipRect.ry.baseVal.value;
				if (rx > 0) radius = ` rounded-[${px(rx * Math.abs(matrix.a))}]`;
			}
			const drop = filter && children.length > 1 ? shadows(filter, true) : null;
			const nodes = children.flatMap((child) => visit(child, box, filter && children.length === 1 ? shadows(filter) : null));
			const full = `absolute left-[0px] top-[0px] w-[${px(box.width)}] h-[${px(box.height)}]`;
			const first = nodes[0];
			let fill = "";
			let style: Record<string, string> = drop ? { filter: drop } : {};
			if (clipRect && first?.tag === "div" && !first.children && first.class?.startsWith(full)) {
				fill = (first.class.slice(full.length).replace(/ rounded-\[[^\]]+\]| rounded-full/, "") ?? "").trimEnd();
				style = { ...style, ...first.style };
				nodes.shift();
			}
			return [
				{
					tag: "div",
					class: `${place(box, parent)}${clipRect ? " overflow-hidden" : ""}${radius}${fill}${fade}`,
					...(Object.keys(style).length > 0 ? { style } : {}),
					children: nodes,
				},
			];
		}

		if (!HTML_SHAPES.has(tag) || rotated(element)) return [fragment(element, parent) ?? []].flat();
		if (tag === "text") return textNodes(element as SVGTextElement, parent);

		let box = boxOf(element);
		if (box.width === 0 || box.height === 0) return [];
		const scale = scaleOf(element);
		if (tag === "image") {
			const fit = element.getAttribute("preserveAspectRatio") ?? "";
			let objectFit = "object-contain";
			if (fit.includes("slice")) objectFit = "object-cover";
			if (fit === "none") objectFit = "object-fill";
			const src = element.getAttribute("href") ?? element.getAttribute("xlink:href") ?? "";
			return [{ tag: "img", class: `${place(box, parent)} ${objectFit}${fade}`, attrs: { src, alt: "" } }];
		}

		const fill = style.fill;
		let radius = "";
		if (tag === "rect") {
			const rect = element as SVGRectElement;
			const rx = rect.rx.baseVal.value || rect.ry.baseVal.value;
			if (rx > 0) radius = ` rounded-[${px(Math.min(rx * scale, box.width / 2, box.height / 2))}]`;
		} else radius = " rounded-full";

		const stroke = hex(style.stroke, parseFloat(style.strokeOpacity || "1"));
		const strokeWidth = stroke ? parseFloat(style.strokeWidth || "1") * scale : 0;
		if (stroke) box = { x: box.x - strokeWidth / 2, y: box.y - strokeWidth / 2, width: box.width + strokeWidth, height: box.height + strokeWidth };
		const border = stroke ? ` border-[${px(strokeWidth)}] border-[${stroke}]` : "";
		const extra = { ...(shadow ? { boxShadow: shadow } : {}) };
		const paint = background(element, fill, box);

		if (paint === "image") {
			const src = patternImage(fill);
			if (!src) return [fragment(element, parent) ?? []].flat();
			return [
				{
					tag: "img",
					class: `${place(box, parent)} object-cover${radius}${border}${fade}`,
					attrs: { src, alt: "" },
					...(shadow ? { style: extra } : {}),
				},
			];
		}
		if (!paint) return [fragment(element, parent) ?? []].flat();
		const styles = { ...paint.style, ...extra };
		return [
			{
				tag: "div",
				class: `${place(box, parent)}${paint.class ? ` ${paint.class}` : ""}${radius}${border}${fade}`,
				...(Object.keys(styles).length > 0 ? { style: styles } : {}),
			},
		];
	};

	const root = { x: 0, y: 0, width: base.width, height: base.height };
	const children = [...svg.children].filter((child): child is SVGGraphicsElement => child instanceof SVGGraphicsElement);
	return {
		tag: "div",
		class: `relative h-[${px(base.height)}] w-[${px(base.width)}] overflow-hidden`,
		children: children.flatMap((child) => visit(child, root, null)),
	};
}
