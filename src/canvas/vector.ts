const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const FITS: Record<string, string> = { contain: "meet", cover: "slice" };

const ALIGN = ["Min", "Mid", "Max"];

const SIDES: Record<string, number> = {
	"to top": 0,
	"to right": 90,
	"to bottom": 180,
	"to left": 270,
	"to top right": 45,
	"to bottom right": 135,
	"to bottom left": 225,
	"to top left": 315,
};

type Box = { x: number; y: number; width: number; height: number };
type Radii = [number, number, number, number];
type Shadow = { inset: boolean; x: number; y: number; blur: number; spread: number; rgba: [number, number, number, number] };

function split(value: string, separator = ",") {
	const parts: string[] = [];
	let depth = 0;
	let start = 0;
	for (let index = 0; index < value.length; index++) {
		if (value[index] === "(") depth++;
		if (value[index] === ")") depth--;
		if (value[index] !== separator || depth > 0) continue;
		parts.push(value.slice(start, index).trim());
		start = index + 1;
	}
	parts.push(value.slice(start).trim());
	return parts.filter(Boolean);
}

const round = (value: number) => Math.round(value * 100) / 100;

const COLOR = /(?:rgba?|hsla?|oklch|oklab|lch|lab|color)\([^)]*\)|#[0-9a-f]{3,8}\b|transparent/i;

const colors = new Map<string, [number, number, number, number]>();
let context: CanvasRenderingContext2D | null = null;

function rgba(color: string): [number, number, number, number] {
	if (!color || color === "transparent") return [0, 0, 0, 0];
	if (color.startsWith("rgb")) {
		const [r = 0, g = 0, b = 0, a = 1] = (color.match(/[\d.]+/g) ?? []).map(Number);
		return [r, g, b, a];
	}
	const cached = colors.get(color);
	if (cached) return cached;
	context ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
	if (!context) return [0, 0, 0, 1];
	const alpha = color.match(/\/\s*([\d.]+)(%?)\s*\)$/);
	context.clearRect(0, 0, 1, 1);
	context.fillStyle = "#000";
	context.fillStyle = color.replace(/\s*\/[^)]*\)$/, ")");
	context.fillRect(0, 0, 1, 1);
	const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
	const value: [number, number, number, number] = [r, g, b, alpha ? Number(alpha[1]) / (alpha[2] ? 100 : 1) : 1];
	colors.set(color, value);
	return value;
}

const transparent = (color: string) => rgba(color)[3] === 0;

