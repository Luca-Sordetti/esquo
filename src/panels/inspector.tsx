import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import {
	AlignCenterIcon,
	AlignJustifyIcon,
	AlignLeftIcon,
	AlignRightIcon,
	ArrowDownIcon,
	ArrowRightIcon,
	Maximize2Icon,
	RulerIcon,
	SquareRoundCornerIcon,
	WrapTextIcon,
} from "lucide-react";
import { PlusIcon } from "@/components/icons";
import { frameContent } from "@/canvas/geometry";
import { addFlexLayout } from "@/canvas/commands";
import {
	activeVariant,
	baseClass,
	colorName,
	colorTest,
	DISPLAYS,
	fontFamilyTest,
	groups,
	radiusClass,
	round,
	setClasses,
	SHADOWS,
	sized,
	spacing,
	spacingUnit,
	textSizeClass,
	textSizeTest,
	toHex,
	TRACKING,
	WEIGHTS,
	type Tokens,
} from "@/canvas/classes";
import { calculate } from "@/panels/layers";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useStore } from "@/lib/store";
import { t } from "@/lib/i18n";

const PROPERTIES = [
	"display",
	"position",
	"flexDirection",
	"flexWrap",
	"justifyContent",
	"alignItems",
	"rowGap",
	"columnGap",
	"paddingTop",
	"paddingRight",
	"paddingBottom",
	"paddingLeft",
	"marginTop",
	"marginRight",
	"marginBottom",
	"marginLeft",
	"minWidth",
	"maxWidth",
	"minHeight",
	"maxHeight",
	"opacity",
	"borderTopLeftRadius",
	"borderTopRightRadius",
	"borderBottomRightRadius",
	"borderBottomLeftRadius",
	"gridTemplateColumns",
	"overflow",
	"borderTopWidth",
	"borderRightWidth",
	"borderBottomWidth",
	"borderLeftWidth",
	"borderTopColor",
	"backgroundColor",
	"color",
	"fontFamily",
	"fontSize",
	"fontWeight",
	"lineHeight",
	"letterSpacing",
	"textAlign",
	"boxShadow",
] as const;

type Measured = Record<(typeof PROPERTIES)[number], string> & { width: number; height: number; parentDisplay: string; parentDirection: string; screen: number };

export type StyleTarget = { root: string; id: string; part: string | null; className: string; element: () => HTMLElement | null };

const ALIGN = ["start", "center", "end"] as const;
const JUSTIFY: Record<string, string> = { "flex-start": "start", start: "start", normal: "start", center: "center", "flex-end": "end", end: "end" };
const ITEMS: Record<string, string> = {
	"flex-start": "start",
	start: "start",
	center: "center",
	"flex-end": "end",
	end: "end",
	normal: "stretch",
	stretch: "stretch",
};
const TEXT_ALIGN: Record<string, string> = { start: "left", end: "right" };
const SPREAD: Record<string, string> = { "space-between": "between", "space-around": "around", "space-evenly": "evenly" };
const DISPLAY_LABELS: Record<string, string> = {
	block: t("Block"),
	flex: t("Flex"),
	grid: t("Grid"),
	inline: t("Inline"),
	"inline-block": t("Inline block"),
	"inline-flex": t("Inline flex"),
	hidden: t("Hidden"),
};
const POSITIONS = ["static", "relative", "absolute", "fixed", "sticky"];
const SIZE_MODES: Record<string, string> = { auto: t("Auto"), fixed: t("Fixed"), hug: t("Hug"), fill: t("Fill") };
const SPREAD_LABELS: Record<string, string> = { packed: t("Packed"), between: t("Space between"), around: t("Space around"), evenly: t("Space evenly") };
const LIMITS = [
	{ prefix: "min-w", property: "minWidth", css: "min-width", label: t("Min W") },
	{ prefix: "max-w", property: "maxWidth", css: "max-width", label: t("Max W") },
	{ prefix: "min-h", property: "minHeight", css: "min-height", label: t("Min H") },
	{ prefix: "max-h", property: "maxHeight", css: "max-height", label: t("Max H") },
] as const;
const MARGIN_SIDES = ["yt", "xr", "yb", "xl"];
const CORNERS = ["tl", "tr", "br", "bl"] as const;
const CORNER_LABELS = ["↖", "↗", "↘", "↙"];
const CORNER_PROPERTIES = ["border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius"];
const SECTION = "flex flex-col gap-2";
const HEADING = "text-[13px] font-medium text-muted-foreground";
const ROW = "grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-x-3 text-xs";

