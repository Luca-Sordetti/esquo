import { frameContent } from "@/canvas/geometry";
import { BookmarkPlusIcon, ChevronRightIcon, DownloadIcon, XIcon } from "@/components/icons";
import { useRetained } from "@/hooks/use-retained";
import { ThumbsDownIcon, ThumbsUpIcon, Trash2Icon } from "@/components/icons";
import { deleteSelection, exportSelection } from "@/canvas/actions";
import { useRename } from "@/canvas/commands";
import { isFixed } from "@/canvas/frame";
import { croppable, startCrop } from "@/canvas/crop";
import { SmileIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { toNode } from "@/canvas/svg-html";
import { editImage, IMAGE_ASPECTS, imageTarget, vectorizeImage } from "@/canvas/image-actions";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ComponentsTab, PagesTab, TokensTab } from "@/panels/layers";
import { FillControls } from "@/panels/fill";
import { ShaderControls } from "@/panels/shader";
import { StyleSections, type StyleTarget } from "@/panels/inspector";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { api, errorMessage, type Op } from "@/lib/api";
import { type PropDef, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

const ICON_SETS = [
	{ id: "", label: t("All") },
	{ id: "lucide", label: "Lucide" },
	{ id: "tabler", label: "Tabler" },
	{ id: "ph", label: "Phosphor" },
	{ id: "heroicons", label: "Heroicons" },
	{ id: "material-symbols", label: "Material" },
];

function IconPicker({ onPick }: { onPick: (name: string) => Promise<void> }) {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [set, setSet] = useState("");
	const [icons, setIcons] = useState<string[]>([]);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		const search = query.trim();
		if (!open || !search) return setIcons([]);
		let stale = false;
		const timer = setTimeout(
			() =>
				api
					.searchIcons(search, set || undefined)
					.then((found) => !stale && setIcons(found))
					.catch((error) => toast.add({ title: t("Could not search icons"), description: errorMessage(error), type: "error" })),
			250,
		);
		return () => {
			stale = true;
			clearTimeout(timer);
		};
	}, [open, query, set]);

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger render={<Button variant="outline" size="sm" />}>
				<SmileIcon />
				{t("Icon")}
			</PopoverTrigger>
			<PopoverContent align="start" className="w-80 gap-0 p-0">
				<div className="flex flex-col gap-2 p-2">
					<Input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Search icons")} className="h-8" />
					<div className="flex flex-wrap gap-1">
						{ICON_SETS.map((option) => (
							<button
								key={option.id}
								type="button"
								onClick={() => setSet(option.id)}
								className={cn(
									"h-6 rounded-full px-2 text-xs transition-colors duration-150 ease-out",
									set === option.id ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground",
								)}
							>
								{option.label}
							</button>
						))}
					</div>
				</div>
				<div className="h-72 overflow-y-auto px-2 pb-2">
					{icons.length === 0 && (
						<p className="px-1 py-1.5 text-sm text-muted-foreground">
							{query.trim() ? t("No icons found.") : t("Type to search Iconify's open source icon sets.")}
						</p>
					)}
					<div className="grid grid-cols-7 gap-1">
						{icons.map((name) => (
							<button
								key={name}
								type="button"
								title={name}
								disabled={busy}
								onClick={() => {
									setBusy(true);
									onPick(name).finally(() => {
										setBusy(false);
										setOpen(false);
									});
								}}
								className="grid aspect-square place-items-center rounded-md transition-colors duration-150 ease-out hover:bg-muted disabled:opacity-50"
							>
								<img src={`https://api.iconify.design/${name.replace(":", "/")}.svg`} alt="" loading="lazy" className="size-5 dark:invert" />
							</button>
						))}
					</div>
				</div>
			</PopoverContent>
		</Popover>
	);
}

const EXPORT_FORMATS = { png: "PNG", jpeg: "JPG", svg: "SVG" };

