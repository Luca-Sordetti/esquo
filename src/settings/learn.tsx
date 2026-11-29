import { Channel, convertFileSrc } from "@tauri-apps/api/core";
import { open as openFile } from "@tauri-apps/plugin-dialog";
import { CheckIcon, FileCodeIcon, ImagePlusIcon, PlusIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useRetained } from "@/hooks/use-retained";
import { type AgentEvent, api, errorMessage, type Learn, type Memory, type MemoryKind, type MemoryScope, type Reference, type Signal } from "@/lib/api";
import { useStore } from "@/lib/store";
import { SettingsSection } from "@/settings/section";

const kinds: Record<MemoryKind, string> = { preference: "Likes", avoid: "Avoids", reference: "Reference" };

const blank: Memory = { id: "", scope: "global", name: "", description: "", kind: "preference", status: "active", source: "manual", created: 0, body: "" };

function Group({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
	return (
		<section className="flex flex-col gap-2">
			<div className="flex h-7 items-center justify-between">
				<h3 className="text-sm font-medium">{title}</h3>
				{action}
			</div>
			{children}
		</section>
	);
}

export function LearnSettings() {
	const project = useStore((state) => state.project);
	const projects = useStore((state) => state.projects);
	const [target, setTarget] = useState<string | null>(project?.id ?? null);
	const scope: MemoryScope = target ? "project" : "global";
	const targetName = projects.find((item) => item.id === target)?.name ?? project?.name ?? "This project";
	const settings = useStore((state) => state.settings);
	const dataDir = useStore((state) => state.dataDir);
	const tasteVersion = useStore((state) => state.tasteVersion);
	const [memories, setMemories] = useState<Memory[]>([]);
	const [references, setReferences] = useState<Reference[]>([]);
	const [signals, setSignals] = useState<Signal[]>([]);
	const [learning, setLearning] = useState<Record<string, string>>({});
	const [editing, setEditing] = useState<Memory | null>(null);
	const [adding, setAdding] = useState<{ paths: string[]; note: string } | null>(null);
	const [saving, setSaving] = useState(false);
	const shownMemory = useRetained(editing);
	const shownReference = useRetained(adding);
	const [viewing, setViewing] = useState<Reference | null>(null);
	const shownViewing = useRetained(viewing);

	function load() {
		api.listMemories(target).then(setMemories);
		api.listReferences().then(setReferences);
		api.listSignals().then(setSignals);
	}

	useEffect(load, [target, tasteVersion]);

	async function learn(key: string, learn: Learn) {
		const runIn = target ?? project?.id ?? projects[0]?.id;
		if (!runIn || !settings) {
			toast.add({ title: "Create a project first", description: "Learning runs the agent inside a project.", type: "error" });
			return;
		}
		setLearning((current) => ({ ...current, [key]: "" }));
		const events = new Channel<AgentEvent>();
		events.onmessage = (event) => event.type === "tool" && setLearning((current) => ({ ...current, [key]: event.name.replaceAll("_", " ") }));
		try {
			await api.agentSend(
				{
					sessionId: `learn-${crypto.randomUUID()}`,
					projectId: runIn,
					provider: settings.provider,
					model: settings.provider === "claude" ? settings.claudeModel : settings.codexModel,
					resume: null,
					prompt: "",
					selection: [],
					attachments: [],
					effort: null,
					learn,
				},
				events,
			);
			toast.add({ title: "Learning finished", description: "New memories are listed below or in the inbox.", type: "success" });
		} catch (error) {
			toast.add({ title: "Learning failed", description: errorMessage(error), type: "error" });
		} finally {
			setLearning(({ [key]: _done, ...rest }) => rest);
			useStore.setState((state) => ({ tasteVersion: state.tasteVersion + 1 }));
		}
	}

	async function saveMemory(memory: Memory) {
		setSaving(true);
		try {
			await api.saveMemory(target, memory);
			setEditing(null);
			useStore.setState((state) => ({ tasteVersion: state.tasteVersion + 1 }));
		} catch (error) {
			toast.add({ title: "Could not save the memory", description: errorMessage(error), type: "error" });
		} finally {
			setSaving(false);
		}
	}

	async function removeMemory(memory: Memory) {
		await api
			.removeMemory(target, memory.scope, memory.id)
			.catch((error) => toast.add({ title: "Could not remove the memory", description: errorMessage(error), type: "error" }));
		setEditing(null);
		useStore.setState((state) => ({ tasteVersion: state.tasteVersion + 1 }));
	}

	async function addReference(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!adding) return;
		setSaving(true);
		try {
			const reference = await api.addReferenceFiles(adding.paths, adding.note, scope, target);
			setAdding(null);
			load();
			learn(reference.id, { kind: "reference", id: reference.id });
		} catch (error) {
			toast.add({ title: "Could not add the reference", description: errorMessage(error), type: "error" });
		} finally {
			setSaving(false);
		}
	}

	const pending = memories.filter((memory) => memory.status === "pending" && memory.scope === scope);
	const active = memories.filter((memory) => memory.status === "active" && memory.scope === scope);
	const fresh = signals.filter((signal) => !signal.distilled);
	const linked = new Set(references.map((reference) => `reference:${reference.id}`));
	const general = active.filter((memory) => !linked.has(memory.source));
	const viewingMemories = shownViewing ? memories.filter((memory) => memory.status === "active" && memory.source === `reference:${shownViewing.id}`) : [];

	async function removeReference(reference: Reference) {
		await api
			.removeReference(reference.id)
			.catch((error) => toast.add({ title: "Could not remove the reference", description: errorMessage(error), type: "error" }));
		setViewing(null);
		useStore.setState((state) => ({ tasteVersion: state.tasteVersion + 1 }));
	}

	const memoryRow = (memory: Memory) => (
		<ContextMenu key={memory.id}>
			<ContextMenuTrigger
				render={
					<button
						type="button"
						onClick={() => setEditing(memory)}
						className="rounded-lg px-3 py-2 text-left transition-colors hover:bg-muted/60 data-popup-open:bg-muted/60"
					/>
				}
			>
				<div className="flex items-center gap-1.5">
					<span className="truncate text-sm">{memory.name}</span>
					{memory.kind !== "preference" && <Badge variant="outline">{kinds[memory.kind]}</Badge>}
				</div>
				<p className="line-clamp-2 text-xs text-muted-foreground">{memory.description}</p>
			</ContextMenuTrigger>
			<ContextMenuContent className="w-40">
				<ContextMenuItem onClick={() => setEditing(memory)}>Edit</ContextMenuItem>
				<ContextMenuSeparator />
				<ContextMenuItem variant="destructive" onClick={() => removeMemory(memory)}>
					Delete
				</ContextMenuItem>
			</ContextMenuContent>
		</ContextMenu>
	);
	const visibleReferences = references.filter((reference) =>
		target ? reference.project === target && reference.scope === "project" : reference.scope === "global",
	);

	return (
		<SettingsSection
			title="Learn design"
			description={
				Object.keys(learning).length > 0
					? `Learning ${Object.keys(learning).length === 1 ? "1 item" : `${Object.keys(learning).length} items`}… ${Object.values(learning).findLast(Boolean) ?? ""}`
					: "References, reactions and edits teach the agent what you like. Only approved memories reach its prompt."
			}
			actions={
				<>
					<Button variant="outline" size="sm" onClick={() => setAdding({ paths: [], note: "" })}>
						<ImagePlusIcon />
						Add reference
					</Button>
					<Button variant="outline" size="sm" onClick={() => setEditing({ ...blank, scope })}>
						<PlusIcon />
						New memory
					</Button>
				</>
			}
		>
			<div className="flex items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2.5">
				<div className="min-w-0">
					<div className="text-sm font-medium">{target ? targetName : "Your taste"}</div>
					<p className="text-xs text-muted-foreground">
						{target ? "Inspiration for this project only, such as a client's brand. It adds to your taste." : "Applies to every project."}
					</p>
				</div>
				<Select value={target ?? "global"} onValueChange={(value) => setTarget(value === "global" ? null : String(value))}>
					<SelectTrigger className="w-48 shrink-0">
						<SelectValue>{target ? targetName : "All projects"}</SelectValue>
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="global">All projects</SelectItem>
						{projects.map((item) => (
							<SelectItem key={item.id} value={item.id}>
								{item.name}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>

			{pending.length > 0 && (
				<Group title={`Suggestions · ${pending.length}`}>
					<div className="grid grid-cols-2 gap-2">
						{pending.map((memory) => (
							<div
								key={`${memory.scope}-${memory.id}`}
								className="flex flex-col gap-2 rounded-lg border bg-card p-3 animate-in fade-in-0 duration-200"
							>
								<button type="button" className="text-left" onClick={() => setEditing(memory)}>
									<div className="text-sm font-medium">{memory.name}</div>
									<p className="text-xs text-muted-foreground">{memory.description}</p>
								</button>
								<div className="mt-auto flex items-center gap-1">
									<Badge variant="outline">{kinds[memory.kind]}</Badge>
									<Button variant="ghost" size="icon-xs" aria-label="Reject" className="ml-auto" onClick={() => removeMemory(memory)}>
										<XIcon />
									</Button>
									<Button variant="secondary" size="icon-xs" aria-label="Approve" onClick={() => saveMemory({ ...memory, status: "active" })}>
										<CheckIcon />
									</Button>
								</div>
							</div>
						))}
					</div>
				</Group>
			)}

			{!target && (
				<Group
					title="Reactions"
					action={
						<Button
							variant="outline"
							size="sm"
							disabled={fresh.length === 0 || "distill" in learning}
							onClick={() => learn("distill", { kind: "distill", signals: fresh.map((signal) => signal.id) })}
						>
							{"distill" in learning && <Spinner />}
							Distill
						</Button>
					}
				>
					<p className="text-sm text-muted-foreground">
						{fresh.length === 0
							? "Like or dislike a design on the canvas, or edit its classes, to collect reactions."
							: `${fresh.length} new reactions to turn into suggestions.`}
					</p>
				</Group>
			)}

			<Group title="References">
				{visibleReferences.length === 0 && (
					<p className="text-sm text-muted-foreground">
						{target ? "Add screenshots of this client's brand, sites or apps." : "Add screenshots, or bookmark designs you like on the canvas."}
					</p>
				)}
				<div className="grid grid-cols-3 gap-2">
					{visibleReferences.map((reference) => (
						<ContextMenu key={reference.id}>
							<ContextMenuTrigger render={<div className="group/reference overflow-hidden rounded-lg border bg-card" />}>
								<div className="relative">
									{reference.files[0]?.endsWith(".html") ? (
										<div className="flex aspect-4/3 items-center justify-center text-muted-foreground">
											<FileCodeIcon className="size-5" />
										</div>
									) : (
										<button type="button" className="block w-full cursor-zoom-in" onClick={() => setViewing(reference)}>
											<img
												src={convertFileSrc(`${dataDir}/taste/references/${reference.files[0]}`)}
												alt={reference.note}
												loading="lazy"
												className="aspect-4/3 w-full object-cover"
											/>
										</button>
									)}
									{reference.files.length > 1 && (
										<Badge variant="secondary" className="absolute right-1.5 bottom-1.5">
											{reference.files.length} screens
										</Badge>
									)}
								</div>
								<div className="flex items-center gap-1 p-1.5">
									{reference.analyzed ? (
										<Badge variant="secondary">
											{(() => {
												const count = memories.filter(
													(memory) => memory.status === "active" && memory.source === `reference:${reference.id}`,
												).length;
												return count === 1 ? "1 memory" : `${count} memories`;
											})()}
										</Badge>
									) : (
										<Button
											variant="outline"
											size="xs"
											disabled={reference.id in learning}
											onClick={() => learn(reference.id, { kind: "reference", id: reference.id })}
										>
											{reference.id in learning && <Spinner />}
											Learn
										</Button>
									)}
								</div>
							</ContextMenuTrigger>
							<ContextMenuContent className="w-44">
								<ContextMenuItem onClick={() => setViewing(reference)}>Open</ContextMenuItem>
								<ContextMenuSeparator />
								<ContextMenuItem variant="destructive" onClick={() => removeReference(reference)}>
									Delete with its memories
								</ContextMenuItem>
							</ContextMenuContent>
						</ContextMenu>
					))}
				</div>
			</Group>

			<Group title={target ? "Memories" : "General taste"}>
				{general.length === 0 && (
					<p className="text-sm text-muted-foreground">
						Memories from reactions and edits land here. Memories learned from a reference live in that reference.
					</p>
				)}
				<div className="flex flex-col gap-0.5">{general.map(memoryRow)}</div>
			</Group>

			<Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
				<DialogContent className="sm:max-w-lg">
					{shownMemory && (
						<form
							className="flex flex-col gap-4"
							onSubmit={(event) => {
								event.preventDefault();
								saveMemory(shownMemory);
							}}
						>
							<DialogHeader>
								<DialogTitle>{shownMemory.id ? shownMemory.name : "New memory"}</DialogTitle>
								<DialogDescription>
									The rule is the one line the agent sees in every prompt. It reads the details when it needs them.
								</DialogDescription>
							</DialogHeader>
							<FieldGroup>
								<Field>
									<FieldLabel htmlFor="memory-name">Name</FieldLabel>
									<Input
										id="memory-name"
										required
										value={shownMemory.name}
										onChange={(event) => setEditing({ ...shownMemory, name: event.target.value })}
									/>
								</Field>
								<Field>
									<FieldLabel htmlFor="memory-description">Rule</FieldLabel>
									<Input
										id="memory-description"
										required
										placeholder="Prefers 6-8px radii on cards and buttons"
										value={shownMemory.description}
										onChange={(event) => setEditing({ ...shownMemory, description: event.target.value })}
									/>
								</Field>
								<div className="grid grid-cols-2 gap-3">
									<Field>
										<FieldLabel>Kind</FieldLabel>
										<Select value={shownMemory.kind} onValueChange={(kind) => setEditing({ ...shownMemory, kind: kind as MemoryKind })}>
											<SelectTrigger className="w-full">
												<SelectValue>{kinds[shownMemory.kind]}</SelectValue>
											</SelectTrigger>
											<SelectContent>
												{Object.entries(kinds).map(([id, label]) => (
													<SelectItem key={id} value={id}>
														{label}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</Field>
								</div>
								<Field>
									<FieldLabel htmlFor="memory-body">Details</FieldLabel>
									<Textarea
										id="memory-body"
										rows={6}
										className="select-text"
										value={shownMemory.body}
										onChange={(event) => setEditing({ ...shownMemory, body: event.target.value })}
									/>
								</Field>
							</FieldGroup>
							<DialogFooter>
								{shownMemory.id && (
									<Button type="button" variant="outline" className="mr-auto" onClick={() => removeMemory(shownMemory)}>
										Delete
									</Button>
								)}
								<Button type="submit" disabled={saving}>
									{saving && <Spinner />}
									Save
								</Button>
							</DialogFooter>
						</form>
					)}
				</DialogContent>
			</Dialog>

			<Dialog open={viewing !== null} onOpenChange={(open) => !open && setViewing(null)}>
				<DialogContent className="grid-rows-[auto_minmax(0,1fr)] gap-3 p-3 h-[min(56rem,calc(100dvh-4rem))] w-[min(64rem,calc(100vw-4rem))] max-w-none sm:max-w-none">
					{shownViewing && (
						<>
							<DialogTitle className="truncate pr-8 text-sm">
								{shownViewing.note || (shownViewing.files.length > 1 ? `${shownViewing.files.length} screens` : "Reference")}
							</DialogTitle>
							<div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
								{viewingMemories.length > 0 && (
									<div className="flex flex-col gap-0.5 rounded-lg border p-1">
										<div className="px-3 pt-1.5 text-xs font-medium text-muted-foreground">Learned from this reference</div>
										{viewingMemories.map(memoryRow)}
									</div>
								)}
								{shownViewing.files
									.filter((file) => !file.endsWith(".html"))
									.map((file) => (
										<img
											key={file}
											src={convertFileSrc(`${dataDir}/taste/references/${file}`)}
											alt=""
											loading="lazy"
											className="w-full rounded-lg border object-contain"
										/>
									))}
							</div>
						</>
					)}
				</DialogContent>
			</Dialog>

			<Dialog open={adding !== null} onOpenChange={(open) => !open && setAdding(null)}>
				<DialogContent className="sm:max-w-lg">
					{shownReference && (
						<form className="flex flex-col gap-4" onSubmit={addReference}>
							<DialogHeader>
								<DialogTitle>Add a reference</DialogTitle>
								<DialogDescription>
									One or more screens of a design you like, such as several pages of one site. The agent studies them together and saves what
									they teach as memories.
								</DialogDescription>
							</DialogHeader>
							<div className="grid grid-cols-3 gap-2">
								{shownReference.paths.map((path) => (
									<div key={path} className="group/screen relative animate-in fade-in-0 zoom-in-95 duration-200 ease-out">
										<img src={convertFileSrc(path)} alt="" className="aspect-4/3 w-full rounded-lg border object-cover" />
										<button
											type="button"
											aria-label="Remove screen"
											onClick={() => setAdding({ ...shownReference, paths: shownReference.paths.filter((item) => item !== path) })}
											className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border bg-popover text-muted-foreground opacity-0 transition-opacity group-hover/screen:opacity-100 hover:text-foreground"
										>
											<XIcon className="size-3" />
										</button>
									</div>
								))}
								<button
									type="button"
									onClick={async () => {
										const picked = await openFile({
											multiple: true,
											filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif"] }],
										});
										if (!picked) return;
										await api.allowPreview(picked);
										setAdding({ ...shownReference, paths: [...new Set([...shownReference.paths, ...picked])] });
									}}
									className="flex aspect-4/3 flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-xs text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
								>
									<ImagePlusIcon className="size-4" />
									{shownReference.paths.length === 0 ? "Add screens" : "Add more"}
								</button>
							</div>

							<Field>
								<FieldLabel htmlFor="reference-note">What do you like about it?</FieldLabel>
								<Textarea
									id="reference-note"
									rows={3}
									placeholder="The calm type scale and the generous spacing"
									value={shownReference.note}
									onChange={(event) => setAdding({ ...shownReference, note: event.target.value })}
								/>
							</Field>
							<DialogFooter>
								<Button type="submit" disabled={saving || shownReference.paths.length === 0}>
									{saving && <Spinner />}
									Add and learn
								</Button>
							</DialogFooter>
						</form>
					)}
				</DialogContent>
			</Dialog>
		</SettingsSection>
	);
}
