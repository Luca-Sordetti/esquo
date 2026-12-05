import { BookmarkPlusIcon, DownloadIcon } from "@/components/icons";
import { MousePointerClickIcon, ThumbsDownIcon, ThumbsUpIcon, Trash2Icon } from "@/components/icons";
import { deleteSelection, exportSelection } from "@/canvas/actions";
import { computedRows, isFixed } from "@/canvas/frame";
import { useEffect, useState } from "react";
import { DesignSystemTab, PagesTab } from "@/panels/layers";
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

function ComputedStyles({ id, part }: { id: string; part: string | null }) {
	const root = useStore((state) => {
		let root = id;
		while (state.snapshot.nodes.get(root)?.parent) root = state.snapshot.nodes.get(root)?.parent ?? "";
		return root;
	});
	const [groups, setGroups] = useState<ReturnType<typeof computedRows>>([]);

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
			<h3 className="text-[13px] font-medium text-muted-foreground">{group.title}</h3>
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
			<div className="flex flex-col gap-3 px-3">
				<p className="flex h-9 items-center text-sm">{selection.length} layers selected</p>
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

	if (!node || !instance || !project || !selected)
		return <p className="flex h-9 items-center px-3 text-sm text-muted-foreground">Select a layer to inspect it.</p>;

	const patch = part ? instance.overrides?.[part] : undefined;
	const className = patch?.class ?? node.class;
	const text = patch?.text ?? node.text ?? "";

	const link = String(patch?.attrs?.["data-link"] ?? node.attrs["data-link"] ?? "none");
	const screens = snapshot.roots.flatMap((id) => {
		const root = snapshot.nodes.get(id);
		return root && isFixed(root) ? [{ id, name: root.name || id }] : [];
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
		<div key={`${instance.id}:${node.id}:${className}:${text}`} className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 pb-4">
			<div className="flex h-9 shrink-0 items-center gap-2">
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

export function SidePanel({ open }: { open: boolean }) {
	const selected = useStore((state) => state.selected);
	const name = useStore((state) => {
		const node = state.snapshot.nodes.get(state.part ?? state.selected ?? "");
		return node?.name || node?.tag || "";
	});
	const [tab, setTab] = useState("layers");

	return (
		<aside
			aria-label="Project panel"
			inert={!open}
			className={cn(
				"flex shrink-0 overflow-hidden bg-background transition-[width,border-color] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
				open ? "w-72 border-l" : "w-0 border-l border-transparent",
			)}
		>
			<div className="flex w-72 shrink-0 flex-col">
				<Tabs value={tab} onValueChange={(value) => setTab(String(value))} className="min-h-0 flex-1 gap-0">
					<div className="flex h-14 shrink-0 items-center px-3">
						<TabsList className="w-full">
							<TabsTrigger value="layers">Layers</TabsTrigger>
							<TabsTrigger value="design">Design</TabsTrigger>
							<TabsTrigger value="inspect">Inspect</TabsTrigger>
						</TabsList>
					</div>
					<TabsContent value="layers" className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-4 animate-in fade-in-0 duration-200">
						<PagesTab />
					</TabsContent>
					<TabsContent value="design" className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-4 animate-in fade-in-0 duration-200">
						<DesignSystemTab />
					</TabsContent>
					<TabsContent value="inspect" className="flex min-h-0 flex-1 flex-col animate-in fade-in-0 duration-200">
						<Inspector />
					</TabsContent>
				</Tabs>
				{selected && tab !== "inspect" && (
					<button
						type="button"
						onClick={() => setTab("inspect")}
						className="flex shrink-0 items-center gap-2 border-t p-3 text-left text-xs text-muted-foreground transition-colors duration-150 ease-out hover:text-foreground"
					>
						<MousePointerClickIcon className="size-4 shrink-0" />
						<span className="min-w-0 truncate">
							<span className="font-medium text-foreground">{name} selected</span> · Ask the agent or inspect it
						</span>
					</button>
				)}
			</div>
		</aside>
	);
}
