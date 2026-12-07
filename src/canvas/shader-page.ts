import type { ShaderMount } from "@paper-design/shaders";
import { mountShader, readShader } from "./shaders";

const mounted = new Map<HTMLElement, { key: string; mount: Promise<ShaderMount | null> }>();

const sync = () => {
	for (const [element, entry] of mounted) {
		const shader = readShader(element.getAttribute("data-shader"), element.getAttribute("data-shader-props"));
		if (element.isConnected && shader?.key === entry.key) continue;
		void entry.mount.then((mount) => mount?.dispose());
		mounted.delete(element);
	}
	for (const element of document.querySelectorAll<HTMLElement>("[data-shader]")) {
		if (mounted.has(element)) continue;
		const shader = readShader(element.getAttribute("data-shader"), element.getAttribute("data-shader-props"));
		if (shader) mounted.set(element, { key: shader.key, mount: mountShader(element, shader).catch(() => null) });
	}
};

sync();
new MutationObserver(sync).observe(document.documentElement, {
	subtree: true,
	childList: true,
	attributes: true,
	attributeFilter: ["data-shader", "data-shader-props"],
});
