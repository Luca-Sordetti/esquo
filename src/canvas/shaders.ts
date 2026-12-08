import {
	colorPanelsFragmentShader,
	defaultObjectSizing,
	defaultPatternSizing,
	DitheringShapes,
	ditheringFragmentShader,
	DitheringTypes,
	dotGridFragmentShader,
	DotGridShapes,
	dotOrbitFragmentShader,
	getShaderColorFromString,
	getShaderNoiseTexture,
	godRaysFragmentShader,
	grainGradientFragmentShader,
	GrainGradientShapes,
	meshGradientFragmentShader,
	metaballsFragmentShader,
	neuroNoiseFragmentShader,
	perlinNoiseFragmentShader,
	PulsingBorderAspectRatios,
	pulsingBorderFragmentShader,
	ShaderFitOptions,
	ShaderMount,
	simplexNoiseFragmentShader,
	smokeRingFragmentShader,
	spiralFragmentShader,
	staticMeshGradientFragmentShader,
	staticRadialGradientFragmentShader,
	swirlFragmentShader,
	voronoiFragmentShader,
	WarpPatterns,
	warpFragmentShader,
	wavesFragmentShader,
} from "@paper-design/shaders";

type Params = Record<string, unknown>;

const OBJECT = defaultObjectSizing as Params;
const PATTERN = defaultPatternSizing as Params;