function useMeasured(targets: StyleTarget[]) {
	const [measured, setMeasured] = useState<(Measured | null)[]>([]);
	const key = targets.map((target) => `${target.root}\t${target.id}\t${target.part ?? ""}`).join("\n");

	useEffect(() => {
		const list = key.split("\n").map((line) => line.split("\t"));
		const roots = [...new Set(list.map(([root]) => root))];
		const observed = new Map<string, Node>();
		let frame = 0;
		const observer = new MutationObserver(schedule);
		const read = () => {
			frame = 0;
			setMeasured(
				list.map(([root, id, part]) => {
					const content = frameContent(root);
					const element = content?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"][data-node="${CSS.escape(part || id)}"]`);
					if (!element) return null;
					const style = getComputedStyle(element);
					const parent = element.parentElement ? getComputedStyle(element.parentElement) : null;
					return {
						...(Object.fromEntries(PROPERTIES.map((name) => [name, style[name]])) as Record<(typeof PROPERTIES)[number], string>),
						width: element.offsetWidth,
						height: element.offsetHeight,
						parentDisplay: parent?.display ?? "block",
						parentDirection: parent?.flexDirection ?? "row",
						screen: content?.getElementById("root")?.offsetWidth ?? 0,
					};
				}),
			);
			if (roots.every((root) => observed.get(root) && observed.get(root) === frameContent(root))) return;
			observer.disconnect();
			observed.clear();
			for (const root of roots) {
				const content = frameContent(root);
				const wrapper = document.querySelector<HTMLElement>(`[data-frame="${CSS.escape(root)}"]`);
				if (wrapper) observer.observe(wrapper, { subtree: true, childList: true });
				if (!content) continue;
				observed.set(root, content);
				observer.observe(content, { subtree: true, childList: true, attributes: true, characterData: true });
			}
		};
		function schedule() {
			if (!frame) frame = requestAnimationFrame(read);
		}
		read();
		document.addEventListener("load", schedule, true);
		return () => {
			observer.disconnect();
			cancelAnimationFrame(frame);
			document.removeEventListener("load", schedule, true);
		};
	}, [key]);

	return measured;
}

function NumberField({
	label,
	value,
	unit,
	min = 0,
	max = Infinity,
	step = 1,
	placeholder = t("Mixed"),
	onPreview,
	onCommit,
	onClear,
}: {
	label: ReactNode;
	value: number | null;
	unit?: string;
	min?: number;
	max?: number;
	step?: number;
	placeholder?: string;
	onPreview?: (value: number | null) => void;
	onCommit: (value: number) => void;
	onClear?: () => void;
}) {
	const format = (number: number | null) => (number === null ? "" : String(round(number)));
	const [text, setText] = useState(format(value));
	const input = useRef<HTMLInputElement>(null);
	const clamp = (number: number) => Math.min(max, Math.max(min, round(number)));

	useEffect(() => {
		if (document.activeElement !== input.current) setText(format(value));
	}, [value]);

	const commit = (number: number) => {
		setText(format(number));
		if (number !== value) onCommit(number);
	};

	const scrub = (event: ReactPointerEvent) => {
		if (event.button !== 0) return;
		event.preventDefault();
		const start = event.clientX;
		const base = value ?? 0;
		let latest = base;
		let moved = false;
		document.body.style.cursor = "ew-resize";
		const move = (move: PointerEvent) => {
			const distance = move.clientX - start;
			if (!moved && Math.abs(distance) < 3) return;
			moved = true;
			let factor = 1;
			if (move.shiftKey) factor = 10;
			else if (move.altKey) factor = 0.1;
			latest = clamp(base + Math.round(distance) * step * factor);
			setText(format(latest));
			onPreview?.(latest);
		};
		const stop = (keep: boolean) => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", up);
			window.removeEventListener("keydown", key, true);
			document.body.style.cursor = "";
			if (!moved) return;
			if (keep && latest !== value) return onCommit(latest);
			setText(format(value));
			onPreview?.(null);
		};
		const up = () => stop(true);
		const key = (key: KeyboardEvent) => {
			if (key.key !== "Escape") return;
			key.preventDefault();
			key.stopImmediatePropagation();
			stop(false);
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", up);
		window.addEventListener("keydown", key, true);
	};

	return (
		<label className="flex h-7 min-w-0 items-center rounded-md border border-input text-xs dark:bg-input/30">
			<span
				onPointerDown={scrub}
				className="flex h-full min-w-7 shrink-0 cursor-ew-resize items-center justify-center px-1.5 text-muted-foreground select-none [&_svg]:size-3.5"
			>
				{label}
			</span>
			<input
				ref={input}
				value={text}
				placeholder={placeholder}
				onChange={(event) => setText(event.target.value)}
				onKeyDown={(event) => {
					if (event.key === "Enter") event.currentTarget.blur();
					if (event.key === "Escape") {
						setText(format(value));
						event.currentTarget.blur();
					}
					if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
					event.preventDefault();
					const direction = event.key === "ArrowUp" ? 1 : -1;
					commit(clamp((value ?? 0) + direction * step * (event.shiftKey ? 10 : 1)));
				}}
				onBlur={() => {
					if (!text.trim() && onClear && value !== null) return onClear();
					const number = parseFloat(calculate(text.trim()));
					if (Number.isFinite(number)) commit(clamp(number));
					else setText(format(value));
				}}
				className="h-full w-full min-w-0 bg-transparent font-mono tabular-nums outline-none placeholder:text-muted-foreground"
			/>
			{unit && <span className="pr-2 text-muted-foreground">{unit}</span>}
		</label>
	);
}

