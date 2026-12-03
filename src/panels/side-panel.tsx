import { BookmarkPlusIcon, DownloadIcon, ThumbsDownIcon, ThumbsUpIcon, Trash2Icon } from "lucide-react";
import { deleteSelection, exportSelection } from "@/canvas/actions";
import { useEffect, useState } from "react";
import { AgentPanel } from "@/agent/agent-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { api, errorMessage, type Op } from "@/lib/api";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type Row = { label: string; value: string; swatch?: string; title?: string };

function readColor(color: string) {
	const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
	if (!context) return null;
	context.fillStyle = color;
	context.fillRect(0, 0, 1, 1);
	const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
	if (alpha === 0) return null;
	const hex = `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
	return { hex: alpha < 255 ? `${hex} ${Math.round((alpha / 255) * 100)}%` : hex, swatch: color };
}

function sides(top: string, right: string, bottom: string, left: string) {
	const [t, r, b, l] = [top, right, bottom, left].map((value) => String(Math.round(parseFloat(value) * 100) / 100));
	if (t === r && r === b && b === l) return t;
	if (t === b && r === l) return `${t} ${r}`;
	return `${t} ${r} ${b} ${l}`;
}

function computedRows(element: HTMLElement) {
	const style = getComputedStyle(element);
	const rect = element.getBoundingClientRect();
	const families = style.fontFamily.split(",").map((family) => family.trim().replace(/^["']|["']$/g, ""));
	const typography: Row[] = [
		{ label: "Font", value: families[0] ?? "", title: style.fontFamily },
		{ label: "Weight", value: style.fontWeight },
		{ label: "Size", value: `${parseFloat(style.fontSize)} / ${style.lineHeight === "normal" ? "normal" : parseFloat(style.lineHeight)}` },
	];
	if (style.letterSpacing !== "normal") typography.push({ label: "Tracking", value: style.letterSpacing });
	const color = readColor(style.color);
	if (color) typography.push({ label: "Color", value: color.hex, swatch: color.swatch });

	const layout: Row[] = [
		{ label: "Size", value: `${Math.round(rect.width * 100) / 100} × ${Math.round(rect.height * 100) / 100}` },
		{ label: "Display", value: style.display },
		{ label: "Padding", value: sides(style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft) },
		{ label: "Margin", value: sides(style.marginTop, style.marginRight, style.marginBottom, style.marginLeft) },
	];
	if (style.display.includes("flex") || style.display.includes("grid"))
		layout.push({ label: "Gap", value: (style.rowGap === style.columnGap ? style.rowGap : `${style.rowGap} ${style.columnGap}`).replace(/px/g, "") });

	const fill: Row[] = [];
	const background = readColor(style.backgroundColor);
	if (background) fill.push({ label: "Background", value: background.hex, swatch: background.swatch });
	if (style.backgroundImage !== "none") fill.push({ label: "Image", value: style.backgroundImage, title: style.backgroundImage });
	const border = parseFloat(style.borderTopWidth) > 0 ? readColor(style.borderTopColor) : null;
	if (border) fill.push({ label: "Border", value: `${parseFloat(style.borderTopWidth)} ${style.borderTopStyle} ${border.hex}`, swatch: border.swatch });
	const radius = sides(style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius);
	if (radius !== "0") fill.push({ label: "Radius", value: radius });
	if (style.opacity !== "1") fill.push({ label: "Opacity", value: `${Math.round(parseFloat(style.opacity) * 100)}%` });
	if (style.boxShadow !== "none") fill.push({ label: "Shadow", value: style.boxShadow, title: style.boxShadow });

	return [
		{ title: "Typography", rows: typography },
		{ title: "Layout", rows: layout },
		{ title: "Fill", rows: fill },
	].filter((group) => group.rows.length > 0);
}

function ComputedStyles({ id, part }: { id: string; part: string | null }) {
	const root = useStore((state) => {
		let root = id;
		while (state.snapshot.nodes.get(root)?.parent) root = state.snapshot.nodes.get(root)?.parent ?? "";
		return root;
	});
	const [groups, setGroups] = useState<{ title: string; rows: Row[] }[]>([]);

	useEffect(() => {
		const doc = document.querySelector<HTMLIFrameElement>(`iframe[data-root="${root}"]`)?.contentDocument;
		if (!doc) return setGroups([]);
		let frame = 0;
		const read = () => {
			frame = 0;
			const element = doc.querySelector<HTMLElement>(`[data-id="${id}"][data-node="${part ?? id}"]`);
			setGroups(element ? computedRows(element) : []);
		};
		read();
		const observer = new MutationObserver(() => {
			if (!frame) frame = requestAnimationFrame(read);
		});
		observer.observe(doc, { subtree: true, childList: true, attributes: true, characterData: true });
		return () => {
			observer.disconnect();
			cancelAnimationFrame(frame);
		};
	}, [root, id, part]);

	return groups.map((group) => (
		<section key={group.title} className="flex flex-col gap-2">
			<h3 className="text-xs font-medium text-muted-foreground">{group.title}</h3>
			<dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs">
				{group.rows.map((row) => (
					<div key={row.label} className="contents">
						<dt className="text-muted-foreground">{row.label}</dt>
						<dd className="flex min-w-0 items-center gap-1.5 font-mono select-text">
							{row.swatch && <span className="size-3 shrink-0 rounded-sm ring-1 ring-border" style={{ background: row.swatch }} />}
							<span className="truncate" title={row.title}>
								{row.value}
							</span>
						</dd>
					</div>
				))}
			</dl>
		</section>
	));
}

function Inspector() {
	const selected = useStore((state) => state.selected);
	const selection = useStore((state) => state.selection);
	const part = useStore((state) => state.part);
	const instance = useStore((state) => (state.selected ? state.snapshot.nodes.get(state.selected) : undefined));
	const node = useStore((state) => state.snapshot.nodes.get(state.part ?? state.selected ?? ""));
	const project = useStore((state) => state.project);
	const snapshot = useStore((state) => state.snapshot);
	const setSignalDraft = useStore((state) => state.setSignalDraft);

	if (selection.length > 1) {
		return (
			<div className="flex flex-col gap-3 px-4 pt-2">
				<p className="text-sm">{selection.length} layers selected</p>
				<div className="flex flex-wrap gap-1.5">
					<Button variant="outline" size="sm" onClick={() => exportSelection("png")}>
						<DownloadIcon />
						Export PNG
					</Button>
					<Button variant="outline" size="sm" onClick={() => exportSelection("jpeg")}>
						<DownloadIcon />
						Export JPG
					</Button>
					<Button variant="ghost" size="sm" className="text-destructive" onClick={deleteSelection}>
						<Trash2Icon />
						Delete
					</Button>
				</div>
			</div>
		);
	}

	if (!node || !instance || !project || !selected) return <p className="px-4 pt-2 text-sm text-muted-foreground">Select a layer to inspect it.</p>;

	const patch = part ? instance.overrides?.[part] : undefined;
	const className = patch?.class ?? node.class;
	const text = patch?.text ?? node.text ?? "";

	const link = String(patch?.attrs?.["data-link"] ?? node.attrs["data-link"] ?? "none");
	const screens = snapshot.roots.flatMap((id) => {
		const root = snapshot.nodes.get(id);
		return root?.kind === "screen" ? [{ id, name: root.name || id }] : [];
	});
	const linkLabels: Record<string, string> = { none: "No link", back: "Back", ...Object.fromEntries(screens.map((screen) => [screen.id, screen.name])) };

	const setLink = (value: string) => {
		const target = value === "none" ? null : value;
		if (!part) return apply({ op: "update", id: node.id, attrs: { "data-link": target } });
		const overrides = instance.overrides ?? {};
		return apply({
			op: "update",
			id: instance.id,
			overrides: { ...overrides, [part]: { ...overrides[part], attrs: { ...overrides[part]?.attrs, "data-link": target } } },
		});
	};

	const change = (field: "class" | "text", value: string) => {
		if (!part) return apply({ op: "update", id: node.id, [field]: value });
		const overrides = instance.overrides ?? {};
		return apply({ op: "update", id: instance.id, overrides: { ...overrides, [part]: { ...overrides[part], [field]: value } } });
	};

	async function apply(op: Op) {
		if (!project) return;
		const report = await api.applyOps(project.id, [op]).catch((error) => ({ applied: [], failed: [{ index: 0, error: errorMessage(error) }] }));
		for (const failed of report.failed) toast.add({ title: "Could not apply the change", description: failed.error, type: "error" });
	}

	return (
		<div key={`${instance.id}:${node.id}:${className}:${text}`} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
			<div className="flex items-center gap-2">
				<Badge variant="outline" className="font-mono">
					{node.tag}
				</Badge>
				<span className="truncate font-mono text-xs text-muted-foreground">{part ? `in ${instance.name || "component instance"}` : node.id}</span>
			</div>
			<FieldGroup>
				{node.kind && (
					<Field>
						<FieldLabel htmlFor="node-name">Name</FieldLabel>
						<Textarea
							id="node-name"
							rows={1}
							defaultValue={node.name}
							onBlur={(event) => event.target.value !== node.name && apply({ op: "update", id: node.id, name: event.target.value })}
						/>
					</Field>
				)}
				{node.tag !== "instance" && (
					<Field>
						<FieldLabel htmlFor="node-class">Classes</FieldLabel>
						<Textarea
							id="node-class"
							rows={5}
							className="font-mono text-xs select-text"
							defaultValue={className}
							onBlur={(event) => event.target.value !== className && change("class", event.target.value)}
						/>
					</Field>
				)}
				{node.tag !== "instance" && (patch?.text !== undefined || node.text !== undefined || node.children.length === 0) && (
					<Field>
						<FieldLabel htmlFor="node-text">Text</FieldLabel>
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
						<FieldLabel>Link to</FieldLabel>
						<Select value={link} onValueChange={(value) => value !== link && setLink(String(value))}>
							<SelectTrigger className="w-full">
								<SelectValue>{linkLabels[link] ?? link}</SelectValue>
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="none">No link</SelectItem>
								<SelectItem value="back">Back</SelectItem>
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
			{node.tag !== "instance" && <ComputedStyles id={selected} part={part} />}
			<div className="flex flex-wrap gap-1.5">
				<Button variant="outline" size="sm" onClick={() => setSignalDraft({ nodeId: node.id, verdict: "like" })}>
					<ThumbsUpIcon />
					Like
				</Button>
				<Button variant="outline" size="sm" onClick={() => setSignalDraft({ nodeId: node.id, verdict: "dislike" })}>
					<ThumbsDownIcon />
					Dislike
				</Button>
				<Button
					variant="outline"
					size="sm"
					onClick={() =>
						api.addReferenceNode(project.id, node.id, "").then(() => {
							useStore.setState((state) => ({ tasteVersion: state.tasteVersion + 1 }));
							toast.add({ title: "Saved as a reference", type: "success" });
						})
					}
				>
					<BookmarkPlusIcon />
					Reference
				</Button>
				{!part && (
					<Button
						variant="ghost"
						size="sm"
						className="text-destructive"
						onClick={() => apply({ op: "delete", id: node.id }).then(() => useStore.getState().select(null))}
					>
						<Trash2Icon />
						Delete
					</Button>
				)}
			</div>
		</div>
	);
}

export function SidePanel() {
	const selected = useStore((state) => state.selected);
	const [tab, setTab] = useState("agent");

	return (
		<aside className="flex w-96 shrink-0 flex-col bg-sidebar pb-2">
			<Tabs value={tab} onValueChange={(value) => setTab(String(value))} className="min-h-0 flex-1 gap-3">
				<TabsList className="mx-3">
					<TabsTrigger value="agent">Agent</TabsTrigger>
					<TabsTrigger value="inspect" className={cn(selected && "font-medium")}>
						Inspect
					</TabsTrigger>
				</TabsList>
				<TabsContent value="agent" keepMounted className="flex min-h-0 flex-col animate-in fade-in-0 duration-200 [&[hidden]]:hidden">
					<AgentPanel />
				</TabsContent>
				<TabsContent value="inspect" className="flex min-h-0 flex-col animate-in fade-in-0 duration-200">
					<Inspector />
				</TabsContent>
			</Tabs>
		</aside>
	);
}