export const SHADERS: Record<string, { fragment: string; params: Params; enums?: Record<string, Record<string, number>>; rename?: Record<string, string> }> = {
	"mesh-gradient": {
		fragment: meshGradientFragmentShader,
		params: { ...OBJECT, speed: 1, colors: ["#e0eaff", "#241d9a", "#f75092", "#9f50d3"], distortion: 0.8, swirl: 0.1, grainMixer: 0, grainOverlay: 0 },
	},
	"static-mesh-gradient": {
		fragment: staticMeshGradientFragmentShader,
		params: {
			...OBJECT,
			rotation: 270,
			colors: ["#ffad0a", "#6200ff", "#e2a3ff", "#ff99fd"],
			positions: 2,
			waveX: 1,
			waveXShift: 0.6,
			waveY: 1,
			waveYShift: 0.21,
			mixing: 0.69,
			grainMixer: 0,
			grainOverlay: 0,
		},
	},
	"static-radial-gradient": {
		fragment: staticRadialGradientFragmentShader,
		params: {
			...OBJECT,
			colorBack: "#000000",
			colors: ["#00bbff", "#00ffe1", "#ffffff"],
			radius: 0.8,
			focalDistance: 0.99,
			focalAngle: 0,
			falloff: 0.24,
			mixing: 0.5,
			distortion: 0,
			distortionShift: 0,
			distortionFreq: 12,
			grainMixer: 0,
			grainOverlay: 0,
		},
	},
	"grain-gradient": {
		fragment: grainGradientFragmentShader,
		params: {
			...OBJECT,
			speed: 1,
			colorBack: "#000000",
			colors: ["#7300ff", "#eba8ff", "#00bfff", "#2a00ff"],
			softness: 0.5,
			intensity: 0.5,
			noise: 0.25,
			shape: "corners",
		},
		enums: { shape: GrainGradientShapes },
	},
	"smoke-ring": {
		fragment: smokeRingFragmentShader,
		params: {
			...OBJECT,
			scale: 0.8,
			speed: 0.5,
			colorBack: "#000000",
			colors: ["#ffffff"],
			noiseScale: 3,
			noiseIterations: 8,
			radius: 0.25,
			thickness: 0.65,
			innerShape: 0.7,
		},
	},
	"neuro-noise": {
		fragment: neuroNoiseFragmentShader,
		params: { ...PATTERN, speed: 1, colorFront: "#ffffff", colorMid: "#47a6ff", colorBack: "#000000", brightness: 0.05, contrast: 0.3 },
	},
	"dot-orbit": {
		fragment: dotOrbitFragmentShader,
		params: {
			...PATTERN,
			speed: 1.5,
			colorBack: "#000000",
			colors: ["#ffc96b", "#ff6200", "#ff2f00", "#421100", "#1a0000"],
			size: 1,
			sizeRange: 0,
			spreading: 1,
			stepsPerColor: 4,
		},
	},
	"dot-grid": {
		fragment: dotGridFragmentShader,
		params: {
			...PATTERN,
			colorBack: "#000000",
			colorFill: "#ffffff",
			colorStroke: "#ffaa00",
			size: 2,
			gapX: 32,
			gapY: 32,
			strokeWidth: 0,
			sizeRange: 0,
			opacityRange: 0,
			shape: "circle",
		},
		enums: { shape: DotGridShapes },
		rename: { size: "dotSize" },
	},
	"simplex-noise": {
		fragment: simplexNoiseFragmentShader,
		params: { ...PATTERN, scale: 0.6, speed: 0.5, colors: ["#4449CF", "#FFD1E0", "#F94446", "#FFD36B", "#FFFFFF"], stepsPerColor: 2, softness: 0 },
	},
	metaballs: {
		fragment: metaballsFragmentShader,
		params: { ...OBJECT, speed: 1, colorBack: "#000000", colors: ["#6e33cc", "#ff5500", "#ffc105", "#ffc800", "#f585ff"], count: 10, size: 0.83 },
	},
	"perlin-noise": {
		fragment: perlinNoiseFragmentShader,
		params: {
			...PATTERN,
			speed: 0.5,
			colorBack: "#632ad5",
			colorFront: "#fccff7",
			proportion: 0.35,
			softness: 0.1,
			octaveCount: 1,
			persistence: 1,
			lacunarity: 1.5,
		},
	},
	voronoi: {
		fragment: voronoiFragmentShader,
		params: {
			...PATTERN,
			scale: 0.5,
			speed: 0.5,
			colors: ["#ff8247", "#ffe53d"],
			stepsPerColor: 3,
			colorGlow: "#ffffff",
			colorGap: "#2e0000",
			distortion: 0.4,
			gap: 0.04,
			glow: 0,
		},
	},
	waves: {
		fragment: wavesFragmentShader,
		params: {
			...PATTERN,
			scale: 0.6,
			colorFront: "#ffbb00",
			colorBack: "#000000",
			shape: 0,
			frequency: 0.5,
			amplitude: 0.5,
			spacing: 1.2,
			proportion: 0.1,
			softness: 0,
		},
	},
	warp: {
		fragment: warpFragmentShader,
		params: {
			...PATTERN,
			speed: 1,
			colors: ["#121212", "#9470ff", "#121212", "#8838ff"],
			proportion: 0.45,
			softness: 1,
			distortion: 0.25,
			swirl: 0.8,
			swirlIterations: 10,
			shapeScale: 0.1,
			shape: "checks",
		},
		enums: { shape: WarpPatterns },
	},
	"god-rays": {
		fragment: godRaysFragmentShader,
		params: {
			...OBJECT,
			speed: 0.75,
			colorBack: "#000000",
			colorBloom: "#0000ff",
			colors: ["#a600ff6e", "#6200fff0", "#ffffff", "#33fff5"],
			density: 0.3,
			spotty: 0.3,
			midIntensity: 0.4,
			midSize: 0.2,
			intensity: 0.8,
			bloom: 0.4,
		},
	},
	spiral: {
		fragment: spiralFragmentShader,
		params: {
			...PATTERN,
			speed: 1,
			colorBack: "#001429",
			colorFront: "#79D1FF",
			density: 1,
			distortion: 0,
			strokeWidth: 0.5,
			strokeTaper: 0,
			strokeCap: 0,
			noise: 0,
			noiseFrequency: 0.3,
			softness: 0,
		},
	},
	swirl: {
		fragment: swirlFragmentShader,
		params: {
			...OBJECT,
			speed: 0.32,
			colorBack: "#330000",
			colors: ["#ffd1d1", "#ff8a8a", "#660000"],
			bandCount: 4,
			twist: 0.1,
			center: 0.2,
			proportion: 0.5,
			softness: 0,
			noiseFrequency: 0.4,
			noise: 0.2,
		},
	},
	dithering: {
		fragment: ditheringFragmentShader,
		params: { ...PATTERN, scale: 0.6, speed: 1, colorBack: "#000000", colorFront: "#00b2ff", shape: "sphere", type: "4x4", size: 2 },
		enums: { shape: DitheringShapes, type: DitheringTypes },
		rename: { size: "pxSize" },
	},
	"pulsing-border": {
		fragment: pulsingBorderFragmentShader,
		params: {
			...OBJECT,
			scale: 0.6,
			speed: 1,
			colorBack: "#000000",
			colors: ["#0dc1fd", "#d915ef", "#ff3f2ecc"],
			roundness: 0.25,
			thickness: 0.1,
			marginLeft: 0,
			marginRight: 0,
			marginTop: 0,
			marginBottom: 0,
			aspectRatio: "auto",
			softness: 0.75,
			intensity: 0.2,
			bloom: 0.25,
			spots: 4,
			spotSize: 0.5,
			pulse: 0.25,
			smoke: 0.3,
			smokeSize: 0.6,
		},
		enums: { aspectRatio: PulsingBorderAspectRatios },
	},
	"color-panels": {
		fragment: colorPanelsFragmentShader,
		params: {
			...OBJECT,
			scale: 0.8,
			speed: 0.5,
			colors: ["#ff9d00", "#fd4f30", "#809bff", "#6d2eff", "#333aff", "#f15cff", "#ffd557"],
			colorBack: "#000000",
			angle1: 0,
			angle2: 0,
			length: 1.1,
			edges: false,
			blur: 0,
			fadeIn: 1,
			fadeOut: 0.3,
			gradient: 0,
			density: 3,
		},
	},
};