function ColorField({
	label,
	value,
	name,
	tokens,
	onPick,
}: {
	label: string;
	value: string | null;
	name: string | null;
	tokens: Tokens;
	onPick: (color: string | null) => void;
}) {
	const [open, setOpen] = useState(false);
	const timer = useRef(0);
	const hex = value === null ? null : toHex(value);
	const colors = tokens.filter(([token]) => token.startsWith("--color-"));
	let shown = hex ?? t("None");
	if (value === null) shown = t("Mixed");
	else if (name && !name.startsWith("[")) shown = name;

	return (
		<div className={ROW}>
			<span className="text-muted-foreground">{label}</span>
			<Popover open={open} onOpenChange={setOpen}>
				<PopoverTrigger
					render={
						<button
							type="button"
							aria-label={label}
							className="flex h-7 min-w-0 items-center gap-2 rounded-md border border-input px-1.5 text-left dark:bg-input/30"
						/>
					}
				>
					<span
						className="size-4 shrink-0 rounded-sm ring-1 ring-foreground/15"
						style={{ background: hex && value ? value : "repeating-conic-gradient(var(--muted) 0 25%, transparent 0 50%) 0 0 / 8px 8px" }}
					/>
					<span className="truncate font-mono">{shown}</span>
				</PopoverTrigger>
				<PopoverContent align="start" className="w-60 gap-2 p-2">
					{colors.length > 0 && (
						<div className="grid grid-cols-8 gap-1">
							{colors.map(([token, color]) => (
								<button
									key={token}
									type="button"
									title={token.slice(8)}
									aria-label={token.slice(8)}
									aria-pressed={name === token.slice(8)}
									onClick={() => {
										setOpen(false);
										onPick(token.slice(8));
									}}
									className="aspect-square rounded-sm ring-1 ring-foreground/15 aria-pressed:ring-2 aria-pressed:ring-primary"
									style={{ background: color }}
								/>
							))}
						</div>
					)}
					<div className="flex items-center gap-1.5">
						<label className="relative h-7 flex-1 cursor-pointer rounded-md border border-input text-xs">
							<span className="flex h-full items-center px-2">{t("Custom color")}</span>
							<input
								type="color"
								aria-label={t("Custom color")}
								defaultValue={hex ?? "#000000"}
								onChange={(event) => {
									const picked = event.target.value;
									clearTimeout(timer.current);
									timer.current = window.setTimeout(() => onPick(`[${picked}]`), 250);
								}}
								className="absolute inset-0 size-full cursor-pointer opacity-0"
							/>
						</label>
						{(name || value === null) && (
							<Button
								variant="ghost"
								size="sm"
								onClick={() => {
									setOpen(false);
									onPick(null);
								}}
							>
								{t("Remove")}
							</Button>
						)}
					</div>
				</PopoverContent>
			</Popover>
		</div>
	);
}