const hex = ([r, g, b]: number[]) => `#${[r, g, b].map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;

function paint(attribute: string, color: string) {
	const value = rgba(color);
	return `${attribute}="${hex(value)}"${value[3] < 1 ? ` ${attribute}-opacity="${round(value[3])}"` : ""}`;
}

function shape({ x, y, width, height }: Box, radii: Radii, attributes: string) {
	const [tl, tr, br, bl] = radii;
	if (tl === tr && tr === br && br === bl)
		return `<rect x="${round(x)}" y="${round(y)}" width="${round(width)}" height="${round(height)}"${tl ? ` rx="${round(tl)}"` : ""} ${attributes}/>`;
	const [right, bottom] = [x + width, y + height];
	const d = [
		`M${round(x + tl)} ${round(y)}`,
		`H${round(right - tr)}`,
		tr ? `A${round(tr)} ${round(tr)} 0 0 1 ${round(right)} ${round(y + tr)}` : "",
		`V${round(bottom - br)}`,
		br ? `A${round(br)} ${round(br)} 0 0 1 ${round(right - br)} ${round(bottom)}` : "",
		`H${round(x + bl)}`,
		bl ? `A${round(bl)} ${round(bl)} 0 0 1 ${round(x)} ${round(bottom - bl)}` : "",
		`V${round(y + tl)}`,
		tl ? `A${round(tl)} ${round(tl)} 0 0 1 ${round(x + tl)} ${round(y)}` : "",
		"Z",
	];
	return `<path d="${d.filter(Boolean).join(" ")}" ${attributes}/>`;
}

function stops(parts: string[]) {
	return parts
		.map((stop, index) => {
			const color = stop.match(COLOR)?.[0] ?? stop.match(/^[a-z]+/i)?.[0] ?? "transparent";
			const offset = stop.replace(color, "").match(/([\d.]+)%/)?.[1];
			const value = rgba(color);
			const opacity = value[3] < 1 ? ` stop-opacity="${round(value[3])}"` : "";
			const position = offset ? Number(offset) / 100 : index / Math.max(1, parts.length - 1);
			return `<stop offset="${round(position)}" stop-color="${hex(value)}"${opacity}/>`;
		})
		.join("");
}

function gradient(value: string, { x, y, width, height }: Box, id: string) {
	const linear = value.match(/^linear-gradient\((.*)\)$/);
	if (linear) {
		const parts = split(linear[1]);
		const head = parts[0].replace(/\s*in [a-z]+( [a-z]+ hue)?$/, "");
		let angle = 180;
		if (/deg$/.test(head)) angle = parseFloat(head);
		if (head in SIDES) angle = SIDES[head];
		const radians = (angle * Math.PI) / 180;
		const [dx, dy] = [Math.sin(radians), -Math.cos(radians)];
		const length = Math.abs(width * dx) + Math.abs(height * dy) || 1;
		const [cx, cy] = [x + width / 2, y + height / 2];
		const [x1, y1, x2, y2] = [cx - (dx * length) / 2, cy - (dy * length) / 2, cx + (dx * length) / 2, cy + (dy * length) / 2];
		const rest = /deg$|^to |^in /.test(parts[0]) ? parts.slice(1) : parts;
		return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}">${stops(rest)}</linearGradient>`;
	}
	const radial = value.match(/^radial-gradient\((.*)\)$/);
	if (!radial) return null;
	const parts = split(radial[1]);
	const head = /^(circle|ellipse|closest|farthest|at )|\bat\b/.test(parts[0]) ? parts[0] : "";
	const at = head.match(/at ([\d.]+)% ([\d.]+)%/);
	const [cx, cy] = at ? [x + (width * Number(at[1])) / 100, y + (height * Number(at[2])) / 100] : [x + width / 2, y + height / 2];
	const r = Math.max(...[x, x + width].flatMap((px) => [y, y + height].map((py) => Math.hypot(px - cx, py - cy))));
	return `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${round(cx)}" cy="${round(cy)}" r="${round(r)}">${stops(head ? parts.slice(1) : parts)}</radialGradient>`;
}

function shadows(value: string): Shadow[] {
	if (!value || value === "none") return [];
	return split(value).flatMap((layer) => {
		const color = layer.match(COLOR)?.[0] ?? "rgb(0, 0, 0)";
		if (transparent(color)) return [];
		const [x = 0, y = 0, blur = 0, spread = 0] = (layer.replace(color, "").match(/-?[\d.]+px/g) ?? []).map(parseFloat);
		return [{ inset: layer.includes("inset"), x, y, blur, spread, rgba: rgba(color) }];
	});
}

