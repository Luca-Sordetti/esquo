(() => {
	if (window.top !== window || window.__uiDesigner) return;

	const SKIPPED = new Set([
		"SCRIPT",
		"STYLE",
		"LINK",
		"META",
		"NOSCRIPT",
		"TEMPLATE",
		"IFRAME",
		"OBJECT",
		"EMBED",
		"HEAD",
		"TITLE",
		"BASE",
		"SOURCE",
		"TRACK",
		"PARAM",
		"MAP",
		"AREA",
	]);
	const INLINE = new Set([
		"SPAN",
		"A",
		"B",
		"STRONG",
		"EM",
		"I",
		"SMALL",
		"LABEL",
		"CODE",
		"ABBR",
		"SUP",
		"SUB",
		"TIME",
		"MARK",
		"S",
		"U",
		"Q",
		"CITE",
		"KBD",
		"SAMP",
		"VAR",
		"BDI",
		"BDO",
		"DATA",
		"DEL",
		"INS",
		"FONT",
	]);
	const REPLACED = new Set(["IMG", "SVG", "VIDEO", "CANVAS"]);
	const FIELDS = new Set(["BUTTON", "INPUT", "SELECT", "TEXTAREA"]);
	const OWN_TEXT_STYLE = new Set([
		"EM",
		"I",
		"CITE",
		"VAR",
		"DFN",
		"ADDRESS",
		"B",
		"STRONG",
		"SMALL",
		"CODE",
		"KBD",
		"PRE",
		"SAMP",
		"SUB",
		"SUP",
		"BUTTON",
		"INPUT",
		"SELECT",
		"TEXTAREA",
		"TH",
	]);
	const DEFAULT_DISPLAY = {
		LI: "list-item",
		TABLE: "table",
		TR: "table-row",
		TD: "table-cell",
		TH: "table-cell",
		THEAD: "table-header-group",
		TBODY: "table-row-group",
		TFOOT: "table-footer-group",
		CAPTION: "table-caption",
	};
	const DISPLAY = {
		block: "block",
		inline: "inline",
		"inline-block": "inline-block",
		flex: "flex",
		"inline-flex": "inline-flex",
		grid: "grid",
		"inline-grid": "inline-grid",
		"flow-root": "flow-root",
		"list-item": "list-item",
		table: "table",
		"table-row": "table-row",
		"table-cell": "table-cell",
		"table-row-group": "table-row-group",
		"table-header-group": "table-header-group",
		"table-footer-group": "table-footer-group",
		"table-caption": "table-caption",
	};
	const JUSTIFY = {
		center: "justify-center",
		"flex-end": "justify-end",
		end: "justify-end",
		right: "justify-end",
		"space-between": "justify-between",
		"space-around": "justify-around",
		"space-evenly": "justify-evenly",
	};
	const ALIGN = {
		center: "items-center",
		"flex-start": "items-start",
		start: "items-start",
		"self-start": "items-start",
		"flex-end": "items-end",
		end: "items-end",
		"self-end": "items-end",
		baseline: "items-baseline",
	};
	const SELF = {
		center: "self-center",
		"flex-start": "self-start",
		start: "self-start",
		"flex-end": "self-end",
		end: "self-end",
		stretch: "self-stretch",
		baseline: "self-baseline",
	};
	const TEXT_ALIGN = {
		left: "text-left",
		start: "text-left",
		center: "text-center",
		"-webkit-center": "text-center",
		right: "text-right",
		end: "text-right",
		"-webkit-right": "text-right",
		justify: "text-justify",
	};
	const WHITESPACE = {
		nowrap: "whitespace-nowrap",
		pre: "whitespace-pre",
		"pre-wrap": "whitespace-pre-wrap",
		"pre-line": "whitespace-pre-line",
		"break-spaces": "whitespace-break-spaces",
		normal: "whitespace-normal",
	};
	const TRANSFORM = { uppercase: "uppercase", lowercase: "lowercase", capitalize: "capitalize", none: "normal-case" };
	const GENERIC = new Set([
		"serif",
		"sans-serif",
		"monospace",
		"cursive",
		"fantasy",
		"system-ui",
		"ui-sans-serif",
		"ui-serif",
		"ui-monospace",
		"ui-rounded",
		"emoji",
		"math",
		"fangsong",
		"-apple-system",
		"blinkmacsystemfont",
		"apple color emoji",
		"segoe ui emoji",
		"segoe ui symbol",
		"noto color emoji",
	]);
	const SVG_PAINT = [
		"fill",
		"fill-opacity",
		"fill-rule",
		"stroke",
		"stroke-width",
		"stroke-opacity",
		"stroke-linecap",
		"stroke-linejoin",
		"stroke-dasharray",
		"opacity",
	];
	const INHERITED_CSS = {
		color: "color",
		fontFamily: "font-family",
		fontSize: "font-size",
		lineHeight: "line-height",
		fontWeight: "font-weight",
		letterSpacing: "letter-spacing",
		textAlign: "text-align",
		textTransform: "text-transform",
		fontStyle: "font-style",
		whiteSpace: "white-space",
		fontFeatureSettings: "font-feature-settings",
		fontVariationSettings: "font-variation-settings",
		listStyleType: "list-style-type",
	};
	const RESET = {
		decoration: "no-underline",
		listPosition: "list-outside",
		flexDirection: "flex-row",
		flexWrap: "flex-nowrap",
		justify: "justify-normal",
		items: "items-stretch",
		gap: "gap-0",
		gridCols: "grid-cols-none",
		grow: "grow-0",
		shrink: "shrink",
		basis: "basis-auto",
		order: "order-none",
		self: "self-auto",
		gridColumn: "[grid-column:auto]",
		gridRow: "[grid-row:auto]",
		padding: "p-0",
		margin: "m-0",
		border: "border-0",
		rounded: "rounded-none",
		bg: "bg-transparent",
		clip: "bg-clip-border",
		shadow: "shadow-none",
		opacity: "opacity-100",
		transform: "[transform:none]",
		origin: "origin-center",
		scale: "[scale:none]",
		translate: "[translate:none]",
		rotate: "[rotate:none]",
		filter: "[filter:none]",
		blend: "[mix-blend-mode:normal]",
		backdrop: "[backdrop-filter:none]",
		overflow: "overflow-visible",
		z: "z-auto",
		aspect: "aspect-auto",
		objectFit: "object-fill",
		objectPosition: "object-center",
		position: "static",
		offset: "left-auto top-auto",
		width: "w-auto",
		maxWidth: "max-w-none",
		minWidth: "min-w-0",
		maxHeight: "max-h-none",
		height: "h-auto",
		minHeight: "min-h-0",
	};
	const HOVER = [
		"color",
		"backgroundColor",
		"borderTopColor",
		"borderRightColor",
		"borderBottomColor",
		"borderLeftColor",
		"opacity",
		"transform",
		"scale",
		"translate",
		"rotate",
		"boxShadow",
		"textDecorationLine",
		"filter",
	];
	const MAX_NODES = 6000;

	const round = (value) => Math.round(value * 100) / 100;
	const length = (value) => (value.endsWith("px") ? `${round(parseFloat(value))}px` : value);
	const escape = (value) => String(value).trim().replace(/_/g, "\\_").replace(/\s+/g, "_");
	const arbitrary = (prefix, value) => `${prefix}-[${escape(value)}]`;
	const zero = (value) => !value || value === "0px" || value === "0" || value === "auto" || value === "normal" || value === "none";
	const near = (a, b, tolerance = 1.5) => Math.abs(a - b) <= tolerance;
	const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
	const invoke = (command, args) => window.__TAURI_INTERNALS__.invoke(`plugin:url-import|${command}`, args);

	function alphaOf(value) {
		const match = value.match(/^rgba?\(([^)]+)\)$/);
		if (!match) return value === "transparent" ? 0 : 1;
		const parts = match[1].split(/[\s,/]+/).filter(Boolean);
		if (parts.length < 4) return 1;
		return parts[3].endsWith("%") ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
	}

	const painter = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
	const painted = new Map();

	function color(value) {
		let match = value.match(/^rgba?\(([^)]+)\)$/);
		if (!match && value !== "transparent" && painter) {
			if (!painted.has(value)) {
				painter.clearRect(0, 0, 1, 1);
				painter.fillStyle = "#000";
				painter.fillStyle = value;
				painter.fillRect(0, 0, 1, 1);
				const [red, green, blue, alpha] = painter.getImageData(0, 0, 1, 1).data;
				painted.set(value, `rgba(${red}, ${green}, ${blue}, ${alpha / 255})`);
			}
			value = painted.get(value);
			match = value.match(/^rgba?\(([^)]+)\)$/);
		}
		if (!match) return escape(value);
		const hex = match[1]
			.split(/[\s,/]+/)
			.filter(Boolean)
			.slice(0, 3)
			.map((channel) => Math.round(Number(channel)).toString(16).padStart(2, "0"))
			.join("");
		const alpha = alphaOf(value);
		if (alpha >= 1) return `#${hex}`;
		return `#${hex}${Math.round(alpha * 255)
			.toString(16)
			.padStart(2, "0")}`;
	}

	const colors = (value) => value.replace(/(?:oklab|oklch|lab|lch|color)\([^()]*\)/g, (match) => color(match));

	function family(value) {
		return value
			.split(",")
			.map((name) => name.trim().replace(/^["']|["']$/g, ""))
			.map((name) => name.match(/^__(.+?)_(?:Fallback_)?[0-9a-f]{5,}$/i)?.[1]?.replace(/_/g, " ") ?? name)
			.flatMap((name) => {
				const base = name.replace(/\s+(Variable|var|VF)$/i, "");
				return base === name ? [name] : [name, base];
			})
			.filter((name, index, names) => name && names.indexOf(name) === index && !/fallback/i.test(name));
	}

	function absolute(url) {
		if (!url || url.startsWith("data:") || url.startsWith("blob:")) return url;
		try {
			return new URL(url, location.href).href;
		} catch {
			return "";
		}
	}

	function sides(prefix, values) {
		const [top, right, bottom, left] = values.map(length);
		if (top === right && right === bottom && bottom === left) return zero(top) ? "" : arbitrary(prefix, top);
		if (top === bottom && right === left)
			return [zero(top) ? "" : arbitrary(`${prefix}y`, top), zero(right) ? "" : arbitrary(`${prefix}x`, right)].join(" ").trim();
		return [
			["t", top],
			["r", right],
			["b", bottom],
			["l", left],
		]
			.filter(([, value]) => !zero(value))
			.map(([side, value]) => arbitrary(`${prefix}${side}`, value))
			.join(" ");
	}

	function scrollThrough() {
		return new Promise((resolve) => {
			const height = document.documentElement.scrollHeight;
			let y = 0;
			const step = () => {
				y += window.innerHeight * 0.8;
				window.scrollTo(0, y);
				if (y < height && y < 40000) return setTimeout(step, 60);
				window.scrollTo(0, 0);
				setTimeout(resolve, 1200);
			};
			step();
		});
	}

	function waitImages() {
		const pending = [...document.images].filter((image) => !image.complete && image.getBoundingClientRect().width > 0);
		const loads = pending.map(
			(image) =>
				new Promise((resolve) => {
					image.addEventListener("load", resolve, { once: true });
					image.addEventListener("error", resolve, { once: true });
				}),
		);
		return Promise.race([Promise.all(loads), wait(3000)]);
	}

	async function settle() {
		for (const animation of document.getAnimations())
			try {
				if (animation.effect?.getComputedTiming().iterations !== Infinity) animation.finish();
			} catch {}
		await wait(150);
	}

	function imageSource(image) {
		let source = image.currentSrc || image.src;
		if (!source || source.startsWith("data:image/gif") || source.startsWith("data:image/svg")) {
			const lazy = ["data-src", "data-lazy-src", "data-original"].map((name) => image.getAttribute(name)).find(Boolean);
			const set = image.getAttribute("srcset") ?? image.getAttribute("data-srcset");
			source = lazy ?? set?.split(",")[0]?.trim().split(/\s+/)[0] ?? source;
		}
		return absolute(source);
	}

	function svgNode(element) {
		const node = { tag: element.tagName, attrs: {}, children: [] };
		for (const attribute of element.attributes) {
			const name = attribute.name === "xlink:href" ? "href" : attribute.name;
			if (
				name === "class" ||
				name === "style" ||
				name.startsWith("xmlns") ||
				name.toLowerCase().startsWith("on") ||
				/^\s*javascript:/i.test(attribute.value)
			)
				continue;
			node.attrs[name] = attribute.value;
		}
		const style = getComputedStyle(element);
		if (style.display === "none") return null;
		for (const name of SVG_PAINT) {
			const value = style.getPropertyValue(name);
			if (!value || element.hasAttribute(name) || value.startsWith("url(")) continue;
			if ((name === "opacity" || name.endsWith("-opacity")) && value === "1") continue;
			node.attrs[name] = value;
		}
		if (element.tagName === "use") {
			const href = element.getAttribute("href") ?? element.getAttribute("xlink:href") ?? "";
			const target = href.startsWith("#") ? document.getElementById(href.slice(1)) : null;
			if (!target) return null;
			const nested = { tag: "svg", attrs: {}, children: [...target.children].map(svgNode).filter(Boolean) };
			for (const name of ["x", "y", "width", "height"]) if (element.hasAttribute(name)) nested.attrs[name] = element.getAttribute(name);
			for (const name of ["viewBox", "preserveAspectRatio"]) if (target.hasAttribute(name)) nested.attrs[name] = target.getAttribute(name);
			for (const name of SVG_PAINT) if (node.attrs[name]) nested.attrs[name] = node.attrs[name];
			return nested;
		}
		const text = [...element.childNodes]
			.filter((child) => child.nodeType === Node.TEXT_NODE)
			.map((child) => child.textContent)
			.join("")
			.trim();
		if (text) node.text = text;
		node.children = [...element.children].map(svgNode).filter(Boolean);
		return node;
	}

	const fonts = new Set();
	const images = new Set();
	const snapshots = {};
	let hovers = new Map();
	let transforms = new Map();

	function styleOf(element, style, parentStyle, parentElement) {
		if (style.display === "none" || style.visibility === "hidden") return null;
		const rect = element.getBoundingClientRect();
		const width = element instanceof HTMLElement ? element.offsetWidth : rect.width;
		const height = element instanceof HTMLElement ? element.offsetHeight : rect.height;
		if ((width < 1 || height < 1) && (style.overflow === "hidden" || element.children.length === 0)) return null;
		if (style.display === "contents" || element.tagName === "PICTURE") return { contents: true };
		const fixed = style.position === "fixed";
		if (fixed && rect.top > 10) return null;

		const isSvg = element instanceof SVGElement;
		let tag = isSvg ? "svg" : element.tagName.toLowerCase();
		if (tag.includes("-") || !/^[a-z][a-z0-9]*$/.test(tag)) tag = style.display.startsWith("inline") ? "span" : "div";
		if (tag === "form" || tag === "body" || tag === "dialog") tag = "div";
		if (tag === "canvas") tag = "div";
		const upper = tag.toUpperCase();
		const props = new Map();
		const set = (key, value) => value && props.set(key, value);
		const css = {};
		const parentRect = parentElement?.getBoundingClientRect();
		const parentFlex = !!parentStyle && parentStyle.display.includes("flex");
		const parentGrid = !!parentStyle && parentStyle.display.includes("grid");
		const row = parentFlex && parentStyle.flexDirection.startsWith("row");

		const inherited = (property, make) => {
			const value = style[property];
			if (parentStyle && parentStyle[property] === value && !OWN_TEXT_STYLE.has(upper)) return;
			set(property, make(value));
		};
		inherited("color", (value) => `text-[${color(value)}]`);
		inherited("fontFamily", (value) => {
			const names = family(value);
			const first = names.find((name) => !GENERIC.has(name.toLowerCase()));
			if (first) fonts.add(first);
			return names.length ? `[font-family:${escape(names.map((name) => (GENERIC.has(name.toLowerCase()) ? name : `'${name}'`)).join(","))}]` : null;
		});
		inherited("fontSize", (value) => arbitrary("text", length(value)));
		inherited("lineHeight", (value) => (value === "normal" ? "leading-[normal]" : arbitrary("leading", length(value))));
		inherited("fontWeight", (value) => `font-[${value}]`);
		inherited("letterSpacing", (value) => (value === "normal" ? "tracking-normal" : arbitrary("tracking", length(value))));
		inherited("textAlign", (value) => TEXT_ALIGN[value]);
		inherited("textTransform", (value) => TRANSFORM[value]);
		inherited("fontStyle", (value) => (value === "italic" ? "italic" : "not-italic"));
		inherited("whiteSpace", (value) => WHITESPACE[value]);
		inherited("fontFeatureSettings", (value) => (value === "normal" ? null : `[font-feature-settings:${escape(value)}]`));
		inherited("fontVariationSettings", (value) => (value === "normal" ? null : `[font-variation-settings:${escape(value)}]`));
		if (tag === "ul" || tag === "ol" || tag === "li") inherited("listStyleType", (value) => `[list-style-type:${escape(value)}]`);
		if ((tag === "ul" || tag === "ol") && style.listStylePosition === "inside" && style.listStyleType !== "none") set("listPosition", "list-inside");
		const decoration = style.textDecorationLine ?? style.textDecoration;
		const lines = [decoration.includes("underline") ? "underline" : "", decoration.includes("line-through") ? "line-through" : ""]
			.filter(Boolean)
			.join(" ");
		set("decoration", lines || (tag === "a" ? "no-underline" : ""));

		let display = style.display;
		const expected = INLINE.has(upper) ? "inline" : FIELDS.has(upper) ? "inline-block" : (DEFAULT_DISPLAY[upper] ?? "block");
		if (isSvg && display === "inline") display = "block";
		if (display !== expected && DISPLAY[display]) set("display", DISPLAY[display]);

		if (display.includes("flex")) {
			set("flexDirection", { column: "flex-col", "row-reverse": "flex-row-reverse", "column-reverse": "flex-col-reverse" }[style.flexDirection]);
			set("flexWrap", { wrap: "flex-wrap", "wrap-reverse": "flex-wrap-reverse" }[style.flexWrap]);
		}
		if (display.includes("flex") || display.includes("grid")) {
			set("justify", JUSTIFY[style.justifyContent]);
			set("items", ALIGN[style.alignItems]);
			const rowGap = length(style.rowGap);
			const columnGap = length(style.columnGap);
			if (rowGap === columnGap) set("gap", zero(rowGap) ? "" : arbitrary("gap", rowGap));
			else set("gap", [zero(columnGap) ? "" : arbitrary("gap-x", columnGap), zero(rowGap) ? "" : arbitrary("gap-y", rowGap)].join(" ").trim());
		}
		if (display.includes("grid")) {
			const columns = style.gridTemplateColumns
				.replace(/\[[^\]]*\]/g, "")
				.trim()
				.split(/\s+/)
				.filter(Boolean);
			if (columns.length > 1 && columns.every((column) => column.endsWith("px"))) {
				const sizes = columns.map(parseFloat);
				const fluid = !/content/.test(style.minWidth) && !style.display.startsWith("inline");
				const largest = fluid ? sizes.indexOf(Math.max(...sizes)) : -1;
				if (fluid && sizes.every((size) => near(size, sizes[0]))) set("gridCols", `grid-cols-${columns.length}`);
				else set("gridCols", arbitrary("grid-cols", sizes.map((size, index) => (index === largest ? "minmax(0,1fr)" : `${round(size)}px`)).join(" ")));
			}
		}
		if (parentFlex) {
			const grow = parseFloat(style.flexGrow);
			set("grow", grow === 1 ? "grow" : grow > 0 ? `grow-[${grow}]` : "");
			set("shrink", style.flexShrink === "0" ? "shrink-0" : "");
			if (style.flexBasis !== "auto" && style.flexBasis !== "content") set("basis", arbitrary("basis", length(style.flexBasis)));
			if (style.order !== "0") set("order", `order-[${style.order}]`);
		}
		if (parentFlex || parentGrid) set("self", SELF[style.alignSelf]);
		if (parentGrid && style.position !== "absolute" && !fixed) {
			const tracks = (template) =>
				template
					.replace(/\[[^\]]*\]/g, "")
					.trim()
					.split(/\s+/)
					.filter((track) => track.endsWith("px"))
					.map(parseFloat);
			const cell = (sizes, gap, origin, start, end) => {
				let position = origin;
				let first = 0;
				let last = sizes.length - 1;
				let found = false;
				sizes.forEach((size, index) => {
					if (position <= start + 2) first = index;
					if (!found && position + size >= end - 2) {
						last = index;
						found = true;
					}
					position += size + gap;
				});
				return sizes.length > 0 && last >= first ? `${first + 1}/span_${last - first + 1}` : "";
			};
			const box = (side) => parseFloat(parentStyle[`border${side}Width`]) + parseFloat(parentStyle[`padding${side}`]);
			const column = cell(
				tracks(parentStyle.gridTemplateColumns),
				parseFloat(parentStyle.columnGap) || 0,
				parentRect.left + box("Left"),
				rect.left - parseFloat(style.marginLeft),
				rect.right + parseFloat(style.marginRight),
			);
			const line = cell(
				tracks(parentStyle.gridTemplateRows),
				parseFloat(parentStyle.rowGap) || 0,
				parentRect.top + box("Top"),
				rect.top - parseFloat(style.marginTop),
				rect.bottom + parseFloat(style.marginBottom),
			);
			if (column) set("gridColumn", `[grid-column:${column}]`);
			if (line) set("gridRow", `[grid-row:${line}]`);
		}

		set("padding", sides("p", [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft]));
		const positioned = style.position === "absolute" || fixed;
		const margins = [style.marginTop, style.marginRight, style.marginBottom, style.marginLeft];
		const inFlowBlock = !positioned && !parentFlex && !parentGrid && !display.startsWith("inline") && !display.startsWith("table");
		const contentWidth = parentRect
			? parentRect.width -
				parseFloat(parentStyle.paddingLeft) -
				parseFloat(parentStyle.paddingRight) -
				parseFloat(parentStyle.borderLeftWidth) -
				parseFloat(parentStyle.borderRightWidth)
			: rect.width;
		const before = parentRect ? rect.left - parentRect.left - parseFloat(parentStyle.borderLeftWidth) - parseFloat(parentStyle.paddingLeft) : 0;
		const after = parentRect ? contentWidth - before - rect.width : 0;
		const centered = inFlowBlock && after > 1 && near(before, after) && near(parseFloat(margins[3]), parseFloat(margins[1]));
		if (centered) set("margin", `mx-auto ${sides("m", [margins[0], "0px", margins[2], "0px"])}`.trim());
		else if (!positioned) set("margin", sides("m", margins));

		const borders = ["Top", "Right", "Bottom", "Left"].map((side) => ({
			width: style[`border${side}Style`] === "none" ? "0px" : length(style[`border${side}Width`]),
			color: color(style[`border${side}Color`]),
			style: style[`border${side}Style`],
		}));
		if (borders.every((border) => border.width === borders[0].width && border.color === borders[0].color)) {
			if (!zero(borders[0].width))
				set(
					"border",
					[
						arbitrary("border", borders[0].width),
						`border-[${borders[0].color}]`,
						borders[0].style === "dashed" || borders[0].style === "dotted" ? `border-${borders[0].style}` : "",
					]
						.join(" ")
						.trim(),
				);
		} else
			set(
				"border",
				borders
					.map((border, index) => {
						if (zero(border.width)) return "";
						const side = "trbl"[index];
						return `${arbitrary(`border-${side}`, border.width)} border-${side}-[${border.color}]`;
					})
					.join(" ")
					.trim(),
			);
		const corners = [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius].map(
			(value) => value.split(" ")[0],
		);
		if (corners.every((corner) => corner === corners[0])) {
			if (!zero(corners[0]))
				set(
					"rounded",
					parseFloat(corners[0]) >= Math.min(rect.width, rect.height) / 2 && corners[0].endsWith("px")
						? "rounded-full"
						: arbitrary("rounded", length(corners[0])),
				);
		} else
			set(
				"rounded",
				corners
					.map((corner, index) => (zero(corner) ? "" : arbitrary(`rounded-${["tl", "tr", "br", "bl"][index]}`, length(corner))))
					.join(" ")
					.trim(),
			);

		if (alphaOf(style.backgroundColor) > 0) set("bg", `bg-[${color(style.backgroundColor)}]`);
		if (style.backgroundImage && style.backgroundImage !== "none") {
			css["background-image"] = colors(style.backgroundImage).replace(/url\("?([^")]+)"?\)/g, (_, url) => {
				const resolved = absolute(url);
				if (resolved.startsWith("http")) images.add(resolved);
				return `url("${resolved}")`;
			});
			if (style.backgroundSize !== "auto" && style.backgroundSize !== "auto auto") css["background-size"] = style.backgroundSize;
			if (style.backgroundPosition !== "0% 0%") css["background-position"] = style.backgroundPosition;
			if (style.backgroundRepeat !== "repeat") css["background-repeat"] = style.backgroundRepeat;
			if (style.backgroundClip === "text" || style.webkitBackgroundClip === "text") set("clip", "bg-clip-text text-transparent");
		}
		if (style.boxShadow !== "none") set("shadow", arbitrary("shadow", colors(style.boxShadow)));
		if (parseFloat(style.opacity) < 1) set("opacity", `opacity-[${round(parseFloat(style.opacity))}]`);
		if (style.filter !== "none") set("filter", `[filter:${escape(style.filter)}]`);
		if (style.mixBlendMode !== "normal") set("blend", `[mix-blend-mode:${style.mixBlendMode}]`);
		const mask = style.maskImage ?? style.webkitMaskImage;
		if (mask && mask !== "none") {
			css["mask-image"] = mask;
			css["-webkit-mask-image"] = mask;
			for (const [property, name] of [
				["maskSize", "mask-size"],
				["maskPosition", "mask-position"],
				["maskRepeat", "mask-repeat"],
			]) {
				const value = style[property] ?? style[`webkit${property[0].toUpperCase()}${property.slice(1)}`];
				if (value) css[name] = value;
			}
		}
		if (style.clipPath && style.clipPath !== "none") css["clip-path"] = style.clipPath;
		const backdrop = style.backdropFilter ?? style.webkitBackdropFilter;
		if (backdrop && backdrop !== "none") set("backdrop", `[backdrop-filter:${escape(backdrop)}]`);
		if (style.overflow === "hidden" || style.overflowX === "hidden" || style.overflowY === "hidden" || style.overflow === "clip")
			set("overflow", "overflow-hidden");
		if (style.zIndex !== "auto" && (style.position !== "static" || parentFlex || parentGrid)) set("z", `z-[${style.zIndex}]`);
		if (style.aspectRatio && style.aspectRatio !== "auto" && !REPLACED.has(element.tagName))
			set("aspect", arbitrary("aspect", style.aspectRatio.replace(/\s/g, "")));
		if (style.objectFit && style.objectFit !== "fill" && (tag === "img" || tag === "video")) set("objectFit", `object-${style.objectFit}`);
		if (style.objectPosition && style.objectPosition !== "50% 50%" && (tag === "img" || tag === "video"))
			set("objectPosition", arbitrary("object", style.objectPosition));

		if (positioned) {
			let left = 0;
			let top = 0;
			let width = rect.width;
			let height = rect.height;
			const parent = element.offsetParent;
			if (!fixed && !isSvg && parent && parent !== document.body && getComputedStyle(parent).position !== "static") {
				left = element.offsetLeft;
				top = element.offsetTop;
				width = element.offsetWidth;
				height = element.offsetHeight;
			} else {
				let container = element.parentElement;
				while (container && container !== document.body && getComputedStyle(container).position === "static") container = container.parentElement;
				const rooted = !container || container === document.body;
				const anchor = rooted ? document.documentElement.getBoundingClientRect() : container.getBoundingClientRect();
				const anchorStyle = rooted ? null : getComputedStyle(container);
				left = rect.left - anchor.left - (anchorStyle ? parseFloat(anchorStyle.borderLeftWidth) : 0);
				top = rect.top - anchor.top - (anchorStyle ? parseFloat(anchorStyle.borderTopWidth) : 0);
			}
			set("position", "absolute");
			set("offset", `left-[${round(left)}px] top-[${round(top)}px]`);
			set("width", `w-[${round(width)}px]`);
			set("height", `h-[${round(height)}px]`);
			if (fixed && style.zIndex === "auto") set("z", "z-50");
		} else {
			if (style.position === "relative" || style.position === "sticky") set("position", style.position);
			if (style.position === "relative")
				set(
					"offset",
					["left", "top"]
						.filter((side) => !zero(style[side]))
						.map((side) => arbitrary(side, length(style[side])))
						.join(" "),
				);
			if (style.position === "sticky") set("offset", arbitrary("top", length(style.top === "auto" ? "0px" : style.top)));
			if (!zero(style.maxWidth)) set("maxWidth", arbitrary("max-w", length(style.maxWidth)));
			if (!zero(style.minWidth) && style.minWidth !== "min-content") set("minWidth", arbitrary("min-w", length(style.minWidth)));
			if (!zero(style.maxHeight)) set("maxHeight", arbitrary("max-h", length(style.maxHeight)));
			if (REPLACED.has(element.tagName) || isSvg) {
				if (near(rect.width, contentWidth) && contentWidth > 200) {
					set("width", "w-full");
					const natural = tag === "img" && element.naturalWidth ? (rect.width * element.naturalHeight) / element.naturalWidth : 0;
					set("height", natural && near(natural, rect.height, 2) ? "h-auto" : `h-[${round(rect.height)}px]`);
				} else {
					set("width", `w-[${round(rect.width)}px]`);
					set("height", `h-[${round(rect.height)}px]`);
				}
				if (tag === "img" && !props.has("maxWidth")) set("maxWidth", "max-w-none");
			} else {
				const maxWidth = style.maxWidth.endsWith("px") ? parseFloat(style.maxWidth) : Infinity;
				const available = contentWidth - parseFloat(margins[1]) - parseFloat(margins[3]);
				const stretches =
					inFlowBlock ||
					(parentFlex && !row && (style.alignSelf === "stretch" || (style.alignSelf === "auto" && /normal|stretch/.test(parentStyle.alignItems))));
				const empty = element.children.length === 0 && !element.textContent.trim();
				const range = document.createRange();
				range.selectNodeContents(element);
				const inside = range.getBoundingClientRect();
				const innerWidth =
					rect.width -
					parseFloat(style.paddingLeft) -
					parseFloat(style.paddingRight) -
					parseFloat(style.borderLeftWidth) -
					parseFloat(style.borderRightWidth);
				const shrinks =
					display.startsWith("inline") || style.float !== "none" || (row && parseFloat(style.flexGrow) === 0) || (parentFlex && !row && !stretches);
				const pinned =
					empty ||
					(stretches && !centered && rect.width < available - 1.5 && !near(rect.width, maxWidth)) ||
					(centered && !near(rect.width, maxWidth)) ||
					(row && parseFloat(style.flexGrow) === 0 && style.flexBasis === "auto" && rect.width > 160 && element.children.length > 0) ||
					(shrinks && innerWidth > inside.width + 1.5);
				if (pinned) {
					set("width", `w-[${round(rect.width)}px]`);
					if (rect.width <= contentWidth + 0.5 && !props.has("maxWidth")) set("maxWidth", "max-w-full");
				}
				if (!zero(style.minHeight))
					set("minHeight", near(parseFloat(style.minHeight), window.innerHeight) ? "min-h-screen" : arbitrary("min-h", length(style.minHeight)));
				if (empty) set("height", `h-[${round(rect.height)}px]`);
				else if (
					zero(style.minHeight) &&
					style.overflowY !== "visible" &&
					(element.scrollHeight > element.clientHeight + 1 ||
						[...element.children].some((child) => {
							const box = child.getBoundingClientRect();
							return box.height > 0 && (box.top < rect.top - 1 || box.bottom > rect.bottom + 1);
						}))
				)
					set("height", `h-[${round(rect.height)}px]`);
				else if (zero(style.minHeight)) {
					const inner =
						rect.height -
						parseFloat(style.paddingTop) -
						parseFloat(style.paddingBottom) -
						parseFloat(style.borderTopWidth) -
						parseFloat(style.borderBottomWidth);
					let natural = inside.height;
					if (display.includes("flex") && style.flexDirection.startsWith("column") && /space|center|end/.test(style.justifyContent)) {
						const saved = element.getAttribute("style");
						element.style.setProperty("height", "auto", "important");
						element.style.setProperty("flex", "none", "important");
						natural = element.getBoundingClientRect().height - (rect.height - inner);
						if (saved === null) element.removeAttribute("style");
						else element.setAttribute("style", saved);
					}
					if (inner > natural + 1.5) {
						if (rect.height <= 120) set("height", `h-[${round(rect.height)}px]`);
						else set("minHeight", `min-h-[${round(rect.height)}px]`);
					}
				}
			}
		}
		const moved = transforms.get(element);
		if (moved) {
			for (const property of ["transform", "scale", "translate", "rotate"])
				if (moved[property] && moved[property] !== "none") set(property, `[${property}:${escape(moved[property])}]`);
			const [x, y] = moved.origin.split(" ").map(parseFloat);
			if (!near(x, width / 2, 0.5) || !near(y, height / 2, 0.5)) set("origin", `[transform-origin:${escape(moved.origin)}]`);
		}

		let canvas = "";
		if (element.tagName === "CANVAS")
			try {
				const probe = document.createElement("canvas");
				probe.width = 16;
				probe.height = 16;
				const context = probe.getContext("2d");
				context.drawImage(element, 0, 0, 16, 16);
				if (context.getImageData(0, 0, 16, 16).data.some((value, index) => index % 4 === 3 && value > 0)) canvas = element.toDataURL("image/png");
			} catch {}

		const properties = style.transitionProperty.split(",").map((property) => property.trim());
		let transition = "";
		if (style.transitionDuration && style.transitionDuration.split(",").some((duration) => parseFloat(duration) > 0))
			transition = [
				properties.includes("all") || properties.length > 6 ? "transition-all" : `[transition-property:${escape(properties.join(","))}]`,
				`[transition-duration:${escape(style.transitionDuration.split(",")[0].trim())}]`,
				`[transition-timing-function:${escape(style.transitionTimingFunction.split(/,(?![^(]*\))/)[0].trim())}]`,
			].join(" ");

		return {
			tag,
			props,
			css,
			expected,
			svg: isSvg,
			canvas,
			transition,
			inline: display.startsWith("inline"),
			pre: style.whiteSpace.startsWith("pre"),
		};
	}

	function measure() {
		const map = new Map();
		transforms = new Map();
		for (const element of document.querySelectorAll("body *:not(svg *)")) {
			const style = getComputedStyle(element);
			if (style.transform === "none" && style.scale === "none" && style.translate === "none" && style.rotate === "none") continue;
			transforms.set(element, {
				transform: style.transform,
				scale: style.scale,
				translate: style.translate,
				rotate: style.rotate,
				origin: style.transformOrigin,
			});
		}
		const flat = document.createElement("style");
		flat.textContent =
			"*:not(svg *),*::before,*::after{transform:none!important;scale:none!important;translate:none!important;rotate:none!important;transition:none!important}";
		document.head.append(flat);
		let count = 0;
		const walk = (element, parentStyle, parentElement) => {
			if (count >= MAX_NODES || SKIPPED.has(element.tagName) || element.id === "__ui-designer-import") return;
			const style = getComputedStyle(element);
			const result = styleOf(element, style, parentStyle, parentElement);
			if (!result) return;
			count++;
			map.set(element, result);
			if (result.contents) {
				for (const child of element.children) walk(child, parentStyle, parentElement);
				return;
			}
			if (result.svg || REPLACED.has(element.tagName)) return;
			for (const child of element.children) walk(child, style, element);
		};
		walk(document.body, null, null);
		flat.remove();
		map.truncated = count >= MAX_NODES;
		return map;
	}

	function hoverRules() {
		const mark = (text) => text.replace(/:hover\b/g, "[data-ui-designer-hover]");
		const extract = (rule) => {
			if (rule instanceof CSSImportRule) {
				try {
					return [...rule.styleSheet.cssRules].map(extract).join("");
				} catch {
					return "";
				}
			}
			if (!rule.cssText.includes(":hover")) return "";
			if (rule.selectorText !== undefined) {
				if (rule.selectorText.includes(":hover")) return mark(rule.cssText);
				const inner = [...(rule.cssRules ?? [])].map(extract).join("");
				return inner ? `${rule.selectorText}{${inner}}` : "";
			}
			if (rule.cssRules) {
				const inner = [...rule.cssRules].map(extract).join("");
				return inner ? `${rule.cssText.slice(0, rule.cssText.indexOf("{"))}{${inner}}` : "";
			}
			return mark(rule.cssText);
		};
		return [...document.styleSheets]
			.map((sheet) => {
				try {
					return [...sheet.cssRules].map(extract).join("\n");
				} catch {
					return "";
				}
			})
			.join("\n");
	}

	function hoverClass(property, value) {
		switch (property) {
			case "color":
				return `text-[${color(value)}]`;
			case "backgroundColor":
				return alphaOf(value) > 0 ? `bg-[${color(value)}]` : "bg-transparent";
			case "border":
				return `border-[${color(value)}]`;
			case "opacity":
				return `opacity-[${round(parseFloat(value))}]`;
			case "boxShadow":
				return value === "none" ? "shadow-none" : arbitrary("shadow", colors(value));
			case "textDecorationLine":
				return value.includes("underline") ? "underline" : "no-underline";
			default:
				return `[${property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}:${escape(value)}]`;
		}
	}

	function probeHovers(map) {
		const found = new Map();
		const rules = hoverRules();
		if (!rules.trim()) return found;
		const freeze = document.createElement("style");
		freeze.textContent = "*,*::before,*::after{transition:none!important}";
		const marked = document.createElement("style");
		marked.textContent = rules;
		document.head.append(freeze, marked);
		const read = (element) => {
			const style = getComputedStyle(element);
			const values = Object.fromEntries(HOVER.map((property) => [property, style[property]]));
			const borders = [values.borderTopColor, values.borderRightColor, values.borderBottomColor, values.borderLeftColor];
			delete values.borderTopColor;
			delete values.borderRightColor;
			delete values.borderBottomColor;
			delete values.borderLeftColor;
			const bordered = ["Top", "Right", "Bottom", "Left"].some((side) => parseFloat(style[`border${side}Width`]) > 0);
			values.border = bordered && borders.every((border) => border === borders[0]) ? borders[0] : "";
			return values;
		};
		const add = (element, classes) => found.set(element, [...(found.get(element) ?? []), ...classes]);
		const targets = [...map.keys()].filter((element) => {
			if (!(element instanceof HTMLElement)) return false;
			if (/^(A|BUTTON|LABEL|SUMMARY|INPUT|SELECT|TEXTAREA)$/.test(element.tagName) || element.getAttribute("role")?.match(/button|link|tab|menuitem/))
				return true;
			return getComputedStyle(element).cursor === "pointer" && getComputedStyle(element.parentElement ?? element).cursor !== "pointer";
		});
		let group = 0;
		for (const target of targets.slice(0, 500)) {
			const family = [target, ...[...target.querySelectorAll("*")].filter((element) => map.has(element)).slice(0, 150)];
			const before = family.map(read);
			target.setAttribute("data-ui-designer-hover", "");
			const after = family.map(read);
			target.removeAttribute("data-ui-designer-hover");
			let name = "";
			family.forEach((element, index) => {
				const changed = Object.keys(after[index]).filter((property) => after[index][property] && after[index][property] !== before[index][property]);
				if (changed.length === 0) return;
				const classes = changed.map((property) => hoverClass(property, after[index][property]));
				if (element === target)
					return add(
						element,
						classes.map((name) => `hover:${name}`),
					);
				if (!name) {
					name = `h${++group}`;
					add(target, [`group/${name}`]);
				}
				add(
					element,
					classes.map((value) => `group-hover/${name}:${value}`),
				);
			});
		}
		freeze.remove();
		marked.remove();
		return found;
	}

	function merge(element, mobile, desktop) {
		const out = [];
		const prefixed = (value) =>
			value
				.split(" ")
				.filter(Boolean)
				.map((token) => `lg:${token}`)
				.join(" ");
		const reset = (key, result) => {
			if (key === "display") return DISPLAY[result.expected] ?? "block";
			if (INHERITED_CSS[key]) return `[${INHERITED_CSS[key]}:inherit]`;
			return RESET[key] ?? "";
		};
		if (!mobile) {
			out.push("hidden");
			for (const value of desktop.props.values()) out.push(prefixed(value));
			if (!desktop.props.has("display")) out.push(prefixed(DISPLAY[desktop.expected] ?? "block"));
		} else {
			const keys = new Set([...mobile.props.keys(), ...(desktop?.props.keys() ?? [])]);
			for (const key of keys) {
				const small = mobile.props.get(key);
				const large = desktop?.props.get(key);
				if (small) out.push(small);
				if (desktop && small !== large) out.push(prefixed(large ?? reset(key, desktop)));
			}
			if (!desktop) out.push("lg:hidden");
		}
		const hover = hovers.get(element);
		if (hover) {
			out.push(...hover);
			const own = (desktop ?? mobile).transition;
			if (own) out.push(own);
		}
		return [...new Set(out.join(" ").split(" ").filter(Boolean))].join(" ");
	}

	function build() {
		const desktop = snapshots.desktop;
		const mobile = snapshots.mobile;
		const content = (child) => {
			if (child.nodeType === Node.TEXT_NODE) return child.textContent ? [child.textContent] : [];
			if (child.nodeType !== Node.ELEMENT_NODE) return [];
			if (child.tagName === "BR") return [{ tag: "br" }];
			return node(child);
		};
		const node = (element) => {
			const large = desktop.get(element);
			const small = mobile.get(element);
			const result = large ?? small;
			if (!result) return [];
			if (result.contents) return [...element.childNodes].flatMap(content);
			const classes = merge(element, small, large);
			if (result.svg) {
				const svg = svgNode(element);
				if (!svg) return [];
				svg.class = classes;
				return [svg];
			}
			let tag = result.tag;
			const attrs = {};
			if (element.tagName === "IMG") {
				const source = imageSource(element);
				if (!source) return [];
				if (source.startsWith("http")) images.add(source);
				attrs.src = source;
				attrs.alt = element.getAttribute("alt") ?? "";
			}
			if (element.tagName === "CANVAS" && result.canvas) {
				tag = "img";
				images.add(result.canvas);
				attrs.src = result.canvas;
				attrs.alt = "";
			}
			if (element.tagName === "VIDEO") {
				const source = absolute(element.currentSrc || element.src || element.querySelector("source")?.getAttribute("src") || "");
				const poster = absolute(element.poster);
				if (poster.startsWith("http")) images.add(poster);
				if (!source && !poster) return [];
				if (poster) attrs.poster = poster;
				if (source && !source.startsWith("blob:")) attrs.src = source;
				Object.assign(attrs, { autoplay: true, muted: true, loop: true, playsinline: true });
			}
			if (element.tagName === "INPUT") {
				if (element.type === "hidden") return [];
				for (const name of ["type", "placeholder", "name"]) if (element.getAttribute(name)) attrs[name] = element.getAttribute(name);
				if (element.value && !["password", "file"].includes(element.type)) attrs.value = element.value;
				if (element.checked) attrs.checked = true;
			}
			if (element.tagName === "TEXTAREA" && element.placeholder) attrs.placeholder = element.placeholder;
			if (element.tagName === "BUTTON" && element.type) attrs.type = element.type;
			for (const name of ["aria-label", "role", "alt", "title", "colspan", "rowspan"])
				if (element.getAttribute(name) && !attrs[name]) attrs[name] = element.getAttribute(name);

			const node = { tag, class: classes, attrs };
			if (Object.keys(result.css).length) node.style = result.css;
			if (tag === "img" || tag === "input" || tag === "video" || element.tagName === "CANVAS") return [node];
			if (tag === "textarea") {
				if (element.value) node.text = element.value;
				return [node];
			}
			const children = [...element.childNodes].flatMap(content);
			if (children.every((child) => typeof child === "string")) {
				const raw = children.join("");
				const text = raw.replace(/\s+/g, " ");
				let value = text.trim();
				if (result.inline) value = text;
				if (result.pre) value = raw;
				if (value.trim()) node.text = value;
			} else
				node.children = children.flatMap((child) => {
					if (typeof child !== "string") return [child];
					const text = result.pre ? child : child.replace(/\s+/g, " ");
					return text.trim() ? [{ tag: "span", text }] : [];
				});
			if (!node.text && !node.children?.length && !classes && !FIELDS.has(element.tagName)) return [];
			return [node];
		};

		const [root] = node(document.body);
		const bodyStyle = getComputedStyle(document.body);
		const htmlStyle = getComputedStyle(document.documentElement);
		const background = [bodyStyle.backgroundColor, htmlStyle.backgroundColor].find((value) => alphaOf(value) > 0) ?? "rgb(255, 255, 255)";
		root.tag = "div";
		root.class = `${root.class
			.split(" ")
			.filter((name) => name && !/^(lg:)?(hidden|w-|h-|min-h-|max-w-|bg-\[|mx-auto|m[trblxy]?-)/.test(name))
			.join(" ")} relative min-h-screen w-full bg-[${color(background)}]`.trim();
		return {
			title: document.title || location.hostname,
			url: location.href,
			width: desktop.width,
			node: root,
			images: [...images],
			fonts: [...fonts],
			truncated: !!desktop.truncated,
		};
	}

	window.__uiDesigner = {
		async measure(label) {
			try {
				if (label === "desktop") {
					await scrollThrough();
					await waitImages();
				} else await wait(500);
				await settle();
				const map = measure();
				map.width = document.documentElement.clientWidth;
				snapshots[label] = map;
				if (label === "desktop") hovers = probeHovers(map);
				await invoke("step", { error: null });
			} catch (error) {
				await invoke("step", { error: String(error?.message ?? error) });
			}
		},
		async finish() {
			try {
				await invoke("capture", { payload: build() });
			} catch (error) {
				await invoke("step", { error: String(error?.message ?? error) });
			}
		},
	};
})();
