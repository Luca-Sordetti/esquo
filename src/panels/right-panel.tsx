import { BookmarkPlusIcon, DownloadIcon, ThumbsDownIcon, ThumbsUpIcon, Trash2Icon } from "lucide-react";
import { deleteSelection, exportSelection } from "@/canvas/actions";
import { useState } from "react";
import { AgentPanel } from "@/agent/agent-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { api, errorMessage, type Op } from "@/lib/api";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

function Inspector() {
	const selected = useStore((state) => state.selected);
	const selection = useStore((state) => state.selection);
	const part = useStore((state) => state.part);
	const instance = useStore((state) => (state.selected ? state.snapshot.nodes.get(state.selected) : undefined));
	const node = useStore((state) => state.snapshot.nodes.get(state.part ?? state.selected ?? ""));
	const project = useStore((state) => state.project);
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
			</FieldGroup>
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

export function RightPanel() {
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
				<TabsContent value="agent" className="flex min-h-0 flex-col animate-in fade-in-0 duration-200">
					<AgentPanel />
				</TabsContent>
				<TabsContent value="inspect" className="flex min-h-0 flex-col animate-in fade-in-0 duration-200">
					<Inspector />
				</TabsContent>
			</Tabs>
		</aside>
	);
}