export const SHADER_STYLE =
	":where([data-shader]){isolation:isolate;position:relative}[data-shader]>[data-shader-fill]{position:absolute;inset:0;z-index:-1;width:100%;height:100%;border-radius:inherit;pointer-events:none;object-fit:cover}";

let noise: Promise<HTMLImageElement> | null = null;

export type Shader = NonNullable<ReturnType<typeof readShader>>;

export function shaderProps(json: string | null | undefined): Params {
	try {
		const parsed = JSON.parse(json || "{}");
		if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
	} catch {
		return {};
	}
	return {};
}

export function readShader(name: string | null | undefined, json: string | null | undefined) {
	const shader = SHADERS[name ?? ""];
	if (!shader || !name) return null;
	const props = shaderProps(json);
	const params = { ...shader.params, ...props };
	const uniforms: Params = {};
	const max = Number(/u_colors\[(\d+)\]/.exec(shader.fragment)?.[1] ?? 0);
	for (const [key, value] of Object.entries(params)) {
		if (key === "speed" || key === "frame") continue;
		if (key === "colors" && Array.isArray(value)) {
			const colors = value.filter((color) => typeof color === "string").slice(0, max);
			uniforms.u_colors = colors.map((color) => getShaderColorFromString(color));
			uniforms.u_colorsCount = colors.length;
			continue;
		}
		let next = value;
		if (key === "fit") next = ShaderFitOptions[value as keyof typeof ShaderFitOptions] ?? 0;
		else if (typeof value === "string" && shader.enums?.[key]) next = shader.enums[key][value] ?? 0;
		else if (typeof value === "string" && key.startsWith("color")) next = getShaderColorFromString(value);
		const uniform = `u_${shader.rename?.[key] ?? key}`;
		if (
			(typeof next === "number" || typeof next === "boolean" || Array.isArray(next)) &&
			(key in OBJECT || new RegExp(`\\b${uniform}\\b`).test(shader.fragment))
		)
			uniforms[uniform] = next;
	}
	return {
		name,
		key: `${name}${JSON.stringify(props)}`,
		fragment: shader.fragment,
		uniforms,
		speed: Number(params.speed) || 0,
		frame: Number(params.frame) || 0,
		noise: shader.fragment.includes("u_noiseTexture"),
	};
}

