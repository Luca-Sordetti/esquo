import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { AlignCenterIcon, AlignJustifyIcon, AlignLeftIcon, AlignRightIcon, ArrowDownIcon, ArrowRightIcon, Maximize2Icon, WrapTextIcon } from "lucide-react";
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
	"opacity",
	"borderTopLeftRadius",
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
const SECTION = "flex flex-col gap-2";
const HEADING = "text-[13px] font-medium text-muted-foreground";
const ROW = "grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-x-3 text-xs";

function useMeasured(root: string, id: string, part: string | null) {
	const [measured, setMeasured] = useState<Measured | null>(null);

	useEffect(() => {
		const wrapper = document.querySelector<HTMLElement>(`[data-frame="${CSS.escape(root)}"]`);
		let frame = 0;
		let observed: Node | null = null;
		const observer = new MutationObserver(schedule);
		const read = () => {
			frame = 0;
			const content = frameContent(root);
			const element = content?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"][data-node="${CSS.escape(part ?? id)}"]`);
			if (element) {
				const style = getComputedStyle(element);
				const parent = element.parentElement ? getComputedStyle(element.parentElement) : null;
				setMeasured({
					...(Object.fromEntries(PROPERTIES.map((name) => [name, style[name]])) as Record<(typeof PROPERTIES)[number], string>),
					width: element.offsetWidth,
					height: element.offsetHeight,
					parentDisplay: parent?.display ?? "block",
					parentDirection: parent?.flexDirection ?? "row",
					screen: content?.getElementById("root")?.offsetWidth ?? 0,
				});
			} else setMeasured(null);
			if (observed === content && observed) return;
			observer.disconnect();
			observed = content ?? null;
			if (wrapper) observer.observe(wrapper, { subtree: true, childList: true });
			if (content) observer.observe(content, { subtree: true, childList: true, attributes: true, characterData: true });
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
	}, [root, id, part]);

	return measured;
}

function NumberField({
	label,
	value,
	unit,
	min = 0,
	max = Infinity,
	step = 1,
	placeholder,
	onPreview,
	onCommit,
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
			if (keep && latest !== base) return onCommit(latest);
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
	value: string;
	name: string | null;
	tokens: Tokens;
	onPick: (color: string | null) => void;
}) {
	const [open, setOpen] = useState(false);
	const timer = useRef(0);
	const hex = toHex(value);
	const colors = tokens.filter(([token]) => token.startsWith("--color-"));
	const shown = name && !name.startsWith("[") ? name : (hex ?? t("None"));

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
						style={{ background: hex ? value : "repeating-conic-gradient(var(--muted) 0 25%, transparent 0 50%) 0 0 / 8px 8px" }}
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
						{name && (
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

function Choice({ label, value, options, onChange }: { label: string; value: string; options: Record<string, string>; onChange: (value: string) => void }) {
	return (
		<div className={ROW}>
			<span className="text-muted-foreground">{label}</span>
			<Select value={value} onValueChange={(next) => next !== value && onChange(String(next))}>
				<SelectTrigger size="sm" className="w-full text-xs">
					<SelectValue>{options[value] ?? value}</SelectValue>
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

export function StyleSections({
	root,
	id,
	part,
	className,
	text,
	element,
	onChange,
}: {
	root: string;
	id: string;
	part: string | null;
	className: string;
	text: boolean;
	element: () => HTMLElement | null;
	onChange: (value: string) => void;
}) {
	const tokens = useStore((state) => state.snapshot.tokens);
	const measured = useMeasured(root, id, part);
	const [sides, setSides] = useState(false);
	if (!measured) return null;

	const unit = spacingUnit(tokens);
	const variant = (test: (name: string) => boolean) => activeVariant(className, test, measured.screen, tokens);
	const own = (test: (name: string) => boolean) => baseClass(className, test, variant(test));
	const set = (test: (name: string) => boolean, add: (string | false | null | undefined)[]) => {
		const prefix = variant(test);
		const kept = prefix ? add : add.filter((item) => !item || !/^((p[xytrblse]?|gap(-[xy])?|border(-[xytrblse])?)-0|rounded-none)$/.test(item));
		onChange(setClasses(className, test, kept, prefix));
	};
	const preview =
		(...properties: string[]) =>
		(value: number | null) => {
			const target = element();
			for (const property of properties) target?.style.setProperty(property, value === null ? "" : `${value}px`);
		};

	const display = measured.display === "none" ? "hidden" : measured.display;
	const flex = display === "flex" || display === "inline-flex";
	const column = measured.flexDirection.startsWith("column");
	const parentFlex = measured.parentDisplay.includes("flex");
	const parentColumn = measured.parentDirection.startsWith("column");

	const sizeMode = (axis: "w" | "h") => {
		const sized = own((name) => name.startsWith(`${axis}-`) || name.startsWith("size-") || name === "flex-1" || name === "grow");
		if (!sized) return "auto";
		if (sized === "flex-1" || sized === "grow") return (axis === "w") === !parentColumn ? "fill" : "auto";
		const value = sized.slice(sized.indexOf("-") + 1);
		if (value === "full" || value === "screen") return "fill";
		if (value === "fit" || value === "max" || value === "min" || value === "auto") return "hug";
		return "fixed";
	};
	const setSize = (axis: "w" | "h", mode: string, pixels?: number) => {
		const other = axis === "w" ? "h" : "w";
		const size = own(groups.size);
		const grows = parentFlex && (axis === "w") === !parentColumn;
		const test = (name: string) => name.startsWith(`${axis}-`) || name.startsWith("size-") || (grows && (name === "flex-1" || name === "grow"));
		const keep = size ? `${other}-${size.slice(5)}` : null;
		if (mode === "auto") return set(test, [keep]);
		if (mode === "hug") return set(test, [keep, `${axis}-fit`]);
		if (mode === "fill") return set(test, [keep, grows ? "flex-1" : `${axis}-full`]);
		return set(test, [keep, spacing(axis, pixels ?? (axis === "w" ? measured.width : measured.height), unit)]);
	};

	const justify = SPREAD[measured.justifyContent] ?? JUSTIFY[measured.justifyContent] ?? "start";
	const items = ITEMS[measured.alignItems] ?? "stretch";
	const align = (main: string, cross: string) => {
		const aligned = setClasses(className, groups.items, [`items-${cross}`], variant(groups.items));
		onChange(SPREAD_LABELS[justify] ? aligned : setClasses(aligned, groups.justify, [`justify-${main}`], variant(groups.justify)));
	};
	const gap = parseFloat(column ? measured.rowGap : measured.columnGap) || 0;

	const padding = ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"].map((name) => parseFloat(measured[name as "paddingTop"]) || 0);
	const setPadding = ([top, right, bottom, left]: number[]) => {
		if (top === right && right === bottom && bottom === left) return set(groups.padding, [spacing("p", top, unit)]);
		if (top === bottom && left === right) return set(groups.padding, [spacing("px", left, unit), spacing("py", top, unit)]);
		return set(groups.padding, [spacing("pt", top, unit), spacing("pr", right, unit), spacing("pb", bottom, unit), spacing("pl", left, unit)]);
	};

	const radius = parseFloat(measured.borderTopLeftRadius) || 0;
	const border = Math.max(
		...[measured.borderTopWidth, measured.borderRightWidth, measured.borderBottomWidth, measured.borderLeftWidth].map((width) => parseFloat(width) || 0),
	);
	const fontSize = parseFloat(measured.fontSize) || 16;
	const lineHeight = measured.lineHeight === "normal" ? null : parseFloat(measured.lineHeight);
	const tracking = measured.letterSpacing === "normal" ? 0 : parseFloat(measured.letterSpacing);
	const family = own(fontFamilyTest(tokens))?.slice(5) ?? "default";
	const families = Object.fromEntries([
		["default", t("Default")],
		...["sans", "serif", "mono", ...tokens.filter(([name]) => name.startsWith("--font-")).map(([name]) => name.slice(7))].map((name) => [name, name]),
	]);
	const weight = Object.entries(WEIGHTS).find(([, value]) => String(value) === measured.fontWeight)?.[0] ?? "normal";
	const shadow = own(groups.shadow);
	const shadowName = shadow === "shadow" ? "sm" : (shadow?.replace("shadow-", "") ?? "none");
	const color = (prefix: string) => (next: string | null) => set(colorTest(prefix, tokens), [next && `${prefix}-${next}`]);

	return (
		<>
			<section className={SECTION}>
				<h3 className={HEADING}>{t("Layout")}</h3>
				<Choice
					label={t("Display")}
					value={display}
					options={{ ...Object.fromEntries(DISPLAYS.map((name) => [name, DISPLAY_LABELS[name]])), [display]: DISPLAY_LABELS[display] ?? display }}
					onChange={(next) => set(groups.display, [next])}
				/>
				<Choice
					label={t("Position")}
					value={measured.position}
					options={Object.fromEntries(POSITIONS.map((name) => [name, name]))}
					onChange={(next) => set(groups.position, [next !== "static" && next])}
				/>
				{(["w", "h"] as const).map((axis) => (
					<div key={axis} className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-2">
						<NumberField
							label={axis === "w" ? "W" : "H"}
							value={axis === "w" ? measured.width : measured.height}
							onPreview={preview(axis === "w" ? "width" : "height")}
							onCommit={(value) => setSize(axis, "fixed", value)}
						/>
						<Select value={sizeMode(axis)} onValueChange={(mode) => setSize(axis, String(mode))}>
							<SelectTrigger size="sm" className="w-full text-xs" aria-label={axis === "w" ? t("Width mode") : t("Height mode")}>
								<SelectValue>{SIZE_MODES[sizeMode(axis)]}</SelectValue>
							</SelectTrigger>
							<SelectContent>
								{Object.entries(SIZE_MODES).map(([mode, text]) => (
									<SelectItem key={mode} value={mode}>
										{text}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
				))}
				<label className={ROW}>
					<span className="text-muted-foreground">{t("Clip content")}</span>
					<Switch
						size="sm"
						checked={measured.overflow === "hidden" || measured.overflow === "clip"}
						onCheckedChange={(checked) => set(groups.overflow, [checked && "overflow-hidden"])}
					/>
				</label>
			</section>

			<section className={SECTION}>
				<div className="flex items-center">
					<h3 className={`flex-1 ${HEADING}`}>{t("Auto layout")}</h3>
					{!flex && (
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
									value={[column ? "col" : "row"]}
									onValueChange={(value) => value[0] && set(groups.direction, [value[0] === "col" && "flex-col"])}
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
									value={measured.flexWrap === "wrap" ? ["wrap"] : []}
									onValueChange={(value) => set(groups.wrap, [value.includes("wrap") && "flex-wrap"])}
								>
									<ToggleGroupItem value="wrap" aria-label={t("Wrap")}>
										<WrapTextIcon />
									</ToggleGroupItem>
								</ToggleGroup>
							</div>
							<div className="grid size-[4.25rem] shrink-0 grid-cols-3 rounded-md border border-input p-0.5 dark:bg-input/30">
								{ALIGN.map((y) =>
									ALIGN.map((x) => {
										const main = column ? y : x;
										const cross = column ? x : y;
										const active = (SPREAD_LABELS[justify] ? true : justify === main) && items === cross;
										return (
											<button
												key={`${x}${y}`}
												type="button"
												aria-label={t("Align {x} {y}", { x, y })}
												aria-pressed={active}
												onClick={() => align(main, cross)}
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
							value={SPREAD_LABELS[justify] ? justify : "packed"}
							options={SPREAD_LABELS}
							onChange={(next) => set(groups.justify, [next !== "packed" && `justify-${next}`])}
						/>
						<div className={ROW}>
							<span className="text-muted-foreground">{t("Gap")}</span>
							<NumberField
								label={column ? "↕" : "↔"}
								value={gap}
								onPreview={preview("gap")}
								onCommit={(value) => set(groups.gap, [spacing("gap", value, unit)])}
							/>
						</div>
					</>
				)}
			</section>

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
								value={padding[index]}
								onPreview={preview(["padding-top", "padding-right", "padding-bottom", "padding-left"][index])}
								onCommit={(value) => setPadding(padding.map((current, at) => (at === index ? value : current)))}
							/>
						))}
					</div>
				)}
				{!sides && (
					<div className="grid grid-cols-2 gap-2">
						<NumberField
							label="↔"
							value={padding[1] === padding[3] ? padding[1] : null}
							placeholder={t("Mixed")}
							onPreview={preview("padding-left", "padding-right")}
							onCommit={(value) => setPadding([padding[0], value, padding[2], value])}
						/>
						<NumberField
							label="↕"
							value={padding[0] === padding[2] ? padding[0] : null}
							placeholder={t("Mixed")}
							onPreview={preview("padding-top", "padding-bottom")}
							onCommit={(value) => setPadding([value, padding[1], value, padding[3]])}
						/>
					</div>
				)}
			</section>

			<section className={SECTION}>
				<h3 className={HEADING}>{t("Appearance")}</h3>
				<div className="grid grid-cols-2 gap-2">
					<NumberField
						label={t("Opacity")}
						unit="%"
						max={100}
						value={Math.round(parseFloat(measured.opacity) * 100)}
						onPreview={(value) => element()?.style.setProperty("opacity", value === null ? "" : String(value / 100))}
						onCommit={(value) => set(groups.opacity, [value < 100 && `opacity-${Math.round(value)}`])}
					/>
					<NumberField
						label={t("Radius")}
						value={radius}
						onPreview={preview("border-radius")}
						onCommit={(value) => set(groups.radius, [radiusClass(value, tokens)])}
					/>
				</div>
				<ColorField
					label={t("Fill")}
					value={measured.backgroundColor}
					name={colorName(className, "bg", tokens, variant(colorTest("bg", tokens)))}
					tokens={tokens}
					onPick={color("bg")}
				/>
				<div className={ROW}>
					<span className="text-muted-foreground">{t("Stroke")}</span>
					<NumberField
						label={t("Width")}
						value={border}
						onPreview={preview("border-width")}
						onCommit={(value) => {
							let width = Number.isInteger(value) ? `border-${value}` : `border-[${value}px]`;
							if (value === 1) width = "border";
							set(groups.borderWidth, [width]);
						}}
					/>
				</div>
				{border > 0 && (
					<ColorField
						label={t("Stroke color")}
						value={measured.borderTopColor}
						name={colorName(className, "border", tokens, variant(colorTest("border", tokens)))}
						tokens={tokens}
						onPick={color("border")}
					/>
				)}
				<Choice
					label={t("Shadow")}
					value={SHADOWS.includes(shadowName as (typeof SHADOWS)[number]) ? shadowName : "custom"}
					options={{
						...Object.fromEntries(SHADOWS.map((name) => [name, name === "none" ? t("None") : name])),
						...(SHADOWS.includes(shadowName as (typeof SHADOWS)[number]) ? {} : { custom: t("Custom") }),
					}}
					onChange={(next) => next !== "custom" && set(groups.shadow, [next !== "none" && `shadow-${next}`])}
				/>
			</section>

			{text && (
				<section className={SECTION}>
					<h3 className={HEADING}>{t("Text")}</h3>
					<Choice
						label={t("Font")}
						value={family}
						options={families}
						onChange={(next) => set(fontFamilyTest(tokens), [next !== "default" && `font-${next}`])}
					/>
					<Choice
						label={t("Weight")}
						value={weight}
						options={Object.fromEntries(Object.entries(WEIGHTS).map(([name, value]) => [name, `${value} · ${name}`]))}
						onChange={(next) => set(groups.weight, [`font-${next}`])}
					/>
					<div className="grid grid-cols-2 gap-2">
						<NumberField
							label={t("Size")}
							value={fontSize}
							min={1}
							onPreview={preview("font-size")}
							onCommit={(value) => set(textSizeTest(tokens), [textSizeClass(value, tokens)])}
						/>
						<NumberField
							label={t("Line")}
							value={lineHeight}
							placeholder={t("Auto")}
							onPreview={preview("line-height")}
							onCommit={(value) => set(groups.leading, [spacing("leading", value, unit)])}
						/>
						<NumberField
							label={t("Tracking")}
							value={round(tracking)}
							min={-100}
							step={0.1}
							onPreview={preview("letter-spacing")}
							onCommit={(value) => {
								const em = round((value / fontSize) * 1000) / 1000;
								const named = Object.entries(TRACKING).find(([, size]) => Math.abs(size - em) < 0.001)?.[0];
								set(groups.tracking, [named ? named !== "normal" && `tracking-${named}` : `tracking-[${em}em]`]);
							}}
						/>
					</div>
					<ColorField
						label={t("Color")}
						value={measured.color}
						name={colorName(className, "text", tokens, variant(colorTest("text", tokens)))}
						tokens={tokens}
						onPick={color("text")}
					/>
					<div className={ROW}>
						<span className="text-muted-foreground">{t("Align")}</span>
						<ToggleGroup
							variant="outline"
							size="sm"
							spacing={0}
							value={[TEXT_ALIGN[measured.textAlign] ?? measured.textAlign]}
							onValueChange={(value) => value[0] && set(groups.align, [value[0] !== "left" && `text-${value[0]}`])}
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
