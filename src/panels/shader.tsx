import { useEffect, useRef, useState } from "react";
import { MinusIcon, PlusIcon, Trash2Icon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { readShader, SHADERS, shaderProps, shaderStill } from "@/canvas/shaders";
import { t } from "@/lib/i18n";

export const SHADER_PRESETS: { name: string; label: string }[] = [
	{ name: "mesh-gradient", label: t("Mesh gradient") },
	{ name: "grain-gradient", label: t("Grain gradient") },
	{ name: "waves", label: t("Waves") },
	{ name: "perlin-noise", label: t("Perlin noise") },
	{ name: "dot-grid", label: t("Dot grid") },
	{ name: "metaballs", label: t("Metaballs") },
	{ name: "god-rays", label: t("God rays") },
	{ name: "warp", label: t("Warp") },
	{ name: "swirl", label: t("Swirl") },
	{ name: "neuro-noise", label: t("Neuro noise") },
];

const HIDDEN = new Set(["fit", "rotation", "offsetX", "offsetY", "originX", "originY", "worldWidth", "worldHeight", "frame"]);
const RANGES: Record<string, [number, number, number]> = { speed: [0, 3, 0.05], scale: [0.1, 4, 0.05] };

function Thumb({ name, active, label, onPick }: { name: string; active: boolean; label: string; onPick: () => void }) {
	const [url, setUrl] = useState("");
	useEffect(() => {
		const shader = readShader(name, null);
		if (shader) void shaderStill(shader, 64, 40).then(setUrl);
	}, [name]);
	return (
		<button
			type="button"
			title={label}
			aria-label={label}
			aria-pressed={active}
			onClick={onPick}
			className="aspect-[8/5] overflow-hidden rounded-md bg-muted ring-1 ring-foreground/15 aria-pressed:ring-2 aria-pressed:ring-primary"
		>
			{url && <img src={url} alt="" className="size-full object-cover" />}
		</button>
	);
}

export function ShaderControls({
	name,
	json,
	element,
	onChange,
}: {
	name: string | null;
	json: string | null;
	element: () => HTMLElement | null;
	onChange: (attrs: Record<string, string | null>) => void;
}) {
	const shader = name ? SHADERS[name] : undefined;
	const [props, setProps] = useState(() => shaderProps(json));
	const timer = useRef(0);

	useEffect(() => setProps(shaderProps(json)), [json]);
	useEffect(() => () => clearTimeout(timer.current), []);

	const gallery = (
		<div className="grid grid-cols-5 gap-1.5">
			{SHADER_PRESETS.map((preset) => (
				<Thumb
					key={preset.name}
					name={preset.name}
					label={preset.label}
					active={preset.name === name}
					onPick={() => preset.name !== name && onChange({ "data-shader": preset.name, "data-shader-props": null })}
				/>
			))}
		</div>
	);

	if (!name || !shader)
		return (
			<section className="flex flex-col gap-2">
				<h3 className="text-[13px] font-medium text-muted-foreground">{t("Shader")}</h3>
				{gallery}
			</section>
		);

	const params = { ...shader.params, ...props };
	const max = Number(/u_colors\[(\d+)\]/.exec(shader.fragment)?.[1] ?? 0);

	const set = (key: string, value: unknown, delay = 250) => {
		const next = { ...props, [key]: value };
		if (JSON.stringify(shader.params[key]) === JSON.stringify(value)) delete next[key];
		const text = Object.keys(next).length > 0 ? JSON.stringify(next) : null;
		setProps(next);
		const target = element();
		if (text) target?.setAttribute("data-shader-props", text);
		else target?.removeAttribute("data-shader-props");
		clearTimeout(timer.current);
		timer.current = window.setTimeout(() => onChange({ "data-shader-props": text }), delay);
	};

	const swatch = (label: string, color: string, write: (value: string) => void, key: string) => (
		<label key={key} title={label} className="relative size-7 shrink-0 cursor-pointer rounded-md ring-1 ring-foreground/15" style={{ background: color }}>
			<input
				type="color"
				aria-label={label}
				value={color.slice(0, 7)}
				onChange={(event) => write(event.target.value)}
				className="absolute inset-0 size-full cursor-pointer opacity-0"
			/>
		</label>
	);

	const rows = Object.entries(params).flatMap(([key, value]) => {
		if (HIDDEN.has(key) || key === "colors") return [];
		const label = t(
			key
				.replace(/([A-Z0-9])/g, " $1")
				.replace(/^./, (first) => first.toUpperCase())
				.replace(/ (\w)/g, (_match, letter: string) => ` ${letter.toLowerCase()}`),
		);
		let control = null;
		if (typeof value === "string" && shader.enums?.[key]) {
			control = (
				<Select value={value} onValueChange={(next) => set(key, String(next), 0)}>
					<SelectTrigger size="sm" className="w-full">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{Object.keys(shader.enums[key]).map((option) => (
							<SelectItem key={option} value={option}>
								{option}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			);
		} else if (typeof value === "string" && key.startsWith("color")) {
			control = swatch(label, value, (next) => set(key, next), key);
		} else if (typeof value === "boolean") {
			control = <Switch size="sm" checked={value} onCheckedChange={(checked) => set(key, checked, 0)} aria-label={label} />;
		} else if (typeof value === "number") {
			const base = Number(shader.params[key]);
			const integer = Number.isInteger(base) && base >= 2;
			let range: [number, number, number] = [0, 1, 0.01];
			if (RANGES[key]) range = RANGES[key];
			else if (integer) range = [0, Math.max(base * 3, 10), 1];
			else if (base > 1) range = [0, base * 3, 0.01];
			control = (
				<div className="flex items-center gap-2">
					<input
						type="range"
						aria-label={label}
						min={range[0]}
						max={Math.max(range[1], value)}
						step={range[2]}
						value={value}
						onChange={(event) => set(key, Number(event.target.value))}
						className="h-1 min-w-0 flex-1 cursor-pointer accent-primary"
					/>
					<span className="w-9 text-right font-mono text-[11px] text-muted-foreground tabular-nums">{integer ? value : value.toFixed(2)}</span>
				</div>
			);
		}
		if (!control) return [];
		return [
			<div key={key} className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-x-3 text-xs">
				<span className="truncate text-muted-foreground">{label}</span>
				{control}
			</div>,
		];
	});

	const colors = Array.isArray(params.colors) ? (params.colors as string[]) : null;

	return (
		<section className="flex flex-col gap-2.5">
			<div className="flex items-center gap-1">
				<h3 className="flex-1 text-[13px] font-medium text-muted-foreground">{t("Shader")}</h3>
				<Button
					variant="ghost"
					size="icon-xs"
					aria-label={t("Remove shader")}
					onClick={() => onChange({ "data-shader": null, "data-shader-props": null })}
				>
					<Trash2Icon />
				</Button>
			</div>
			{gallery}
			{colors && (
				<div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-x-3 text-xs">
					<span className="text-muted-foreground">{t("Colors")}</span>
					<div className="flex flex-wrap items-center gap-1.5">
						{colors.map((color, index) =>
							swatch(
								t("Color {number}", { number: index + 1 }),
								color,
								(next) =>
									set(
										"colors",
										colors.map((item, position) => (position === index ? next : item)),
									),
								`${index}`,
							),
						)}
						{colors.length > 1 && (
							<Button variant="ghost" size="icon-xs" aria-label={t("Remove a color")} onClick={() => set("colors", colors.slice(0, -1), 0)}>
								<MinusIcon />
							</Button>
						)}
						{colors.length < max && (
							<Button
								variant="ghost"
								size="icon-xs"
								aria-label={t("Add a color")}
								onClick={() => set("colors", [...colors, colors[colors.length - 1] ?? "#ffffff"], 0)}
							>
								<PlusIcon />
							</Button>
						)}
					</div>
				</div>
			)}
			{rows}
		</section>
	);
}