function Choice({
	label,
	value,
	options,
	onChange,
}: {
	label: string;
	value: string | null;
	options: Record<string, string>;
	onChange: (value: string) => void;
}) {
	let shown = t("Mixed");
	if (value !== null) shown = options[value] ?? value;
	return (
		<div className={ROW}>
			<span className="text-muted-foreground">{label}</span>
			<Select value={value} onValueChange={(next) => next !== null && next !== value && onChange(String(next))}>
				<SelectTrigger size="sm" className="w-full text-xs">
					<SelectValue>{shown}</SelectValue>
				</SelectTrigger>
				<SelectContent>
					{Object.entries(options).map(([option, text]) => (
						<SelectItem key={option} value={option}>
							{text}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</div>
	);
}

export function StyleSections({ targets, text, onChange }: { targets: StyleTarget[]; text: boolean; onChange: (classes: string[]) => void }) {
	const tokens = useStore((state) => state.snapshot.tokens);
	const measured = useMeasured(targets);
	const [sides, setSides] = useState(false);
	const [margins, setMargins] = useState(false);
	const [limits, setLimits] = useState(false);
	const [corners, setCorners] = useState(false);
	if (measured.length !== targets.length || measured.some((item) => !item)) return null;

	const unit = spacingUnit(tokens);
	const signed = (prefix: string, value: number | "auto") => {
		if (value === "auto") return `${prefix}-auto`;
		if (value < 0) return `-${spacing(prefix, -value, unit)}`;
		return spacing(prefix, value, unit);
	};
	const inspect = (className: string, measured: Measured) => {
		const variant = (test: (name: string) => boolean) => activeVariant(className, test, measured.screen, tokens);
		const own = (test: (name: string) => boolean) => baseClass(className, test, variant(test));
		const set = (test: (name: string) => boolean, add: (string | false | null | undefined)[]) => {
			const prefix = variant(test);
			const kept = prefix
				? add
				: add.filter((item) => !item || !/^(([pm][xytrblse]?|gap(-[xy])?|border(-[xytrblse])?)-0|rounded(-(tl|tr|br|bl))?-none)$/.test(item));
			return setClasses(className, test, kept, prefix);
		};
		const display = measured.display === "none" ? "hidden" : measured.display;
		const column = measured.flexDirection.startsWith("column");
		const parentColumn = measured.parentDirection.startsWith("column");
		const parentFlex = measured.parentDisplay.includes("flex");
		const justify = SPREAD[measured.justifyContent] ?? JUSTIFY[measured.justifyContent] ?? "start";
		const shadow = own(groups.shadow);
		const padding = (["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"] as const).map((name) => parseFloat(measured[name]) || 0);
		const margin = (["marginTop", "marginRight", "marginBottom", "marginLeft"] as const).map((name, index): number | "auto" => {
			const auto = own((value) => new RegExp(`^m[${MARGIN_SIDES[index]}]?-auto$`).test(value));
			return auto ? "auto" : parseFloat(measured[name]) || 0;
		});
		const four = <T,>(prefix: string, [top, right, bottom, left]: T[], write: (prefix: string, value: T) => string) => {
			if (top === right && right === bottom && bottom === left) return [write(prefix, top)];
			if (top === bottom && left === right) return [write(`${prefix}x`, left), write(`${prefix}y`, top)];
			return [write(`${prefix}t`, top), write(`${prefix}r`, right), write(`${prefix}b`, bottom), write(`${prefix}l`, left)];
		};
		return {
			className,
			measured,
			variant,
			own,
			set,
			display,
			column,
			justify,
			flex: display === "flex" || display === "inline-flex",
			items: ITEMS[measured.alignItems] ?? "stretch",
			gap: parseFloat(column ? measured.rowGap : measured.columnGap) || 0,
			padding,
			margin,
			setPadding: (values: number[]) =>
				set(
					groups.padding,
					four("p", values, (prefix, value) => spacing(prefix, value, unit)),
				),
			setMargin: (values: (number | "auto")[]) => set(groups.margin, four("m", values, signed)),
			corners: [measured.borderTopLeftRadius, measured.borderTopRightRadius, measured.borderBottomRightRadius, measured.borderBottomLeftRadius].map(
				(value) => parseFloat(value) || 0,
			),
			setCorners: (values: number[]) => {
				if (values.every((value) => value === values[0])) return set(groups.radius, [radiusClass(values[0], tokens)]);
				return set(
					groups.radius,
					values.map((value, index) => radiusClass(value, tokens).replace(/^rounded/, `rounded-${CORNERS[index]}`)),
				);
			},
			grid: display === "grid" || display === "inline-grid",
			columns: measured.gridTemplateColumns === "none" ? 0 : measured.gridTemplateColumns.trim().split(/\s+/).length,
			columnGap: parseFloat(measured.columnGap) || 0,
			border: Math.max(
				...[measured.borderTopWidth, measured.borderRightWidth, measured.borderBottomWidth, measured.borderLeftWidth].map(
					(width) => parseFloat(width) || 0,
				),
			),
			fontSize: parseFloat(measured.fontSize) || 16,
			lineHeight: measured.lineHeight === "normal" ? null : parseFloat(measured.lineHeight),
			tracking: round(measured.letterSpacing === "normal" ? 0 : parseFloat(measured.letterSpacing)),
			family: own(fontFamilyTest(tokens))?.slice(5) ?? "default",
			weight: Object.entries(WEIGHTS).find(([, value]) => String(value) === measured.fontWeight)?.[0] ?? "normal",
			shadow: shadow === "shadow" ? "sm" : (shadow?.replace("shadow-", "") ?? "none"),
			sizeMode: (axis: "w" | "h") => {
				const found = own((name) => name.startsWith(`${axis}-`) || name.startsWith("size-") || name === "flex-1" || name === "grow");
				if (!found) return "auto";
				if (found === "flex-1" || found === "grow") return (axis === "w") === !parentColumn ? "fill" : "auto";
				const value = found.slice(found.indexOf("-") + 1);
				if (value === "full" || value === "screen") return "fill";
				if (value === "fit" || value === "max" || value === "min" || value === "auto") return "hug";
				return "fixed";
			},
			setSize: (axis: "w" | "h", mode: string, pixels?: number) => {
				const grows = parentFlex && (axis === "w") === !parentColumn;
				return sized(className, axis, mode, pixels ?? (axis === "w" ? measured.width : measured.height), grows, measured.screen, tokens);
			},
			colorName: (prefix: string) => colorName(className, prefix, tokens, variant(colorTest(prefix, tokens))),
		};
	};
	type View = ReturnType<typeof inspect>;
	const views = targets.map((target, index) => inspect(target.className, measured[index] as Measured));
	const first = views[0];
	const same = <T,>(read: (view: View) => T) => {
		const value = read(first);
		return views.every((view) => read(view) === value) ? value : null;
	};
	const edit = (write: (view: View) => string) => onChange(views.map(write));
	const preview =
		(...properties: string[]) =>
		(value: number | null) => {
			for (const target of targets) {
				const element = target.element();
				for (const property of properties) element?.style.setProperty(property, value === null ? "" : `${value}px`);
			}
		};
	const color = (prefix: string) => (next: string | null) => edit((view) => view.set(colorTest(prefix, tokens), [next && `${prefix}-${next}`]));

	const display = same((view) => view.display);
	const flex = views.every((view) => view.flex);
	const column = same((view) => view.column);
	const shadow = same((view) => view.shadow);
	const border = Math.max(...views.map((view) => view.border));
	const pair = (values: (view: View) => (number | "auto")[], a: number, b: number) => {
		const shown = same((view) => (values(view)[a] === values(view)[b] ? values(view)[a] : null));
		return { value: typeof shown === "number" ? shown : null, placeholder: shown === "auto" ? t("Auto") : t("Mixed") };
	};
	const limitTest = (prefix: string) => (name: string) => name.startsWith(`${prefix}-`);
	const limitValue = (view: View, limit: (typeof LIMITS)[number]) => {
		const raw = view.measured[limit.property];
		if (!view.own(limitTest(limit.prefix))) return { value: null, placeholder: t("None") };
		if (raw.endsWith("px")) return { value: parseFloat(raw), placeholder: "" };
		return { value: null, placeholder: raw === "none" || raw === "auto" ? t("None") : raw };
	};
	const hasMargin = views.some((view) => view.margin.some((value) => value !== 0));
	const hasLimits = views.some((view) => LIMITS.some((limit) => view.own(limitTest(limit.prefix))));

	return (
		<>
			<section className={SECTION}>
				<div className="flex items-center">
					<h3 className={`flex-1 ${HEADING}`}>{t("Layout")}</h3>
					{!hasLimits && (
						<Button
							variant="ghost"
							size="icon-xs"
							aria-label={t("Min and max size")}
							aria-pressed={limits}
							className="aria-pressed:bg-muted"
							onClick={() => setLimits(!limits)}
						>
							<RulerIcon />
						</Button>
					)}
				</div>
				<Choice
					label={t("Display")}
					value={display}
					options={{
						...Object.fromEntries(DISPLAYS.map((name) => [name, DISPLAY_LABELS[name]])),
						...(display ? { [display]: DISPLAY_LABELS[display] ?? display } : {}),
					}}
					onChange={(next) => edit((view) => view.set(groups.display, [next]))}
				/>
				<Choice
					label={t("Position")}
					value={same((view) => view.measured.position)}
					options={Object.fromEntries(POSITIONS.map((name) => [name, name]))}
					onChange={(next) => edit((view) => view.set(groups.position, [next !== "static" && next]))}
				/>
				{(["w", "h"] as const).map((axis) => {
					const mode = same((view) => view.sizeMode(axis));
					return (
						<div key={axis} className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-2">
							<NumberField
								label={axis === "w" ? "W" : "H"}
								value={same((view) => (axis === "w" ? view.measured.width : view.measured.height))}
								onPreview={preview(axis === "w" ? "width" : "height")}
								onCommit={(value) => edit((view) => view.setSize(axis, "fixed", value))}
							/>
							<Select value={mode} onValueChange={(next) => next !== null && edit((view) => view.setSize(axis, String(next)))}>
								<SelectTrigger size="sm" className="w-full text-xs" aria-label={axis === "w" ? t("Width mode") : t("Height mode")}>
									<SelectValue>{mode === null ? t("Mixed") : SIZE_MODES[mode]}</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{Object.entries(SIZE_MODES).map(([option, text]) => (
										<SelectItem key={option} value={option}>
											{text}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
					);
				})}
				{(limits || hasLimits) && (
					<div className="grid grid-cols-2 gap-2">
						{LIMITS.map((limit) => {
							const value = same((view) => limitValue(view, limit).value);
							const placeholder = same((view) => limitValue(view, limit).placeholder);
							return (
								<NumberField
									key={limit.prefix}
									label={limit.label}
									value={value}
									placeholder={placeholder || t("Mixed")}
									onPreview={preview(limit.css)}
									onCommit={(next) => edit((view) => view.set(limitTest(limit.prefix), [spacing(limit.prefix, next, unit)]))}
									onClear={() => edit((view) => view.set(limitTest(limit.prefix), []))}
								/>
							);
						})}
					</div>
				)}
				<label className={ROW}>
					<span className="text-muted-foreground">{t("Clip content")}</span>
					<Switch
						size="sm"
						checked={views.every((view) => view.measured.overflow === "hidden" || view.measured.overflow === "clip")}
						onCheckedChange={(checked) => edit((view) => view.set(groups.overflow, [checked && "overflow-hidden"]))}
					/>
				</label>
			</section>

			<section className={SECTION}>
				<div className="flex items-center">
					<h3 className={`flex-1 ${HEADING}`}>{t("Auto layout")}</h3>
					{!flex && targets.length === 1 && (
						<Button variant="ghost" size="icon-xs" aria-label={t("Add flex layout")} onClick={addFlexLayout}>
							<PlusIcon />
						</Button>
					)}
				</div>
				{flex && (
					<>
						<div className="flex gap-2">
							<div className="flex flex-col gap-2">
								<ToggleGroup
									variant="outline"
									size="sm"
									spacing={0}
									value={column === null ? [] : [column ? "col" : "row"]}
									onValueChange={(value) => value[0] && edit((view) => view.set(groups.direction, [value[0] === "col" && "flex-col"]))}
								>
									<ToggleGroupItem value="row" aria-label={t("Horizontal")}>
										<ArrowRightIcon />
									</ToggleGroupItem>
									<ToggleGroupItem value="col" aria-label={t("Vertical")}>
										<ArrowDownIcon />
									</ToggleGroupItem>
								</ToggleGroup>
								<ToggleGroup
									variant="outline"
									size="sm"
									value={views.every((view) => view.measured.flexWrap === "wrap") ? ["wrap"] : []}
									onValueChange={(value) => edit((view) => view.set(groups.wrap, [value.includes("wrap") && "flex-wrap"]))}
								>
									<ToggleGroupItem value="wrap" aria-label={t("Wrap")}>
										<WrapTextIcon />
									</ToggleGroupItem>
								</ToggleGroup>
							</div>
							<div className="grid size-[4.25rem] shrink-0 grid-cols-3 rounded-md border border-input p-0.5 dark:bg-input/30">
								{ALIGN.map((y) =>
									ALIGN.map((x) => {
										const active = views.every((view) => {
											const main = view.column ? y : x;
											const cross = view.column ? x : y;
											return (SPREAD_LABELS[view.justify] ? true : view.justify === main) && view.items === cross;
										});
										return (
											<button
												key={`${x}${y}`}
												type="button"
												aria-label={t("Align {x} {y}", { x, y })}
												aria-pressed={active}
												onClick={() =>
													edit((view) => {
														const main = view.column ? y : x;
														const cross = view.column ? x : y;
														const aligned = setClasses(
															view.className,
															groups.items,
															[`items-${cross}`],
															view.variant(groups.items),
														);
														if (SPREAD_LABELS[view.justify]) return aligned;
														return setClasses(aligned, groups.justify, [`justify-${main}`], view.variant(groups.justify));
													})
												}
												className="group grid place-items-center rounded-sm hover:bg-muted"
											>
												<span className="size-1 rounded-full bg-muted-foreground/50 group-aria-pressed:h-2.5 group-aria-pressed:w-1 group-aria-pressed:rounded-sm group-aria-pressed:bg-primary" />
											</button>
										);
									}),
								)}
							</div>
						</div>
						<Choice
							label={t("Spacing")}
							value={same((view) => (SPREAD_LABELS[view.justify] ? view.justify : "packed"))}
							options={SPREAD_LABELS}
							onChange={(next) => edit((view) => view.set(groups.justify, [next !== "packed" && `justify-${next}`]))}
						/>
						<div className={ROW}>
							<span className="text-muted-foreground">{t("Gap")}</span>
							<NumberField
								label={column ? "↕" : "↔"}
								value={same((view) => view.gap)}
								onPreview={preview("gap")}
								onCommit={(value) => edit((view) => view.set(groups.gap, [spacing("gap", value, unit)]))}
							/>
						</div>
					</>
				)}
			</section>

			{views.every((view) => view.grid) && (
				<section className={SECTION}>
					<h3 className={HEADING}>{t("Grid")}</h3>
					<div className="grid grid-cols-2 gap-2">
						<NumberField
							label={t("Columns")}
							min={1}
							max={12}
							value={same((view) => view.columns)}
							onCommit={(value) => edit((view) => view.set(groups.columns, [`grid-cols-${Math.round(value)}`]))}
						/>
						<NumberField
							label={t("Gap")}
							value={same((view) => view.columnGap)}
							onPreview={preview("gap")}
							onCommit={(value) => edit((view) => view.set(groups.gap, [spacing("gap", value, unit)]))}
						/>
					</div>
				</section>
			)}

			<section className={SECTION}>
				<div className="flex items-center">
					<h3 className={`flex-1 ${HEADING}`}>{t("Padding")}</h3>
					<Button
						variant="ghost"
						size="icon-xs"
						aria-label={t("Padding per side")}
						aria-pressed={sides}
						className="aria-pressed:bg-muted"
						onClick={() => setSides(!sides)}
					>
						<Maximize2Icon />
					</Button>
				</div>
				{sides && (
					<div className="grid grid-cols-2 gap-2">
						{(["T", "R", "B", "L"] as const).map((side, index) => (
							<NumberField
								key={side}
								label={side}
								value={same((view) => view.padding[index])}
								onPreview={preview(["padding-top", "padding-right", "padding-bottom", "padding-left"][index])}
								onCommit={(value) => edit((view) => view.setPadding(view.padding.map((current, at) => (at === index ? value : current))))}
							/>
						))}
					</div>
				)}
				{!sides && (
					<div className="grid grid-cols-2 gap-2">
						<NumberField
							label="↔"
							{...pair((view) => view.padding, 1, 3)}
							onPreview={preview("padding-left", "padding-right")}
							onCommit={(value) => edit((view) => view.setPadding([view.padding[0], value, view.padding[2], value]))}
						/>
						<NumberField
							label="↕"
							{...pair((view) => view.padding, 0, 2)}
							onPreview={preview("padding-top", "padding-bottom")}
							onCommit={(value) => edit((view) => view.setPadding([value, view.padding[1], value, view.padding[3]]))}
						/>
					</div>
				)}
			</section>

			<section className={SECTION}>
				<div className="flex items-center">
					<h3 className={`flex-1 ${HEADING}`}>{t("Margin")}</h3>
					{!hasMargin && !margins && (
						<Button variant="ghost" size="icon-xs" aria-label={t("Add margin")} onClick={() => setMargins(true)}>
							<PlusIcon />
						</Button>
					)}
				</div>
				{(hasMargin || margins) && (
					<div className="grid grid-cols-2 gap-2">
						{sides &&
							(["T", "R", "B", "L"] as const).map((side, index) => {
								const value = same((view) => view.margin[index]);
								return (
									<NumberField
										key={side}
										label={side}
										min={-Infinity}
										value={typeof value === "number" ? value : null}
										placeholder={value === "auto" ? t("Auto") : t("Mixed")}
										onPreview={preview(["margin-top", "margin-right", "margin-bottom", "margin-left"][index])}
										onCommit={(next) => edit((view) => view.setMargin(view.margin.map((current, at) => (at === index ? next : current))))}
									/>
								);
							})}
						{!sides && (
							<>
								<NumberField
									label="↔"
									min={-Infinity}
									{...pair((view) => view.margin, 1, 3)}
									onPreview={preview("margin-left", "margin-right")}
									onCommit={(value) => edit((view) => view.setMargin([view.margin[0], value, view.margin[2], value]))}
								/>
								<NumberField
									label="↕"
									min={-Infinity}
									{...pair((view) => view.margin, 0, 2)}
									onPreview={preview("margin-top", "margin-bottom")}
									onCommit={(value) => edit((view) => view.setMargin([value, view.margin[1], value, view.margin[3]]))}
								/>
							</>
						)}
					</div>
				)}
			</section>

			<section className={SECTION}>
				<div className="flex items-center">
					<h3 className={`flex-1 ${HEADING}`}>{t("Appearance")}</h3>
					<Button
						variant="ghost"
						size="icon-xs"
						aria-label={t("Radius per corner")}
						aria-pressed={corners}
						className="aria-pressed:bg-muted"
						onClick={() => setCorners(!corners)}
					>
						<SquareRoundCornerIcon />
					</Button>
				</div>
				<div className="grid grid-cols-2 gap-2">
					<NumberField
						label={t("Opacity")}
						unit="%"
						max={100}
						value={same((view) => Math.round(parseFloat(view.measured.opacity) * 100))}
						onPreview={(value) => {
							for (const target of targets) target.element()?.style.setProperty("opacity", value === null ? "" : String(value / 100));
						}}
						onCommit={(value) => edit((view) => view.set(groups.opacity, [value < 100 && `opacity-${Math.round(value)}`]))}
					/>
					<NumberField
						label={t("Radius")}
						value={same((view) => (view.corners.every((corner) => corner === view.corners[0]) ? view.corners[0] : null))}
						onPreview={preview("border-radius")}
						onCommit={(value) => edit((view) => view.setCorners([value, value, value, value]))}
					/>
				</div>
				{corners && (
					<div className="grid grid-cols-2 gap-2">
						{CORNERS.map((corner, index) => (
							<NumberField
								key={corner}
								label={CORNER_LABELS[index]}
								value={same((view) => view.corners[index])}
								onPreview={preview(CORNER_PROPERTIES[index])}
								onCommit={(value) => edit((view) => view.setCorners(view.corners.map((current, at) => (at === index ? value : current))))}
							/>
						))}
					</div>
				)}
				<ColorField
					label={t("Fill")}
					value={same((view) => view.measured.backgroundColor)}
					name={same((view) => view.colorName("bg"))}
					tokens={tokens}
					onPick={color("bg")}
				/>
				<div className={ROW}>
					<span className="text-muted-foreground">{t("Stroke")}</span>
					<NumberField
						label={t("Width")}
						value={same((view) => view.border)}
						onPreview={preview("border-width")}
						onCommit={(value) => {
							let width = Number.isInteger(value) ? `border-${value}` : `border-[${value}px]`;
							if (value === 1) width = "border";
							edit((view) => view.set(groups.borderWidth, [width]));
						}}
					/>
				</div>
				{border > 0 && (
					<ColorField
						label={t("Stroke color")}
						value={same((view) => view.measured.borderTopColor)}
						name={same((view) => view.colorName("border"))}
						tokens={tokens}
						onPick={color("border")}
					/>
				)}
				<Choice
					label={t("Shadow")}
					value={shadow === null || SHADOWS.includes(shadow as (typeof SHADOWS)[number]) ? shadow : "custom"}
					options={{
						...Object.fromEntries(SHADOWS.map((name) => [name, name === "none" ? t("None") : name])),
						...(shadow === null || SHADOWS.includes(shadow as (typeof SHADOWS)[number]) ? {} : { custom: t("Custom") }),
					}}
					onChange={(next) => next !== "custom" && edit((view) => view.set(groups.shadow, [next !== "none" && `shadow-${next}`]))}
				/>
			</section>

			{text && (
				<section className={SECTION}>
					<h3 className={HEADING}>{t("Text")}</h3>
					<Choice
						label={t("Font")}
						value={same((view) => view.family)}
						options={Object.fromEntries([
							["default", t("Default")],
							...["sans", "serif", "mono", ...tokens.filter(([name]) => name.startsWith("--font-")).map(([name]) => name.slice(7))].map(
								(name) => [name, name],
							),
						])}
						onChange={(next) => edit((view) => view.set(fontFamilyTest(tokens), [next !== "default" && `font-${next}`]))}
					/>
					<Choice
						label={t("Weight")}
						value={same((view) => view.weight)}
						options={Object.fromEntries(Object.entries(WEIGHTS).map(([name, value]) => [name, `${value} · ${name}`]))}
						onChange={(next) => edit((view) => view.set(groups.weight, [`font-${next}`]))}
					/>
					<div className="grid grid-cols-2 gap-2">
						<NumberField
							label={t("Size")}
							value={same((view) => view.fontSize)}
							min={1}
							onPreview={preview("font-size")}
							onCommit={(value) => edit((view) => view.set(textSizeTest(tokens), [textSizeClass(value, tokens)]))}
						/>
						<NumberField
							label={t("Line")}
							value={same((view) => view.lineHeight)}
							placeholder={views.every((view) => view.lineHeight === null) ? t("Auto") : t("Mixed")}
							onPreview={preview("line-height")}
							onCommit={(value) => edit((view) => view.set(groups.leading, [spacing("leading", value, unit)]))}
						/>
						<NumberField
							label={t("Tracking")}
							value={same((view) => view.tracking)}
							min={-100}
							step={0.1}
							onPreview={preview("letter-spacing")}
							onCommit={(value) =>
								edit((view) => {
									const em = round((value / view.fontSize) * 1000) / 1000;
									const named = Object.entries(TRACKING).find(([, size]) => Math.abs(size - em) < 0.001)?.[0];
									return view.set(groups.tracking, [named ? named !== "normal" && `tracking-${named}` : `tracking-[${em}em]`]);
								})
							}
						/>
					</div>
					<ColorField
						label={t("Color")}
						value={same((view) => view.measured.color)}
						name={same((view) => view.colorName("text"))}
						tokens={tokens}
						onPick={color("text")}
					/>
					<div className={ROW}>
						<span className="text-muted-foreground">{t("Align")}</span>
						<ToggleGroup
							variant="outline"
							size="sm"
							spacing={0}
							value={[same((view) => TEXT_ALIGN[view.measured.textAlign] ?? view.measured.textAlign) ?? ""]}
							onValueChange={(value) => value[0] && edit((view) => view.set(groups.align, [value[0] !== "left" && `text-${value[0]}`]))}
						>
							<ToggleGroupItem value="left" aria-label={t("Align left")}>
								<AlignLeftIcon />
							</ToggleGroupItem>
							<ToggleGroupItem value="center" aria-label={t("Align center")}>
								<AlignCenterIcon />
							</ToggleGroupItem>
							<ToggleGroupItem value="right" aria-label={t("Align right")}>
								<AlignRightIcon />
							</ToggleGroupItem>
							<ToggleGroupItem value="justify" aria-label={t("Justify")}>
								<AlignJustifyIcon />
							</ToggleGroupItem>
						</ToggleGroup>
					</div>
				</section>
			)}
		</>
	);
}