export async function mountShader(host: HTMLElement, shader: Shader, options: { speed?: number; ratio?: number; preserve?: boolean } = {}) {
	const uniforms = { ...shader.uniforms };
	if (shader.noise) {
		noise ??= (async () => {
			const image = getShaderNoiseTexture() as HTMLImageElement;
			await image.decode();
			return image;
		})();
		uniforms.u_noiseTexture = await noise;
	}
	return new ShaderMount(
		host,
		shader.fragment,
		uniforms as ConstructorParameters<typeof ShaderMount>[2],
		{ preserveDrawingBuffer: options.preserve ?? false },
		options.speed ?? shader.speed,
		shader.frame,
		options.ratio ?? 2,
	);
}

function offscreenHost(width: number, height: number) {
	const host = document.createElement("div");
	host.setAttribute("aria-hidden", "true");
	Object.assign(host.style, {
		position: "fixed",
		left: "0",
		top: "0",
		width: `${Math.max(1, width)}px`,
		height: `${Math.max(1, height)}px`,
		opacity: "0",
		pointerEvents: "none",
		zIndex: "-1",
	});
	document.body.append(host);
	return host;
}

const stills = new Map<string, Promise<string>>();
let rendering: Promise<unknown> = Promise.resolve();

export function shaderStill(shader: Shader, width: number, height: number, ratio = 2) {
	const key = `${shader.key}|${Math.round(width)}x${Math.round(height)}@${ratio}`;
	const cached = stills.get(key);
	if (cached) return cached;
	const still = rendering.then(async () => {
		const host = offscreenHost(width, height);
		try {
			const mount = await mountShader(host, shader, { speed: 0, ratio, preserve: true });
			await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
			const url = mount.canvasElement.toDataURL("image/png");
			mount.dispose();
			return url;
		} catch {
			return "";
		} finally {
			host.remove();
		}
	});
	rendering = still;
	stills.set(key, still);
	if (stills.size > 64) stills.delete(stills.keys().next().value as string);
	return still;
}

export async function freezeShaders(root: HTMLElement, ratio = 2) {
	const frozen = await Promise.all(
		[...(root.matches("[data-shader]") ? [root] : []), ...root.querySelectorAll<HTMLElement>("[data-shader]")].map(async (element) => {
			const shader = readShader(element.getAttribute("data-shader"), element.getAttribute("data-shader-props"));
			if (!shader) return false;
			const url = await shaderStill(shader, element.offsetWidth, element.offsetHeight, ratio);
			if (!url) return false;
			const image = element.ownerDocument.createElement("img");
			image.alt = "";
			image.setAttribute("aria-hidden", "true");
			image.setAttribute("data-shader-fill", "");
			image.src = url;
			element.querySelector(":scope > [data-shader-fill]")?.remove();
			element.prepend(image);
			await image.decode().catch(() => undefined);
			return true;
		}),
	);
	return frozen.filter(Boolean).length;
}

type Live = {
	element: HTMLElement;
	key: string;
	mirror: HTMLCanvasElement;
	visible: () => boolean;
	shader: Shader;
	host?: HTMLElement;
	mount?: ShaderMount | Promise<ShaderMount | null>;
	still?: string;
};

const BUDGET = 8;
const lives = new Set<Live>();
let loop = 0;

function stop(live: Live) {
	const mount = live.mount;
	live.mount = undefined;
	if (mount instanceof Promise) void mount.then((resolved) => resolved?.dispose());
	else mount?.dispose();
	live.host?.remove();
	live.host = undefined;
}

function paintStill(live: Live) {
	const width = live.element.offsetWidth;
	const height = live.element.offsetHeight;
	const key = `${width}x${height}`;
	if (live.still === key) return;
	live.still = key;
	void shaderStill(live.shader, width, height).then((url) => {
		if (!url || live.still !== key || live.mount) return;
		const image = new Image();
		image.onload = () => {
			if (live.still !== key || live.mount) return;
			live.mirror.width = image.naturalWidth;
			live.mirror.height = image.naturalHeight;
			live.mirror.getContext("2d")?.drawImage(image, 0, 0);
		};
		image.src = url;
	});
}