function filter(id: string, box: Box, layers: Shadow[]) {
	const matrix = ([r, g, b, a]: Shadow["rgba"]) => `0 0 0 0 ${round(r / 255)} 0 0 0 0 ${round(g / 255)} 0 0 0 0 ${round(b / 255)} 0 0 0 ${a} 0`;
	const reach = Math.max(
		0,
		...layers.filter((layer) => !layer.inset).map((layer) => layer.blur + Math.abs(layer.spread) + Math.max(Math.abs(layer.x), Math.abs(layer.y))),
	);
	const steps = ['<feFlood flood-opacity="0" result="BackgroundImageFix"/>'];
	let previous = "BackgroundImageFix";
	const drops = layers.filter((layer) => !layer.inset).reverse();
	drops.forEach((layer, index) => {
		const result = `effect${index + 1}_dropShadow`;
		steps.push(
			'<feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha"/>',
			layer.spread
				? `<feMorphology radius="${Math.abs(layer.spread)}" operator="${layer.spread > 0 ? "dilate" : "erode"}" in="SourceAlpha" result="${result}"/>`
				: "",
			`<feOffset dx="${layer.x}" dy="${layer.y}"/>`,
			layer.blur ? `<feGaussianBlur stdDeviation="${round(layer.blur / 2)}"/>` : "",
			'<feComposite in2="hardAlpha" operator="out"/>',
			`<feColorMatrix type="matrix" values="${matrix(layer.rgba)}"/>`,
			`<feBlend mode="normal" in2="${previous}" result="${result}"/>`,
		);
		previous = result;
	});
	steps.push(`<feBlend mode="normal" in="SourceGraphic" in2="${previous}" result="shape"/>`);
	previous = "shape";
	layers
		.filter((layer) => layer.inset)
		.reverse()
		.forEach((layer, index) => {
			const result = `effect${drops.length + index + 1}_innerShadow`;
			steps.push(
				'<feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha"/>',
				`<feOffset dx="${layer.x}" dy="${layer.y}"/>`,
				layer.blur ? `<feGaussianBlur stdDeviation="${round(layer.blur / 2)}"/>` : "",
				'<feComposite in2="hardAlpha" operator="arithmetic" k2="-1" k3="1"/>',
				`<feColorMatrix type="matrix" values="${matrix(layer.rgba)}"/>`,
				`<feBlend mode="normal" in2="${previous}" result="${result}"/>`,
			);
			previous = result;
		});
	return `<filter id="${id}" x="${round(box.x - reach)}" y="${round(box.y - reach)}" width="${round(box.width + reach * 2)}" height="${round(box.height + reach * 2)}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">${steps.filter(Boolean).join("")}</filter>`;
}

function blurred(id: string, { x, y, width, height }: Box, deviation: number) {
	const reach = deviation * 3;
	return `<filter id="${id}" x="${round(x - reach)}" y="${round(y - reach)}" width="${round(width + reach * 2)}" height="${round(height + reach * 2)}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur stdDeviation="${round(deviation)}" result="effect1_foregroundBlur"/></filter>`;
}

