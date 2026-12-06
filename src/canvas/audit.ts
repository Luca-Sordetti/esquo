export type Issue = { id: string; node: string; rule: string; message: string };

type Rgba = [number, number, number, number];

const INTERACTIVE = "a[href], button, [role=button], [role=link], [role=tab], input:not([type=hidden]), select, textarea, summary";

function parse(color: string): Rgba | null {
	const match = color.match(/rgba?\(([^)]+)\)/);
	if (!match) return null;
	const [r, g, b, a = "1"] = match[1].split(/[\s,/]+/).filter(Boolean);
	return [Number(r), Number(g), Number(b), Number(a)];
}

function blend(top: Rgba, bottom: Rgba): Rgba {
	const alpha = top[3] + bottom[3] * (1 - top[3]);
	if (alpha === 0) return [0, 0, 0, 0];
	const mix = (index: number) => (top[index] * top[3] + bottom[index] * bottom[3] * (1 - top[3])) / alpha;
	return [mix(0), mix(1), mix(2), alpha];
}

function luminance([r, g, b]: Rgba) {
	const channel = (value: number) => {
		const unit = value / 255;
		return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function hex([r, g, b]: Rgba) {
	return `#${[r, g, b].map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;
}

function name(element: Element): string {
	const label = element.getAttribute("aria-label") ?? element.getAttribute("title") ?? "";
	if (label.trim()) return label.trim();
	const labelledby = element.getAttribute("aria-labelledby");
	if (labelledby && element.ownerDocument.getElementById(labelledby)?.textContent?.trim()) return "labelled";
	if (element.textContent?.trim()) return element.textContent.trim();
	if ([...element.querySelectorAll("img[alt]")].some((image) => image.getAttribute("alt")?.trim())) return "image";
	if (element.querySelector("svg title")?.textContent?.trim()) return "svg";
	return "";
}

export function audit(root: HTMLElement): Issue[] {
	const view = root.ownerDocument.defaultView;
	if (!view) return [];
	const issues: Issue[] = [];
	const report = (element: Element, rule: string, message: string) => {
		const owner = element.closest("[data-id]");
		const id = owner?.getAttribute("data-id") ?? "";
		const node = owner?.getAttribute("data-node") ?? id;
		if (!issues.some((issue) => issue.node === node && issue.rule === rule)) issues.push({ id, node, rule, message });
	};
	const visible = (element: Element) => {
		const rect = element.getBoundingClientRect();
		const style = view.getComputedStyle(element);
		return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) > 0;
	};
	const elements = [root, ...root.querySelectorAll<HTMLElement>("*")].filter((element) => !element.closest("svg") || element.tagName === "svg");

	const media = [...root.querySelectorAll("img, video, picture, canvas")].map((item) => item.getBoundingClientRect());
	const overMedia = (rect: DOMRect) => media.some((box) => rect.left < box.right && box.left < rect.right && rect.top < box.bottom && box.top < rect.bottom);

	for (const element of elements) {
		const own = [...element.childNodes].some((child) => child.nodeType === 3 && child.textContent?.trim());
		if (!own || !visible(element)) continue;
		const style = view.getComputedStyle(element);
		const foreground = parse(style.color);
		if (!foreground || foreground[3] === 0) continue;
		if (overMedia(element.getBoundingClientRect())) continue;
		let background: Rgba = [0, 0, 0, 0];
		let image = false;
		for (let current: Element | null = element; current && background[3] < 1; current = current.parentElement) {
			const layer = view.getComputedStyle(current);
			if (layer.backgroundImage !== "none") {
				image = true;
				break;
			}
			const color = parse(layer.backgroundColor);
			if (color && color[3] > 0) background = blend(background, color);
		}
		if (image) continue;
		if (background[3] < 1) background = blend(background, [255, 255, 255, 1]);
		const text = blend(foreground, background);
		const [light, dark] = [luminance(text), luminance(background)].sort((a, b) => b - a);
		const ratio = (light + 0.05) / (dark + 0.05);
		const size = parseFloat(style.fontSize);
		const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
		const needed = large ? 3 : 4.5;
		if (ratio < needed)
			report(
				element,
				"contrast",
				`Text contrast ${ratio.toFixed(2)}:1 (${hex(text)} on ${hex(background)}), needs ${needed}:1: "${element.textContent?.trim().slice(0, 40)}"`,
			);
	}

	for (const element of elements) {
		const own = [...element.childNodes].some((child) => child.nodeType === 3 && child.textContent?.trim());
		if (!own || !(element instanceof view.HTMLElement) || !visible(element)) continue;
		const style = view.getComputedStyle(element);
		if (style.display === "inline" || style.webkitLineClamp !== "none") continue;
		const label = `"${element.textContent?.trim().slice(0, 40)}"`;
		const cut = element.scrollWidth - element.clientWidth;
		if (cut > 1 && style.textOverflow === "ellipsis") {
			if (!element.title) report(element, "overflow", `Text is truncated with no title showing the rest: ${label}`);
			continue;
		}
		if (cut > 1) {
			report(element, "overflow", `Text overflows its box by ${cut} px: ${label}`);
			continue;
		}
		if (style.overflowY !== "visible" && element.scrollHeight - element.clientHeight > 2) {
			report(element, "overflow", `Text is cut off at the bottom by ${element.scrollHeight - element.clientHeight} px: ${label}`);
			continue;
		}
		const parent = element.parentElement;
		if (!parent || parent.scrollWidth - parent.clientWidth <= 1) continue;
		const [box, outer] = [element.getBoundingClientRect(), parent.getBoundingClientRect()];
		if (box.right - outer.right > 1 || outer.left - box.left > 1) report(element, "overflow", `Text sticks out of its container: ${label}`);
	}

	for (const image of root.querySelectorAll("img")) if (!image.hasAttribute("alt")) report(image, "alt", 'Image has no alt text (use alt="" if decorative)');

	for (const element of root.querySelectorAll("a[href], button, [role=button], [role=link]"))
		if (visible(element) && !name(element)) report(element, "name", `<${element.tagName.toLowerCase()}> has no accessible name (text or aria-label)`);

	for (const field of root.querySelectorAll<HTMLElement>("input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea")) {
		const labelled =
			field.closest("label") ||
			(field.id && root.ownerDocument.querySelector(`label[for="${CSS.escape(field.id)}"]`)) ||
			field.getAttribute("aria-label")?.trim() ||
			field.getAttribute("aria-labelledby");
		if (!labelled) report(field, "label", `<${field.tagName.toLowerCase()}> has no label (a placeholder is not one)`);
	}

	const headings = [...root.querySelectorAll("h1, h2, h3, h4, h5, h6")].filter(visible);
	if (headings.filter((heading) => heading.tagName === "H1").length > 1)
		report(headings.filter((heading) => heading.tagName === "H1")[1], "h1", "More than one <h1> on the screen");
	headings.forEach((heading, index) => {
		const level = Number(heading.tagName[1]);
		const previous = index === 0 ? 0 : Number(headings[index - 1].tagName[1]);
		if (level > previous + 1)
			report(heading, "heading", `<${heading.tagName.toLowerCase()}> skips a level after ${previous ? `<h${previous}>` : "the start"}`);
	});

	for (const element of root.querySelectorAll(INTERACTIVE)) {
		if (!visible(element)) continue;
		const rect = element.getBoundingClientRect();
		const inline = (view.getComputedStyle(element).display === "inline" && element.closest("p, li")) || element.closest("label");
		if (!inline && (rect.width < 24 || rect.height < 24))
			report(element, "target", `Tap target ${Math.round(rect.width)}×${Math.round(rect.height)} px, needs at least 24×24`);
	}

	return issues;
}
