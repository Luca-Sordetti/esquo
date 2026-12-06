(() => {
	if (window.top !== window || window.__uiDesignerBrand) return;
	window.__uiDesignerBrand = true;
	const invoke = (kit, error) => window.__TAURI_INTERNALS__.invoke("plugin:brand|report", { kit, error });
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 1;
	const context = canvas.getContext("2d", { willReadFrequently: true });
	const hex = (color) => {
		if (!color || color === "transparent") return null;
		context.clearRect(0, 0, 1, 1);
		context.fillStyle = "#000";
		context.fillStyle = color;
		context.fillRect(0, 0, 1, 1);
		const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
		if (a < 200) return null;
		return `#${[r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
	};
	const rgb = (value) => [1, 3, 5].map((index) => parseInt(value.slice(index, index + 2), 16));
	const chroma = (value) => {
		const [r, g, b] = rgb(value).map((channel) => channel / 255);
		const max = Math.max(r, g, b);
		const min = Math.min(r, g, b);
		const light = (max + min) / 2;
		const saturation = max === min ? 0 : (max - min) / (1 - Math.abs(2 * light - 1));
		return light > 0.94 || light < 0.08 ? 0 : saturation;
	};
	const distance = (a, b) => {
		const [x, y] = [rgb(a), rgb(b)];
		return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
	};
	const visible = (element) => {
		const rect = element.getBoundingClientRect();
		const style = getComputedStyle(element);
		return rect.width > 2 && rect.height > 2 && rect.top < 4000 && style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) > 0.1;
	};
	const family = (value) =>
		(value || "")
			.split(",")[0]
			.trim()
			.replace(/^["']|["']$/g, "");
	const svgMarkup = (svg) => {
		const clone = svg.cloneNode(true);
		const source = [svg, ...svg.querySelectorAll("*")];
		const copies = [clone, ...clone.querySelectorAll("*")];
		source.forEach((element, index) => {
			const style = getComputedStyle(element);
			const copy = copies[index];
			if (style.fill && style.fill !== "none") copy.setAttribute("fill", style.fill);
			if (style.stroke && style.stroke !== "none") copy.setAttribute("stroke", style.stroke);
			copy.removeAttribute("class");
		});
		const rect = svg.getBoundingClientRect();
		clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
		if (!clone.getAttribute("viewBox")) clone.setAttribute("viewBox", `0 0 ${rect.width} ${rect.height}`);
		clone.setAttribute("width", String(Math.round(rect.width)));
		clone.setAttribute("height", String(Math.round(rect.height)));
		clone.removeAttribute("style");
		return new XMLSerializer().serializeToString(clone);
	};
	const logo = () => {
		const top =
			[...document.querySelectorAll("header, nav, [role=banner], body > div, body")].find((element) => element.getBoundingClientRect().top < 200) ??
			document.body;
		const home = [...top.querySelectorAll("a")].filter((link) => {
			try {
				const url = new URL(link.href, location.href);
				return url.origin === location.origin && (url.pathname === "/" || url.pathname === "") && visible(link);
			} catch {
				return false;
			}
		});
		const named = [...document.querySelectorAll("img, svg, a, div, span")].filter(
			(element) =>
				/logo|brand/i.test(
					`${element.id} ${element.getAttribute("class")} ${element.getAttribute("alt")} ${element.getAttribute("aria-label")} ${element.getAttribute("src")}`,
				) &&
				element.getBoundingClientRect().top < 300 &&
				visible(element),
		);
		for (const container of [...home, ...named]) {
			const element = container.matches("img, svg") ? container : container.querySelector("img, svg");
			if (!element || !visible(element)) continue;
			if (element.tagName.toLowerCase() === "svg") return { svg: svgMarkup(element) };
			if (element.currentSrc || element.src) return { url: element.currentSrc || element.src };
		}
		return null;
	};
	const icon = () => {
		const links = [...document.querySelectorAll("link[rel~=icon], link[rel~=apple-touch-icon], link[rel=mask-icon]")];
		const size = (link) => Math.max(0, ...(link.getAttribute("sizes") || "0").split(/\s+/).map((value) => parseInt(value) || 0));
		const ranked = links.toSorted(
			(a, b) =>
				Number(/apple/.test(b.rel)) * 1000 + size(b) - (Number(/apple/.test(a.rel)) * 1000 + size(a)) ||
				Number(/svg/.test(b.type)) - Number(/svg/.test(a.type)),
		);
		return ranked[0]?.href || new URL("/favicon.ico", location.href).href;
	};
	const collect = () => {
		const body = getComputedStyle(document.body);
		const background = hex(body.backgroundColor) ?? hex(getComputedStyle(document.documentElement).backgroundColor) ?? "#ffffff";
		const foreground = hex(body.color) ?? "#111111";
		const weights = new Map();
		const add = (color, weight) => {
			if (!color || chroma(color) < 0.18 || distance(color, background) < 30) return;
			weights.set(color, (weights.get(color) ?? 0) + weight);
		};
		const buttons = new Map();
		for (const element of document.querySelectorAll("a, button, [role=button], input[type=submit], [class*=btn], [class*=button]")) {
			if (!visible(element)) continue;
			const style = getComputedStyle(element);
			const rect = element.getBoundingClientRect();
			const fill = hex(style.backgroundColor);
			if (fill && chroma(fill) >= 0.18) buttons.set(fill, (buttons.get(fill) ?? 0) + rect.width * rect.height);
			add(fill, rect.width * rect.height * 4);
			add(hex(style.color), (element.textContent?.trim().length ?? 0) * 40);
		}
		for (const element of [...document.body.querySelectorAll("*")].slice(0, 4000)) {
			const rect = element.getBoundingClientRect();
			if (rect.top > 4000 || rect.width * rect.height < 16) continue;
			const style = getComputedStyle(element);
			add(hex(style.backgroundColor), Math.min(rect.width * rect.height, 400000));
			if (element.childElementCount === 0 && element.textContent?.trim()) add(hex(style.color), element.textContent.trim().length * 10);
		}
		add(hex(document.querySelector("meta[name=theme-color]")?.content), 200000);
		const palette = [];
		for (const [color] of [...weights].sort((a, b) => b[1] - a[1])) {
			if (palette.every((other) => distance(other, color) > 60)) palette.push(color);
			if (palette.length === 6) break;
		}
		const button = [...buttons].sort((a, b) => b[1] - a[1])[0]?.[0];
		const heading = document.querySelector("h1, h2");
		const name =
			document.querySelector("meta[property='og:site_name']")?.content ||
			document.title.split(/[|\-–—·:]/)[0].trim() ||
			location.hostname.replace(/^www\./, "");
		return {
			url: location.href,
			name,
			background,
			foreground,
			primary: button ?? palette[0] ?? null,
			palette,
			fonts: { body: family(body.fontFamily), heading: heading ? family(getComputedStyle(heading).fontFamily) : null },
			logo: logo(),
			icon: icon(),
		};
	};
	const run = () =>
		setTimeout(async () => {
			try {
				await document.fonts?.ready;
				await invoke(collect(), null);
			} catch (error) {
				await invoke(null, String(error?.message ?? error));
			}
		}, 1500);
	if (document.readyState === "complete") run();
	else addEventListener("load", run, { once: true });
})();