export function toVector(target: HTMLElement, name: (element: Element) => string) {
	const view = target.ownerDocument.defaultView;
	if (!view) throw new Error("The frame is not rendered");
	const origin = target.getBoundingClientRect();
	const defs: string[] = [];
	let counter = 0;
	const next = (prefix: string) => `${prefix}${++counter}`;
	const family = (style: CSSStyleDeclaration) => {
		const names = split(style.fontFamily).map((value) => value.replace(/["']/g, ""));
		return escape(names.filter((value) => !/^(ui-|system-ui|-apple-system|BlinkMacSystemFont)/.test(value)).join(", ") || "sans-serif");
	};

	const text = (element: Element, style: CSSStyleDeclaration, fill: string) => {
		const lines: { text: string; x: number; y: number; node: Node }[] = [];
		const transform = (value: string) => {
			if (style.textTransform === "uppercase") return value.toUpperCase();
			if (style.textTransform === "lowercase") return value.toLowerCase();
			return value;
		};
		for (const child of element.childNodes) {
			if (child.nodeType !== 3 || !child.textContent?.trim()) continue;
			for (const word of child.textContent.matchAll(/\S+\s*/g)) {
				const range = element.ownerDocument.createRange();
				range.setStart(child, word.index);
				range.setEnd(child, word.index + word[0].trimEnd().length);
				const rect = range.getClientRects()[0];
				if (!rect) continue;
				const y = rect.bottom - rect.height * 0.21 - origin.top;
				const line = lines.at(-1);
				if (line && line.node === child && Math.abs(line.y - y) < 2) line.text += word[0].replace(/\s+/g, " ");
				else lines.push({ text: word[0].replace(/\s+/g, " "), x: rect.left - origin.left, y, node: child });
			}
		}
		if (lines.length === 0) return "";
		const spacing = style.letterSpacing === "normal" ? "" : ` letter-spacing="${style.letterSpacing}"`;
		const decorations = ["underline", "line-through"].filter((line) => style.textDecorationLine.includes(line));
		const decoration = decorations.length ? ` text-decoration="${decorations.join(" ")}"` : "";
		const spans = lines.map((line) => `<tspan x="${round(line.x)}" y="${round(line.y)}">${escape(transform(line.text.trimEnd()))}</tspan>`);
		return `<text xml:space="preserve" ${fill} font-family="${family(style)}" font-size="${style.fontSize}" font-weight="${style.fontWeight}"${style.fontStyle === "italic" ? ` font-style="italic"` : ""}${spacing}${decoration}>${spans.join("")}</text>`;
	};

	const walk = (element: Element): string => {
		const style = view.getComputedStyle(element);
		if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return "";
		const inline = (element as HTMLElement).style;
		const saved = inline.cssText;
		const moves: string[] = [];
		const [ox, oy] = style.transformOrigin.split(" ").map(parseFloat);
		if (style.translate !== "none") {
			const [tx = 0, ty = 0] = style.translate.split(" ").map(parseFloat);
			moves.push(`translate(${round(tx)} ${round(ty)})`);
		}
		if (style.rotate !== "none") moves.push(`rotate(${parseFloat(style.rotate.split(" ").at(-1) ?? "0")})`);
		if (style.scale !== "none") {
			const [sx, sy = sx] = style.scale.split(" ").map(Number);
			moves.push(`scale(${sx} ${sy})`);
		}
		if (style.transform !== "none") {
			const { a, b, c, d, e, f } = new view.DOMMatrix(style.transform);
			moves.push(`matrix(${[a, b, c, d, e, f].map(round).join(" ")})`);
		}
		const effects = [...style.filter.matchAll(/([a-z-]+)\(((?:[^()]|\([^()]*\))*)\)/g)];
		const blur = effects.filter(([, kind]) => kind === "blur").reduce((total, [, , value]) => total + (parseFloat(value) || 0), 0);
		const drops = effects.filter(([, kind]) => kind === "drop-shadow").flatMap(([, , value]) => shadows(value));
		const mask = style.maskImage || style.getPropertyValue("-webkit-mask-image");
		if (moves.length > 0) for (const property of ["translate", "rotate", "scale", "transform"]) inline.setProperty(property, "none", "important");
		const rect = element.getBoundingClientRect();
		const box: Box = { x: rect.left - origin.left, y: rect.top - origin.top, width: rect.width, height: rect.height };
		const { x, y, width, height } = box;
		const corners = [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius].map(
			(value) => parseFloat(value) || 0,
		);
		const scale = Math.min(
			1,
			width / (corners[0] + corners[1] || 1),
			width / (corners[3] + corners[2] || 1),
			height / (corners[0] + corners[3] || 1),
			height / (corners[1] + corners[2] || 1),
		);
		const radii = corners.map((value) => value * scale) as Radii;
		const tag = element.tagName.toLowerCase();
		const out: string[] = [];
		const finish = (body: string) => {
			if (moves.length > 0) inline.cssText = saved;
			if (!body) return "";
			let content = body;
			if (drops.length > 0) {
				const id = next("f");
				defs.push(filter(id, box, drops));
				content = `<g filter="url(#${id})">${content}</g>`;
			}
			if (mask && mask !== "none") {
				const id = next("g");
				const definition = gradient(split(mask)[0], box, id);
				if (definition) {
					const masked = next("m");
					defs.push(
						definition.replace(/stop-color="#[0-9a-f]+"/g, 'stop-color="#ffffff"'),
						`<mask id="${masked}" maskUnits="userSpaceOnUse" x="${round(x)}" y="${round(y)}" width="${round(width)}" height="${round(height)}">${shape(box, [0, 0, 0, 0], `fill="url(#${id})"`)}</mask>`,
					);
					content = `<g mask="url(#${masked})">${content}</g>`;
				}
			}
			if (blur > 0) {
				const id = next("f");
				defs.push(blurred(id, box, blur));
				content = `<g filter="url(#${id})">${content}</g>`;
			}
			const opacity = Number(style.opacity) < 1 ? ` opacity="${style.opacity}"` : "";
			const transform =
				moves.length > 0
					? ` transform="translate(${round(x + ox)} ${round(y + oy)}) ${moves.join(" ")} translate(${round(-x - ox)} ${round(-y - oy)})"`
					: "";
			return `<g id="${escape(name(element))}"${opacity}${transform}>${content}</g>`;
		};

		if (tag === "svg") {
			const copy = element.cloneNode(true) as SVGSVGElement;
			copy.setAttribute("x", String(round(x)));
			copy.setAttribute("y", String(round(y)));
			copy.setAttribute("width", String(round(width)));
			copy.setAttribute("height", String(round(height)));
			const originals = [element, ...element.querySelectorAll("*")];
			[copy, ...copy.querySelectorAll("*")].forEach((node, index) => {
				const computed = view.getComputedStyle(originals[index]);
				for (const attribute of ["fill", "stroke"] as const) {
					const value = computed.getPropertyValue(attribute);
					if (value === "none" || value.startsWith("url")) node.setAttribute(attribute, value);
					else if (value) {
						const color = rgba(value);
						node.setAttribute(attribute, hex(color));
						if (color[3] < 1) node.setAttribute(`${attribute}-opacity`, String(round(color[3])));
					}
				}
				if (computed.stroke !== "none") node.setAttribute("stroke-width", String(parseFloat(computed.strokeWidth) || 1));
				node.removeAttribute("class");
				node.removeAttribute("style");
			});
			return finish(copy.outerHTML);
		}

		const clipText = style.backgroundClip === "text" || style.getPropertyValue("-webkit-background-clip") === "text";
		let textFill = paint("fill", style.color);
		if (width > 0 && height > 0) {
			const fills: string[] = [];
			if (!transparent(style.backgroundColor) && !clipText) fills.push(style.backgroundColor);
			for (const layer of style.backgroundImage === "none" ? [] : split(style.backgroundImage).reverse()) {
				const url = layer.match(/url\("?([^")]+)"?\)/)?.[1];
				if (url && !clipText) {
					const clip = next("c");
					defs.push(`<clipPath id="${clip}">${shape(box, radii, 'fill="#000"')}</clipPath>`);
					fills.push(
						`<image href="${escape(url)}" x="${round(x)}" y="${round(y)}" width="${round(width)}" height="${round(height)}" preserveAspectRatio="xMidYMid ${style.backgroundSize === "contain" ? "meet" : "slice"}" clip-path="url(#${clip})"/>`,
					);
					continue;
				}
				const id = next("g");
				const definition = gradient(layer, box, id);
				if (!definition) continue;
				defs.push(definition);
				if (clipText) textFill = `fill="url(#${id})"`;
				else fills.push(`url(#${id})`);
			}
			const solid = fills.some((fill) => !fill.startsWith("<image"));
			const casts = shadows(style.boxShadow);
			const spread = casts.filter((layer) => !layer.inset && (layer.spread !== 0 || !solid));
			const layers = casts.filter((layer) => !spread.includes(layer));
			for (const layer of [...spread].reverse()) {
				const grown = {
					x: x + layer.x - layer.spread,
					y: y + layer.y - layer.spread,
					width: width + layer.spread * 2,
					height: height + layer.spread * 2,
				};
				if (grown.width <= 0 || grown.height <= 0) continue;
				const id = layer.blur ? next("f") : "";
				if (id) defs.push(blurred(id, grown, layer.blur / 2));
				const [r, g, b, a] = layer.rgba;
				const corners = radii.map((value) => (value > 0 ? Math.max(0, value + layer.spread) : 0)) as Radii;
				out.push(shape(grown, corners, `${id ? `filter="url(#${id})" ` : ""}${paint("fill", `rgba(${r}, ${g}, ${b}, ${a})`)}`));
			}
			let shadowed = false;
			for (const fill of fills) {
				if (fill.startsWith("<image")) {
					out.push(fill);
					continue;
				}
				const effect = layers.length > 0 && !shadowed ? next("f") : "";
				if (effect) {
					defs.push(filter(effect, box, layers));
					shadowed = true;
				}
				out.push(shape(box, radii, `${effect ? `filter="url(#${effect})" ` : ""}${fill.startsWith("url") ? `fill="${fill}"` : paint("fill", fill)}`));
			}
			if (layers.length > 0 && !shadowed) {
				const effect = next("f");
				defs.push(filter(effect, box, layers));
				out.push(shape(box, radii, `filter="url(#${effect})" fill="#fff" fill-opacity="0.002"`));
			}
			if (tag === "img") {
				const image = element as HTMLImageElement;
				const clip = radii.some(Boolean) ? next("c") : "";
				if (clip) defs.push(`<clipPath id="${clip}">${shape(box, radii, 'fill="#000"')}</clipPath>`);
				const [px, py] = style.objectPosition.split(" ").map((value) => ALIGN[Math.round(parseFloat(value) / 50)] ?? "Mid");
				const fit = style.objectFit in FITS ? `x${px}Y${py} ${FITS[style.objectFit]}` : "none";
				if (image.currentSrc)
					out.push(
						`<image href="${escape(image.currentSrc)}" x="${round(x)}" y="${round(y)}" width="${round(width)}" height="${round(height)}" preserveAspectRatio="${fit}"${clip ? ` clip-path="url(#${clip})"` : ""}/>`,
					);
			}
			const sides = (["top", "right", "bottom", "left"] as const).map((side) => ({
				width: parseFloat(style.getPropertyValue(`border-${side}-width`)) || 0,
				color: style.getPropertyValue(`border-${side}-color`),
				visible: style.getPropertyValue(`border-${side}-style`) !== "none",
			}));
			const shown = sides.map((side) => side.visible && side.width > 0 && !transparent(side.color));
			if (shown.every(Boolean) && sides.every((side) => side.width === sides[0].width && side.color === sides[0].color)) {
				const inset = sides[0].width / 2;
				out.push(
					shape(
						{ x: x + inset, y: y + inset, width: width - sides[0].width, height: height - sides[0].width },
						radii.map((value) => Math.max(0, value - inset)) as Radii,
						`fill="none" ${paint("stroke", sides[0].color)} stroke-width="${sides[0].width}"`,
					),
				);
			} else if (shown.some(Boolean)) {
				const [top, right, bottom, left] = sides;
				const clip = radii.some(Boolean) ? next("c") : "";
				if (clip) defs.push(`<clipPath id="${clip}">${shape(box, radii, 'fill="#000"')}</clipPath>`);
				const edges = [
					shown[0] ? shape({ x, y, width, height: top.width }, [0, 0, 0, 0], paint("fill", top.color)) : "",
					shown[2] ? shape({ x, y: y + height - bottom.width, width, height: bottom.width }, [0, 0, 0, 0], paint("fill", bottom.color)) : "",
					shown[3] ? shape({ x, y, width: left.width, height }, [0, 0, 0, 0], paint("fill", left.color)) : "",
					shown[1] ? shape({ x: x + width - right.width, y, width: right.width, height }, [0, 0, 0, 0], paint("fill", right.color)) : "",
				].join("");
				out.push(clip ? `<g clip-path="url(#${clip})">${edges}</g>` : edges);
			}
			if (tag === "input" || tag === "textarea") {
				const field = element as HTMLInputElement;
				const value = field.value || field.placeholder;
				if (value && !["checkbox", "radio", "range", "color", "file"].includes(field.type)) {
					const color = field.value ? style.color : view.getComputedStyle(field, "::placeholder").color;
					const size = parseFloat(style.fontSize);
					const baseline = tag === "textarea" ? y + parseFloat(style.paddingTop) + size : y + height / 2 + size * 0.35;
					out.push(
						`<text ${paint("fill", color)} font-family="${family(style)}" font-size="${style.fontSize}" font-weight="${style.fontWeight}"><tspan x="${round(x + parseFloat(style.paddingLeft))}" y="${round(baseline)}">${escape(value)}</tspan></text>`,
					);
				}
			}
		}

		out.push(text(element, style, textFill));
		const children = [...element.children].map(walk).join("");
		if (children) {
			const clipped = style.overflowX !== "visible" || style.overflowY !== "visible";
			if (clipped && width > 0 && height > 0) {
				const clip = next("c");
				defs.push(`<clipPath id="${clip}">${shape(box, radii, 'fill="#000"')}</clipPath>`);
				out.push(`<g clip-path="url(#${clip})">${children}</g>`);
			} else out.push(children);
		}
		return finish(out.join(""));
	};

	const body = walk(target);
	const width = round(origin.width);
	const height = round(origin.height);
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">${defs.length ? `<defs>${defs.join("")}</defs>` : ""}${body}</svg>`;
}
