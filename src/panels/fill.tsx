import { useEffect, useRef, useState } from "react";
import { PlusIcon, Trash2Icon, XIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { calculate } from "@/panels/layers";
import { t } from "@/lib/i18n";

type Kind = "from" | "via" | "to";
type Stop = { kind: Kind; color: string; position: number };

const KINDS: Kind[] = ["from", "via", "to"];
const DEFAULT_POSITIONS: Record<Kind, number> = { from: 0, via: 50, to: 100 };
const DIRECTIONS: Record<string, number> = { t: 0, tr: 45, r: 90, br: 135, b: 180, bl: 225, l: 270, tl: 315 };
const DIRECTION = /^(-?)bg-(linear|gradient)-(?:to-(t|tr|r|br|b|bl|l|tl)|(\d+))$/;
const STOP = /^(from|via|to)-(.+)$/;
const POSITION = /^\d+(\.\d+)?%$/;
const INSET_SIZES = ["none", "2xs", "xs", "sm"];
const INSET = /^inset-shadow-(none|2xs|xs|sm|\[.+\])$/;
const STOP_TEXT: Record<Kind, { stop: string; color: string; hex: string; at: (position: number) => string }> = {
	from: { stop: t("from stop"), color: t("From color"), hex: t("from hex"), at: (position) => t("from {position}%", { position }) },
	via: { stop: t("via stop"), color: t("Via color"), hex: t("via hex"), at: (position) => t("via {position}%", { position }) },
	to: { stop: t("to stop"), color: t("To color"), hex: t("to hex"), at: (position) => t("to {position}%", { position }) },
};

function hex(color: string) {
	const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
	if (!context || !color) return "#000000";
	context.fillStyle = color;
	context.fillRect(0, 0, 1, 1);
	const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
	return `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

export function FillControls({ className, element, onChange }: { className: string; element: () => HTMLElement | null; onChange: (value: string) => void }) {
	const classes = className.split(/\s+/).filter(Boolean);
	const direction = classes.map((name) => DIRECTION.exec(name)).find(Boolean);
	const inset = classes.find((name) => INSET.test(name));
	const bar = useRef<HTMLDivElement>(null);
	const [active, setActive] = useState<Kind>("from");
	const timer = useRef(0);
	const [stops, setStops] = useState<Stop[]>([]);
	const angle = direction ? (direction[3] ? DIRECTIONS[direction[3]] : Number(direction[4]) * (direction[1] ? -1 : 1)) : 90;

	useEffect(() => {
		const target = element();
		const style = target ? getComputedStyle(target) : null;
		setStops(
			KINDS.flatMap((kind) => {
				const color = classes.find((name) => name.startsWith(`${kind}-`) && !POSITION.test(name.slice(kind.length + 1)));
				if (!color) return [];
				const position = classes.find((name) => name.startsWith(`${kind}-`) && POSITION.test(name.slice(kind.length + 1)));
				return [
					{
						kind,
						color: /^\[#[0-9a-f]{3,8}\]$/i.test(color.slice(kind.length + 1))
							? color.slice(kind.length + 2, -1)
							: style?.getPropertyValue(`--tw-gradient-${kind}`).trim() || "#000000",
						position: position ? parseFloat(position.slice(kind.length + 1)) : DEFAULT_POSITIONS[kind],
					},
				];
			}),
		);
	}, [className]);

	const write = (next: { angle?: number; stops?: Stop[]; colors?: Partial<Record<Kind, string>>; remove?: boolean }) => {
		const kept = classes.filter((name) => !DIRECTION.test(name) && !STOP.test(name));
		if (next.remove) return onChange(kept.join(" "));
		const value = (((next.angle ?? angle) % 360) + 360) % 360;
		const added = [`bg-linear-${Math.round(value)}`];
		for (const stop of next.stops ?? stops) {
			const color = next.colors?.[stop.kind];
			const original = classes.find((name) => name.startsWith(`${stop.kind}-`) && !POSITION.test(name.slice(stop.kind.length + 1)));
			added.push(color ? `${stop.kind}-[${color}]` : (original ?? `${stop.kind}-[${hex(stop.color)}]`));
			if (Math.round(stop.position) !== DEFAULT_POSITIONS[stop.kind]) added.push(`${stop.kind}-${Math.round(stop.position)}%`);
		}
		onChange([...kept, ...added].join(" "));
	};

	const drag = (kind: Kind, start: number) => {
		let latest = stops;
		const move = (event: PointerEvent) => {
			const rect = bar.current?.getBoundingClientRect();
			if (!rect || Math.abs(event.clientX - start) < 3) return;
			const position = Math.min(100, Math.max(0, ((event.clientX - rect.left) / rect.width) * 100));
			latest = latest.map((stop) => (stop.kind === kind ? { ...stop, position } : stop));
			setStops(latest);
		};
		const up = () => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", up);
			if (latest !== stops) write({ stops: latest });
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", up);
	};

	const insetRow = (
		<div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-x-3 text-xs">
			<span className="text-muted-foreground">{t("Inner shadow")}</span>
			<Select
				value={inset?.replace("inset-shadow-", "") ?? "none"}
				onValueChange={(size) => {
					const kept = classes.filter((name) => !INSET.test(name));
					onChange([...kept, ...(size === "none" ? [] : [`inset-shadow-${size}`])].join(" "));
				}}
			>
				<SelectTrigger size="sm" className="w-full">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{[...new Set([...INSET_SIZES, inset?.replace("inset-shadow-", "") ?? "none"])].map((size) => (
						<SelectItem key={size} value={size}>
							{size === "none" ? t("None") : size}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</div>
	);

	if (!direction || stops.length === 0) {
		return (
			<section className="flex flex-col gap-2">
				<h3 className="text-[13px] font-medium text-muted-foreground">{t("Gradient")}</h3>
				<Button
					variant="outline"
					size="sm"
					className="w-fit"
					onClick={() => {
						const background = element() ? getComputedStyle(element() as HTMLElement).backgroundColor : "";
						const from = background && background !== "rgba(0, 0, 0, 0)" ? hex(background) : "#6366f1";
						write({
							angle: 90,
							stops: [
								{ kind: "from", color: from, position: 0 },
								{ kind: "to", color: "#ec4899", position: 100 },
							],
							colors: { from, to: "#ec4899" },
						});
					}}
				>
					<PlusIcon />
					{t("Add gradient")}
				</Button>
				{insetRow}
			</section>
		);
	}

	const selected = stops.find((stop) => stop.kind === active) ?? stops[0];
	const preview = `linear-gradient(90deg, ${[...stops]
		.sort((a, b) => a.position - b.position)
		.map((stop) => `${stop.color} ${stop.position}%`)
		.join(", ")})`;

	return (
		<section className="flex flex-col gap-2.5">
			<div className="flex items-center gap-1">
				<h3 className="flex-1 text-[13px] font-medium text-muted-foreground">{t("Gradient")}</h3>
				{stops.some((stop) => stop.kind === "via") && (
					<Button
						variant="ghost"
						size="icon-xs"
						aria-label={t("Remove the middle stop")}
						onClick={() => write({ stops: stops.filter((stop) => stop.kind !== "via") })}
					>
						<XIcon />
					</Button>
				)}
				{!stops.some((stop) => stop.kind === "via") && (
					<Button
						variant="ghost"
						size="icon-xs"
						aria-label={t("Add a middle stop")}
						onClick={() => {
							const color = hex(getComputedStyle(element() ?? document.body).getPropertyValue("--tw-gradient-from") || "#ffffff");
							write({ stops: [...stops, { kind: "via", color, position: 50 }], colors: { via: color } });
						}}
					>
						<PlusIcon />
					</Button>
				)}
				<Button variant="ghost" size="icon-xs" aria-label={t("Remove gradient")} onClick={() => write({ remove: true })}>
					<Trash2Icon />
				</Button>
			</div>
			<div ref={bar} className="relative mx-2 h-6 rounded-md ring-1 ring-foreground/15" style={{ background: preview }}>
				{stops.map((stop) => (
					<button
						key={stop.kind}
						type="button"
						aria-label={STOP_TEXT[stop.kind].stop}
						title={STOP_TEXT[stop.kind].at(Math.round(stop.position))}
						data-active={stop.kind === selected.kind || undefined}
						className="absolute top-1/2 size-4 -translate-1/2 cursor-ew-resize rounded-full shadow-md ring-2 ring-white/60 data-active:size-5 data-active:ring-white"
						style={{ left: `${stop.position}%`, background: stop.color }}
						onPointerDown={(event) => {
							event.preventDefault();
							setActive(stop.kind);
							drag(stop.kind, event.clientX);
						}}
						onDragStart={(event) => event.preventDefault()}
					/>
				))}
			</div>
			<div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-x-3 text-xs">
				<span className="text-muted-foreground">{STOP_TEXT[selected.kind].color}</span>
				<div className="flex items-center gap-2">
					<label className="relative size-7 shrink-0 cursor-pointer rounded-md ring-1 ring-foreground/15" style={{ background: selected.color }}>
						<input
							type="color"
							aria-label={STOP_TEXT[selected.kind].color}
							key={selected.kind}
							defaultValue={hex(selected.color)}
							onChange={(event) => {
								const value = event.target.value;
								clearTimeout(timer.current);
								timer.current = window.setTimeout(() => write({ colors: { [selected.kind]: value } }), 250);
							}}
							className="absolute inset-0 size-full cursor-pointer opacity-0"
						/>
					</label>
					<Input
						key={`${selected.kind}${selected.color}`}
						aria-label={STOP_TEXT[selected.kind].hex}
						defaultValue={hex(selected.color)}
						className="h-7 font-mono text-xs focus-visible:border-input focus-visible:ring-0"
						onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
						onBlur={(event) => {
							const value = event.target.value.trim().replace(/^#?/, "#").toLowerCase();
							if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(value) && value !== hex(selected.color))
								write({ colors: { [selected.kind]: value } });
							else event.target.value = hex(selected.color);
						}}
					/>
				</div>
			</div>
			<div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-x-3 text-xs">
				<label htmlFor="gradient-angle" className="text-muted-foreground">
					{t("Angle")}
				</label>
				<Input
					key={angle}
					id="gradient-angle"
					defaultValue={`${angle}°`}
					className="h-7 font-mono text-xs focus-visible:border-input focus-visible:ring-0"
					onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
					onBlur={(event) => {
						const value = parseFloat(calculate(event.target.value.replace("°", "").trim()));
						if (Number.isFinite(value) && value !== angle) write({ angle: value });
						else event.target.value = `${angle}°`;
					}}
				/>
			</div>
			{insetRow}
		</section>
	);
}