function rebalance() {
	const animated = [...lives].filter((live) => live.shader.speed !== 0 && live.visible()).slice(0, BUDGET);
	for (const live of lives) {
		if (animated.includes(live)) {
			if (live.mount) continue;
			live.still = undefined;
			live.host = offscreenHost(live.element.offsetWidth, live.element.offsetHeight);
			const host = live.host;
			live.mount = mountShader(host, live.shader, { preserve: true })
				.then((mount) => {
					if (live.host === host) {
						live.mount = mount;
						return mount;
					}
					mount.dispose();
					return null;
				})
				.catch(() => null);
		} else {
			stop(live);
			paintStill(live);
		}
	}
	if (lives.size > 0 && !loop) loop = requestAnimationFrame(copy);
}

function copy() {
	loop = 0;
	if (lives.size === 0) return;
	for (const live of lives) {
		if (!live.mount) paintStill(live);
		if (!live.mount || live.mount instanceof Promise || !live.host) continue;
		const width = live.element.offsetWidth;
		const height = live.element.offsetHeight;
		if (live.host.offsetWidth !== width || live.host.offsetHeight !== height) {
			live.host.style.width = `${Math.max(1, width)}px`;
			live.host.style.height = `${Math.max(1, height)}px`;
		}
		const source = live.mount.canvasElement;
		if (source.width === 0 || source.height === 0) continue;
		if (live.mirror.width !== source.width || live.mirror.height !== source.height) {
			live.mirror.width = source.width;
			live.mirror.height = source.height;
		}
		live.mirror.getContext("2d")?.drawImage(source, 0, 0);
	}
	loop = requestAnimationFrame(copy);
}

export function attachShaders(root: Document | ShadowRoot, frame: Element) {
	let visible = true;
	const own = new Map<HTMLElement, Live>();
	const target = root instanceof ShadowRoot ? (root.getElementById("root") ?? root) : root.body;
	const owner = root instanceof ShadowRoot ? document : root;
	const sync = () => {
		const found = new Set(root.querySelectorAll<HTMLElement>("[data-shader]"));
		const stale: Live[] = [];
		for (const [element, live] of own) {
			const shader = found.has(element) ? readShader(element.getAttribute("data-shader"), element.getAttribute("data-shader-props")) : null;
			if (shader?.key === live.key && live.mirror.parentElement === element) continue;
			if (shader?.name === live.shader.name && live.mirror.parentElement === element) {
				live.key = shader.key;
				live.shader = shader;
				live.still = undefined;
				if (live.mount && !(live.mount instanceof Promise)) {
					live.mount.setUniforms(shader.uniforms as Parameters<ShaderMount["setUniforms"]>[0]);
					live.mount.setSpeed(shader.speed);
				} else stop(live);
				continue;
			}
			own.delete(element);
			stale.push(live);
		}
		for (const element of found) {
			if (own.has(element)) continue;
			const shader = readShader(element.getAttribute("data-shader"), element.getAttribute("data-shader-props"));
			if (!shader) continue;
			const reused = stale.findIndex((live) => live.key === shader.key);
			const live: Live =
				reused >= 0 ? stale.splice(reused, 1)[0] : { element, key: shader.key, mirror: owner.createElement("canvas"), shader, visible: () => visible };
			live.element = element;
			live.mirror.setAttribute("data-shader-fill", "");
			live.mirror.setAttribute("aria-hidden", "true");
			element.querySelector(":scope > [data-shader-fill]")?.remove();
			element.prepend(live.mirror);
			own.set(element, live);
			lives.add(live);
		}
		for (const live of stale) {
			stop(live);
			live.mirror.remove();
			lives.delete(live);
		}
		rebalance();
	};
	const observer = new MutationObserver((records) => {
		if (
			records.some(
				(record) =>
					record.type === "attributes" ||
					[...record.addedNodes, ...record.removedNodes].some((node) => !(node as Element).hasAttribute?.("data-shader-fill")),
			)
		)
			sync();
	});
	observer.observe(target, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-shader", "data-shader-props"] });
	const intersection = new IntersectionObserver(([entry]) => {
		visible = entry?.isIntersecting ?? true;
		rebalance();
	});
	intersection.observe(frame);
	sync();
	return () => {
		observer.disconnect();
		intersection.disconnect();
		for (const live of own.values()) {
			stop(live);
			live.mirror.remove();
			lives.delete(live);
		}
		rebalance();
	};
}