function ExportSection() {
	const [format, setFormat] = useState<keyof typeof EXPORT_FORMATS>("png");
	const [scale, setScale] = useState(2);
	return (
		<section className="flex flex-col gap-2">
			<h3 className="text-[13px] font-medium text-muted-foreground">{t("Export")}</h3>
			<div className="flex gap-2">
				{format !== "svg" && (
					<Select value={scale} onValueChange={(value) => value !== null && setScale(value)}>
						<SelectTrigger size="sm" className="w-16 text-xs" aria-label={t("Scale")}>
							<SelectValue>{`${scale}x`}</SelectValue>
						</SelectTrigger>
						<SelectContent>
							{[1, 2, 3, 4].map((option) => (
								<SelectItem key={option} value={option}>
									{`${option}x`}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				)}
				<Select value={format} onValueChange={(value) => value !== null && setFormat(value)}>
					<SelectTrigger size="sm" className="flex-1 text-xs" aria-label={t("Format")}>
						<SelectValue>{EXPORT_FORMATS[format]}</SelectValue>
					</SelectTrigger>
					<SelectContent>
						{Object.entries(EXPORT_FORMATS).map(([option, label]) => (
							<SelectItem key={option} value={option}>
								{label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<Button variant="outline" size="sm" onClick={() => exportSelection(format, scale)}>
					<DownloadIcon />
					{t("Export")}
				</Button>
			</div>
		</section>
	);
}

type Inspected = { selected: string | null; part: string | null; selection: string[] };

function Inspector({ selected, part, selection, onClose }: Inspected & { onClose: () => void }) {
	const [vectorizing, setVectorizing] = useState(false);
	const instance = useStore((state) => (selected ? state.snapshot.nodes.get(selected) : undefined));
	const node = useStore((state) => state.snapshot.nodes.get(part ?? selected ?? ""));
	const project = useStore((state) => state.project);
	const snapshot = useStore((state) => state.snapshot);
	const setSignalDraft = useStore((state) => state.setSignalDraft);

	if (selection.length > 1) {
		const nodes = selection.flatMap((id) => {
			const found = snapshot.nodes.get(id);
			return found && found.tag !== "instance" ? [found] : [];
		});
		const targets: StyleTarget[] = nodes.map((found) => {
			let top = found.id;
			while (snapshot.nodes.get(top)?.parent) top = snapshot.nodes.get(top)?.parent ?? "";
			return {
				root: top,
				id: found.id,
				part: null,
				className: found.class,
				element: () =>
					frameContent(top)?.querySelector<HTMLElement>(`[data-id="${CSS.escape(found.id)}"][data-node="${CSS.escape(found.id)}"]`) ?? null,
			};
		});
		const restyle = async (classes: string[]) => {
			if (!project) return;
			const ops: Op[] = nodes.flatMap((found, index) => (classes[index] === found.class ? [] : [{ op: "update", id: found.id, class: classes[index] }]));
			if (ops.length === 0) return;
			const report = await api.applyOps(project.id, ops).catch((error) => ({ applied: [], failed: [{ index: 0, error: errorMessage(error) }] }));
			for (const failed of report.failed) toast.add({ title: t("Could not apply the change"), description: failed.error, type: "error" });
		};
		return (
			<div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 pb-4">
				<div className="sticky top-0 z-10 -mx-3 flex h-11 shrink-0 items-center gap-2 bg-popover px-3">
					<p className="text-sm">{t("{count} layers selected", { count: selection.length })}</p>
					<Button variant="ghost" size="icon-xs" className="ml-auto" aria-label={t("Close")} onClick={onClose}>
						<XIcon />
					</Button>
				</div>
				<div className="flex flex-wrap gap-1.5">
					<Button variant="ghost" size="sm" className="text-destructive" onClick={deleteSelection}>
						<Trash2Icon />
						{t("Delete")}
					</Button>
				</div>
				{targets.length > 0 && (
					<StyleSections key={selection.join(" ")} targets={targets} text={nodes.every((found) => found.text !== undefined)} onChange={restyle} />
				)}
				<ExportSection />
			</div>
		);
	}

	if (!node || !instance || !project || !selected)
		return <p className="flex h-11 items-center px-3 text-sm text-muted-foreground">{t("Select a layer to inspect it.")}</p>;

	const component = instance.tag === "instance" ? snapshot.nodes.get(instance.component ?? "") : undefined;
	const definition = (component?.props ?? {}) as Record<string, PropDef>;
	const values = instance.props ?? {};
	const bound = Object.keys(definition).find((name) => definition[name].type === "text" && definition[name].node === part);
	const patch = part ? instance.overrides?.[part] : undefined;
	const className = patch?.class ?? node.class;
	const text = patch?.text ?? (bound ? String(values[bound] ?? definition[bound].default ?? node.text ?? "") : (node.text ?? ""));

	const link = String(patch?.attrs?.["data-link"] ?? node.attrs["data-link"] ?? "none");
	const screens = snapshot.roots.flatMap((id) => {
		const root = snapshot.nodes.get(id);
		return root && isFixed(root) ? [{ id, name: root.name || id }] : [];
	});
	const linkLabels: Record<string, string> = {
		none: t("No link"),
		back: t("Back"),
		...Object.fromEntries(screens.map((screen) => [screen.id, screen.name])),
	};

	const setAttrs = (attrs: Record<string, string | null>) => {
		if (!part) return apply({ op: "update", id: node.id, attrs });
		const overrides = instance.overrides ?? {};
		return apply({
			op: "update",
			id: instance.id,
			overrides: { ...overrides, [part]: { ...overrides[part], attrs: { ...overrides[part]?.attrs, ...attrs } } },
		});
	};
	const setLink = (value: string) => setAttrs({ "data-link": value === "none" ? null : value });
	let root = selected;
	while (snapshot.nodes.get(root)?.parent) root = snapshot.nodes.get(root)?.parent ?? "";
	const frameElement = () => {
		const doc = frameContent(root);
		return doc?.querySelector<HTMLElement>(`[data-id="${selected}"][data-node="${part ?? selected}"]`) ?? null;
	};

	const setProp = (name: string, value: unknown) => apply({ op: "update", id: instance.id, props: { ...values, [name]: value } });

	const change = (field: "class" | "text", value: string) => {
		if (!part) return apply({ op: "update", id: node.id, [field]: value });
		if (field === "text" && bound && patch?.text === undefined) return setProp(bound, value);
		const overrides = instance.overrides ?? {};
		return apply({ op: "update", id: instance.id, overrides: { ...overrides, [part]: { ...overrides[part], [field]: value } } });
	};

	async function insertIcon(name: string) {
		if (!node) return;
		const svg = await api.iconSvg(name).catch((error) => {
			toast.add({ title: t("Could not load the icon"), description: errorMessage(error), type: "error" });
			return null;
		});
		const element = svg && new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
		const icon = element && toNode(element);
		if (!icon) return;
		delete icon.attrs?.width;
		delete icon.attrs?.height;
		if (node.tag !== "svg") return apply({ op: "insert", parent: node.id, node: { ...icon, class: "size-5 shrink-0" } });
		const parent = node.parent ? snapshot.nodes.get(node.parent) : undefined;
		if (!parent) return;
		await apply({ op: "insert", parent: parent.id, index: parent.children.indexOf(node.id), node: { ...icon, class: node.class || "size-5 shrink-0" } });
		await apply({ op: "delete", id: node.id });
	}

	async function apply(op: Op) {
		if (!project) return;
		const report = await api.applyOps(project.id, [op]).catch((error) => ({ applied: [], failed: [{ index: 0, error: errorMessage(error) }] }));
		for (const failed of report.failed) toast.add({ title: t("Could not apply the change"), description: failed.error, type: "error" });
	}

	return (
		<div key={`${instance.id}:${node.id}:${text}:${JSON.stringify(values)}`} className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 pb-4">
			<div className="sticky top-0 z-10 -mx-3 flex h-11 shrink-0 items-center gap-2 bg-popover px-3">
				<Badge variant="outline" className="font-mono">
					{node.tag}
				</Badge>
				<span className="truncate font-mono text-xs text-muted-foreground">
					{part ? t("in {name}", { name: instance.name || t("component instance") }) : node.name || node.id}
				</span>
				<Button variant="ghost" size="icon-xs" className="ml-auto" aria-label={t("Close")} onClick={onClose}>
					<XIcon />
				</Button>
			</div>
			{Object.keys(definition).length > 0 && (
				<section className="flex flex-col gap-3">
					<h3 className="text-[13px] font-medium text-muted-foreground">{t("{name} props", { name: component?.name || t("Component") })}</h3>
					{Object.entries(definition).map(([name, prop]) => {
						const value = values[name] ?? prop.default;
						if (prop.type === "boolean")
							return (
								<Field key={name} orientation="horizontal" className="justify-between">
									<FieldLabel htmlFor={`prop-${name}`}>{name}</FieldLabel>
									<Switch id={`prop-${name}`} checked={value === true} onCheckedChange={(checked) => setProp(name, checked)} />
								</Field>
							);
						if (prop.type === "text")
							return (
								<Field key={name}>
									<FieldLabel htmlFor={`prop-${name}`}>{name}</FieldLabel>
									<Input
										id={`prop-${name}`}
										defaultValue={String(value ?? "")}
										onBlur={(event) => event.target.value !== String(value ?? "") && setProp(name, event.target.value)}
									/>
								</Field>
							);
						return (
							<Field key={name}>
								<FieldLabel>{name}</FieldLabel>
								<Select value={String(value)} onValueChange={(option) => option !== value && setProp(name, option)}>
									<SelectTrigger className="w-full">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{prop.options.map((option) => (
											<SelectItem key={option} value={option}>
												{option}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Field>
						);
					})}
				</section>
			)}
			{node.kind === "component" && node.props && (
				<section className="flex flex-col gap-2">
					<h3 className="text-[13px] font-medium text-muted-foreground">{t("Props")}</h3>
					<dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs">
						{Object.entries(node.props as Record<string, PropDef>).map(([name, prop]) => (
							<div key={name} className="contents">
								<dt className="truncate text-muted-foreground">{name}</dt>
								<dd className="truncate font-mono">{prop.type === "variant" ? prop.options.join(" · ") : prop.type}</dd>
							</div>
						))}
					</dl>
				</section>
			)}
			<FieldGroup>
				{node.kind && (
					<Field>
						<FieldLabel htmlFor="node-name">{t("Name")}</FieldLabel>
						<Textarea
							id="node-name"
							rows={1}
							defaultValue={node.name}
							onBlur={(event) => event.target.value !== node.name && apply({ op: "update", id: node.id, name: event.target.value })}
						/>
					</Field>
				)}
				{node.kind && !node.parent && snapshot.themes.length > 0 && (
					<Field>
						<FieldLabel>{t("Theme")}</FieldLabel>
						<Select
							value={snapshot.themes.some((theme) => theme.id === node.theme) ? (node.theme as string) : "default"}
							onValueChange={(value) => apply({ op: "update", id: node.id, theme: String(value) })}
						>
							<SelectTrigger className="w-full">
								<SelectValue>{snapshot.themes.find((theme) => theme.id === node.theme)?.name ?? t("Default")}</SelectValue>
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="default">{t("Default")}</SelectItem>
								{snapshot.themes.map((theme) => (
									<SelectItem key={theme.id} value={theme.id}>
										{theme.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</Field>
				)}
				{node.tag !== "instance" && (patch?.text !== undefined || node.text !== undefined || node.children.length === 0) && (
					<Field>
						<FieldLabel htmlFor="node-text">{t("Text")}</FieldLabel>
						<Textarea
							id="node-text"
							rows={3}
							className="select-text"
							defaultValue={text}
							onBlur={(event) => event.target.value !== text && change("text", event.target.value)}
						/>
					</Field>
				)}
				{node.tag !== "instance" && !node.kind && (
					<Field>
						<FieldLabel>{t("Link to")}</FieldLabel>
						<Select value={link} onValueChange={(value) => value !== link && setLink(String(value))}>
							<SelectTrigger className="w-full">
								<SelectValue>{linkLabels[link] ?? link}</SelectValue>
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="none">{t("No link")}</SelectItem>
								<SelectItem value="back">{t("Back")}</SelectItem>
								{screens.map((screen) => (
									<SelectItem key={screen.id} value={screen.id}>
										{screen.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</Field>
				)}
			</FieldGroup>
			{node.tag !== "instance" && (
				<StyleSections
					targets={[{ root, id: selected, part, className, element: frameElement }]}
					text={patch?.text !== undefined || node.text !== undefined}
					onChange={([value]) => change("class", value)}
				/>
			)}
			{node.tag !== "instance" && <FillControls className={className} onChange={(value) => change("class", value)} element={frameElement} />}
			{node.tag !== "instance" && node.tag !== "svg" && node.tag !== "img" && (
				<ShaderControls
					name={(patch?.attrs?.["data-shader"] ?? node.attrs["data-shader"] ?? null) as string | null}
					json={(patch?.attrs?.["data-shader-props"] ?? node.attrs["data-shader-props"] ?? null) as string | null}
					element={frameElement}
					onChange={setAttrs}
				/>
			)}
			{imageTarget() && (
				<section className="flex flex-col gap-2">
					<h3 className="text-[13px] font-medium text-muted-foreground">{t("Image")}</h3>
					<div className="flex flex-wrap gap-1.5">
						{croppable() && (
							<Button variant="outline" size="sm" onClick={startCrop}>
								{t("Crop")}
							</Button>
						)}
						<Button variant="outline" size="sm" onClick={() => editImage("remove-background")}>
							{t("Remove background")}
						</Button>
						<Button variant="outline" size="sm" onClick={() => editImage("variations")}>
							{t("Variations…")}
						</Button>
						<Button
							variant="outline"
							size="sm"
							disabled={vectorizing}
							onClick={() => {
								setVectorizing(true);
								vectorizeImage().finally(() => setVectorizing(false));
							}}
						>
							{vectorizing && <Spinner />}
							{t("Vectorize")}
						</Button>
						<DropdownMenu>
							<DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>{t("Extend…")}</DropdownMenuTrigger>
							<DropdownMenuContent className="w-32">
								{IMAGE_ASPECTS.map((aspect) => (
									<DropdownMenuItem key={aspect} onClick={() => editImage("extend", aspect)}>
										{aspect}
									</DropdownMenuItem>
								))}
							</DropdownMenuContent>
						</DropdownMenu>
					</div>
				</section>
			)}
			<ExportSection />
			<div className="flex flex-wrap gap-1.5">
				{!part && node.tag !== "instance" && !node.text && <IconPicker onPick={insertIcon} />}
				<Button variant="outline" size="sm" onClick={() => setSignalDraft({ nodeId: node.id, verdict: "like" })}>
					<ThumbsUpIcon />
					{t("Like")}
				</Button>
				<Button variant="outline" size="sm" onClick={() => setSignalDraft({ nodeId: node.id, verdict: "dislike" })}>
					<ThumbsDownIcon />
					{t("Dislike")}
				</Button>
				<Button
					variant="outline"
					size="sm"
					onClick={() =>
						api.addReferenceNode(project.id, node.id, "").then(() => {
							useStore.setState((state) => ({ tasteVersion: state.tasteVersion + 1 }));
							toast.add({ title: t("Saved as a reference"), type: "success" });
						})
					}
				>
					<BookmarkPlusIcon />
					{t("Reference")}
				</Button>
				{!part && (
					<Button
						variant="ghost"
						size="sm"
						className="text-destructive"
						onClick={() => apply({ op: "delete", id: node.id }).then(() => useStore.getState().select(null))}
					>
						<Trash2Icon />
						{t("Delete")}
					</Button>
				)}
			</div>
			{node.tag !== "instance" && (
				<details className="group">
					<summary className="flex cursor-default list-none items-center gap-1 text-[13px] font-medium text-muted-foreground [&::-webkit-details-marker]:hidden">
						<ChevronRightIcon className="size-3.5 transition-transform duration-150 group-open:rotate-90" />
						{t("Classes")}
					</summary>
					<Textarea
						key={className}
						aria-label={t("Classes")}
						rows={5}
						className="mt-2 font-mono text-xs select-text"
						defaultValue={className}
						onBlur={(event) => event.target.value !== className && change("class", event.target.value)}
					/>
				</details>
			)}
		</div>
	);
}

export function FloatingInspector() {
	const selected = useStore((state) => state.selected);
	const part = useStore((state) => state.part);
	const selection = useStore((state) => state.selection);
	const key = selection.join(" ");
	const [dismissed, setDismissed] = useState<string | null>(null);
	const open = selection.length > 0 && dismissed !== key;
	const shown = useRetained<Inspected>(open ? { selected, part, selection } : null);

	return (
		<aside
			aria-label={t("Inspector")}
			inert={!open}
			data-open={open || undefined}
			className="pointer-events-none absolute top-3 right-3 bottom-16 z-20 flex w-72 translate-x-[calc(100%+1.5rem)] flex-col transition-[translate] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] data-open:pointer-events-auto data-open:translate-x-0 motion-reduce:transition-none"
		>
			{shown && (
				<div className="flex max-h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg">
					<Inspector {...shown} onClose={() => setDismissed(key)} />
				</div>
			)}
		</aside>
	);
}

export function SidePanel({ open }: { open: boolean }) {
	const [tab, setTab] = useState("layers");
	const renaming = useRename((state) => state.id);

	useEffect(() => {
		if (renaming) setTab("layers");
	}, [renaming]);

	return (
		<aside
			aria-label={t("Project panel")}
			inert={!open}
			className={cn(
				"flex shrink-0 overflow-hidden bg-background transition-[width,border-color] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
				open ? "w-72 border-l" : "w-0 border-l-0 border-transparent",
			)}
		>
			<div className="flex w-72 shrink-0 flex-col">
				<Tabs value={tab} onValueChange={(value) => setTab(String(value))} className="min-h-0 flex-1 gap-0">
					<div className="flex h-14 shrink-0 items-center px-3">
						<TabsList className="w-full">
							<TabsTrigger value="layers">{t("Layers")}</TabsTrigger>
							<TabsTrigger value="components">{t("Components")}</TabsTrigger>
							<TabsTrigger value="tokens">{t("Tokens")}</TabsTrigger>
						</TabsList>
					</div>
					<TabsContent value="layers" className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-4 animate-in fade-in-0 duration-200">
						<PagesTab />
					</TabsContent>
					<TabsContent value="components" className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-4 animate-in fade-in-0 duration-200">
						<ComponentsTab />
					</TabsContent>
					<TabsContent value="tokens" className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-4 animate-in fade-in-0 duration-200">
						<TokensTab />
					</TabsContent>
				</Tabs>
			</div>
		</aside>
	);
}
