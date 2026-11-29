import { open as openFile } from "@tauri-apps/plugin-dialog";
import {
	ArrowUpIcon,
	ChevronDownIcon,
	FolderCodeIcon,
	FolderOpenIcon,
	FolderSearchIcon,
	ImageIcon,
	ImageOffIcon,
	LayoutDashboardIcon,
	LayoutTemplateIcon,
	LibraryIcon,
	MonitorIcon,
	PencilIcon,
	PlusIcon,
	PresentationIcon,
	ScanIcon,
	SmartphoneIcon,
	Trash2Icon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type Chat, importCodebase, type Part, send } from "@/agent/chat";
import { Logo } from "@/components/logo";
import { ProjectIcon } from "@/components/project-icon";
import { ProjectPreview } from "@/components/project-preview";
import { TitleBar } from "@/components/title-bar";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { useRetained } from "@/hooks/use-retained";
import { api, type DesignSystem, errorMessage, type ProjectMeta } from "@/lib/api";
import { DesignSystemPreview } from "@/components/design-system-preview";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { liveChats, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type Edit = { kind: "create"; location: string } | { kind: "edit"; project: ProjectMeta; location: string } | { kind: "delete"; project: ProjectMeta };

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

const kinds = [
	{ id: "Landing page", icon: LayoutTemplateIcon },
	{ id: "Mobile app", icon: SmartphoneIcon },
	{ id: "Web app", icon: MonitorIcon },
	{ id: "Dashboard", icon: LayoutDashboardIcon },
	{ id: "Slides", icon: PresentationIcon },
];

type History = { project: ProjectMeta; id: string; title: string; updated: number };

export function HomePage() {
	const projects = useStore((state) => state.projects);
	const openProject = useStore((state) => state.openProject);
	const refreshProjects = useStore((state) => state.refreshProjects);
	const [edit, setEdit] = useState<Edit | null>(null);
	const [saving, setSaving] = useState(false);
	const shown = useRetained(edit);
	const [kind, setKind] = useState<string | null>(null);
	const [prompt, setPrompt] = useState("");
	const [starting, setStarting] = useState(false);
	const [history, setHistory] = useState<History[]>([]);
	const [systems, setSystems] = useState<DesignSystem[]>([]);
	const [system, setSystem] = useState<DesignSystem | null>(null);
	const [files, setFiles] = useState<"projects" | "systems">("projects");
	const promptRef = useRef<HTMLTextAreaElement>(null);
	const closeTab = useStore((state) => state.closeTab);

	useEffect(() => {
		Promise.all(
			projects.map((project) =>
				api.listChats(project.id).then(
					(chats) => chats.map((chat) => ({ ...chat, project })),
					() => [],
				),
			),
		)
			.then((lists) =>
				setHistory(
					lists
						.flat()
						.sort((a, b) => b.updated - a.updated)
						.slice(0, 14),
				),
			)
			.catch(() => setHistory([]));
		api.listDesignSystems()
			.then(setSystems)
			.catch(() => setSystems([]));
	}, [projects]);

	async function start(name: string, then: (project: ProjectMeta) => Promise<unknown>) {
		setStarting(true);
		try {
			const project = await api.createProject(name, await api.defaultLocation());
			await openProject(project);
			await then(project);
		} catch (error) {
			toast.add({ title: "Could not start the project", description: errorMessage(error), type: "error" });
		} finally {
			setStarting(false);
		}
	}

	function submitPrompt() {
		const text = prompt.trim();
		if (!text || starting) return;
		const name =
			kind ??
			text
				.split(/\s+/)
				.slice(0, 4)
				.join(" ")
				.replace(/[^\p{L}\p{N} '-]/gu, "");
		start(name || "Untitled", async (project) => {
			if (system) await api.applyDesignSystem(project.id, system.id);
			await send([
				{
					type: "text",
					text: `${kind ? `${kind}: ${text}` : text}${system ? `\n\n[Use the project's design system "${system.name}": its tokens and components are already on the canvas.]` : ""}`,
				},
			]);
		});
	}

	async function importFolder() {
		const folder = await openFile({ directory: true, title: "Choose the project folder to import" });
		if (typeof folder === "string") start(folder.split("/").filter(Boolean).pop() ?? "Import", () => importCodebase(folder));
	}

	async function recreateScreenshot() {
		const path = await openFile({ filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }], title: "Choose a screenshot to recreate" });
		if (typeof path !== "string") return;
		start("Screenshot", async (project) => {
			const attached = await api.attachPath(project.id, path);
			const parts: Part[] = [
				{ type: "chip", kind: "file", path: attached.path, name: path.split("/").pop() ?? "screenshot.png", size: attached.size },
				{ type: "text", text: " Recreate this screenshot faithfully as an editable screen." },
			];
			await send(parts);
		});
	}

	async function openChat(item: History) {
		await openProject(item.project);
		const chat = liveChats.get(item.id)?.chat ?? (await api.loadChat<Chat>(item.project.id, item.id).catch(() => null));
		if (chat) useStore.setState({ chat });
	}

	async function run(action: () => Promise<unknown>, failure: string) {
		setSaving(true);
		try {
			await action();
			setEdit(null);
			await refreshProjects();
		} catch (error) {
			toast.add({ title: failure, description: errorMessage(error), type: "error" });
		} finally {
			setSaving(false);
		}
	}

	async function changeIcon(project: ProjectMeta) {
		const path = await openFile({ filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif", "svg"] }] });
		if (path) run(() => api.setProjectIcon(project.id, path), "Could not change the icon");
	}

	function submit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const name = String(new FormData(event.currentTarget).get("name"));
		if (shown?.kind === "edit") {
			const { project, location } = shown;
			return run(async () => {
				if (name !== project.name) await api.renameProject(project.id, name);
				if (location !== project.path.slice(0, project.path.lastIndexOf("/"))) await api.moveProject(project.id, location);
			}, "Could not update the project");
		}
		if (shown?.kind === "create") run(async () => openProject(await api.createProject(name, shown.location)), "Could not create the project");
	}

	async function create() {
		setEdit({ kind: "create", location: await api.defaultLocation() });
	}

	async function openExisting() {
		const path = await openFile({ directory: true, title: "Open a .uidesign project" });
		if (path) run(async () => openProject(await api.importProject(path)), "Could not open the project");
	}

	return (
		<div className="flex h-svh flex-col bg-sidebar">
			<TitleBar>
				<div className="flex items-center gap-2 px-1.5 text-sm font-medium">
					<Logo className="size-5" />
					UI Designer
				</div>
			</TitleBar>

			<main className="mx-2 mb-2 flex min-h-0 flex-1 flex-col overflow-y-auto rounded-xl bg-background ring-1 ring-border animate-in fade-in-0 duration-300">
				<section aria-label="Start a design" className="mx-auto flex w-full max-w-3xl flex-col items-center gap-4 px-6 pt-16 pb-12">
					<div className="flex flex-wrap justify-center gap-1.5">
						{kinds.map((item) => (
							<Button
								key={item.id}
								variant="outline"
								size="sm"
								aria-pressed={kind === item.id}
								onClick={() => {
									setKind(kind === item.id ? null : item.id);
									promptRef.current?.focus();
								}}
								className={cn("rounded-full text-muted-foreground", kind === item.id && "border-foreground/30 bg-muted text-foreground")}
							>
								<item.icon />
								{item.id}
							</Button>
						))}
					</div>
					<form
						onSubmit={(event) => {
							event.preventDefault();
							submitPrompt();
						}}
						className="flex w-full flex-col rounded-2xl border bg-card p-3 shadow-xs transition-colors focus-within:border-foreground/20"
					>
						<label htmlFor="home-prompt" className="sr-only">
							Describe what to design
						</label>
						<textarea
							id="home-prompt"
							ref={promptRef}
							rows={2}
							value={prompt}
							spellCheck={false}
							autoCorrect="off"
							autoCapitalize="off"
							onChange={(event) => setPrompt(event.target.value)}
							onKeyDown={(event) => {
								if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
								event.preventDefault();
								submitPrompt();
							}}
							placeholder={kind ? `Describe the ${kind.toLowerCase()}…` : "Describe what to design. It starts a new project."}
							className="max-h-48 min-h-12 resize-none bg-transparent px-1 text-sm leading-relaxed outline-none placeholder:text-muted-foreground"
						/>
						<div className="flex items-center justify-between gap-2">
							<DropdownMenu>
								<DropdownMenuTrigger
									render={<Button type="button" variant="ghost" size="sm" className="min-w-0 shrink text-muted-foreground" />}
								>
									<LibraryIcon />
									<span className="truncate">{system ? system.name : "No design system"}</span>
									<ChevronDownIcon />
								</DropdownMenuTrigger>
								<DropdownMenuContent align="start" className="w-64">
									<DropdownMenuGroup>
										<DropdownMenuLabel>Design system for the new project</DropdownMenuLabel>
										<DropdownMenuItem onClick={() => setSystem(null)}>None</DropdownMenuItem>
										{systems.map((item) => (
											<DropdownMenuItem key={item.id} onClick={() => setSystem(item)}>
												<span className="flex shrink-0 -space-x-1">
													{Object.entries(item.tokens)
														.filter(([name]) => name.startsWith("--color-"))
														.slice(0, 4)
														.map(([name, value]) => (
															<span
																key={name}
																className="size-3 rounded-full ring-1 ring-black/20"
																style={{ background: value }}
															/>
														))}
												</span>
												<span className="truncate">{item.name}</span>
											</DropdownMenuItem>
										))}
									</DropdownMenuGroup>
								</DropdownMenuContent>
							</DropdownMenu>
							<Button type="submit" size="icon-sm" className="rounded-full" disabled={!prompt.trim() || starting} aria-label="Start">
								{starting ? <Spinner /> : <ArrowUpIcon />}
							</Button>
						</div>
					</form>
					<div className="flex flex-wrap justify-center gap-2">
						<Button variant="outline" disabled={starting} onClick={importFolder}>
							<FolderCodeIcon />
							Import from codebase
						</Button>
						<Button variant="outline" disabled={starting} onClick={recreateScreenshot}>
							<ScanIcon />
							Recreate a screenshot
						</Button>
						<Button variant="outline" onClick={openExisting}>
							<FolderOpenIcon />
							Open project…
						</Button>
					</div>
				</section>

				<div className="mx-auto grid w-full max-w-6xl gap-8 px-6 pb-10 md:grid-cols-[15rem_1fr]">
					<section aria-labelledby="history-title" className="flex min-w-0 flex-col gap-1">
						<div className="flex h-8 items-center justify-between">
							<h2 id="history-title" className="text-sm font-semibold">
								Chat history
							</h2>
						</div>
						{history.length === 0 && <p className="text-sm text-muted-foreground">Your conversations appear here.</p>}
						<ul className="flex flex-col">
							{history.map((item) => (
								<li key={`${item.project.id}:${item.id}`}>
									<button
										type="button"
										onClick={() => openChat(item)}
										className="flex w-full min-w-0 flex-col rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted"
									>
										<span className="truncate text-sm">{item.title}</span>
										<span className="truncate text-xs text-muted-foreground">{item.project.name}</span>
									</button>
								</li>
							))}
						</ul>
					</section>

					<section aria-labelledby="projects-title" className="flex min-w-0 flex-col gap-3">
						<div className="flex h-8 items-center justify-between">
							<div className="flex items-center gap-1">
								<h2 id="projects-title" className="sr-only">
									Files
								</h2>
								{(["projects", "systems"] as const).map((tab) => (
									<Button
										key={tab}
										variant="ghost"
										size="sm"
										aria-pressed={files === tab}
										onClick={() => setFiles(tab)}
										className={cn("text-muted-foreground", files === tab && "bg-muted text-foreground")}
									>
										{tab === "projects" ? "Projects" : "Design systems"}
									</Button>
								))}
							</div>
							<Button variant="ghost" size="sm" className="text-muted-foreground" onClick={create}>
								<PlusIcon />
								New project
							</Button>
						</div>
						{files === "systems" && systems.length === 0 && (
							<Empty className="border border-dashed">
								<EmptyHeader>
									<EmptyTitle>No saved design systems</EmptyTitle>
									<EmptyDescription>
										Open a project, generate its design system in the Design system tab, then save it to the library to reuse it anywhere.
									</EmptyDescription>
								</EmptyHeader>
							</Empty>
						)}
						{files === "systems" && systems.length > 0 && (
							<div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4">
								{systems.map((item) => {
									const source = projects.find((project) => project.id === item.project);
									const colors = Object.keys(item.tokens).filter((name) => name.startsWith("--color-")).length;
									return (
										<DropdownMenu key={item.id}>
											<DropdownMenuTrigger
												render={
													<button
														type="button"
														className="flex flex-col overflow-hidden rounded-xl border bg-card text-left transition-colors outline-none hover:border-foreground/20 focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:border-foreground/20"
													/>
												}
											>
												<DesignSystemPreview system={item} className="aspect-16/10" />
												<div className="flex flex-col border-t p-3">
													<span className="truncate text-sm font-medium">{item.name}</span>
													<span className="text-xs text-muted-foreground">
														{colors} colors · {item.components.length} components
													</span>
												</div>
											</DropdownMenuTrigger>
											<DropdownMenuContent align="start" className="w-56">
												<DropdownMenuItem
													disabled={starting}
													onClick={() => start(item.name, (project) => api.applyDesignSystem(project.id, item.id))}
												>
													<PlusIcon />
													New project with it
												</DropdownMenuItem>
												{source && (
													<DropdownMenuItem onClick={() => openProject(source)}>
														<FolderOpenIcon />
														Open {source.name}
													</DropdownMenuItem>
												)}
												<DropdownMenuSeparator />
												<DropdownMenuItem
													variant="destructive"
													onClick={() =>
														api
															.deleteDesignSystem(item.id)
															.then(() => setSystems((current) => current.filter((other) => other.id !== item.id)))
													}
												>
													<Trash2Icon />
													Delete
												</DropdownMenuItem>
											</DropdownMenuContent>
										</DropdownMenu>
									);
								})}
							</div>
						)}
						{files === "projects" && projects.length === 0 && (
							<Empty className="border border-dashed">
								<EmptyHeader>
									<EmptyMedia variant="icon">
										<Logo />
									</EmptyMedia>
									<EmptyTitle>No projects yet</EmptyTitle>
									<EmptyDescription>Describe a design above, or create an empty project.</EmptyDescription>
								</EmptyHeader>
								<EmptyContent>
									<Button variant="outline" onClick={create}>
										New project
									</Button>
								</EmptyContent>
							</Empty>
						)}
						{files === "projects" && projects.length > 0 && (
							<div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4">
								{projects.map((project) => {
									const hours = (project.updated - Date.now() / 1000) / 3600;
									const edited =
										Math.abs(hours) < 24 ? relative.format(Math.round(hours), "hour") : relative.format(Math.round(hours / 24), "day");
									return (
										<ContextMenu key={project.id}>
											<ContextMenuTrigger
												render={
													<button
														type="button"
														onClick={() => openProject(project)}
														className="group/project flex flex-col overflow-hidden rounded-xl border bg-card text-left transition-colors outline-none hover:border-foreground/20 focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:border-foreground/20"
													/>
												}
											>
												<ProjectPreview project={project} />
												<div className="flex items-center gap-2.5 border-t p-3">
													<ProjectIcon project={project} className="size-7 rounded-md text-xs" />
													<div className="min-w-0">
														<div className="truncate text-sm font-medium">{project.name}</div>
														<div className="text-xs text-muted-foreground">Edited {edited}</div>
													</div>
												</div>
											</ContextMenuTrigger>
											<ContextMenuContent className="w-48">
												<ContextMenuItem
													onClick={() =>
														setEdit({ kind: "edit", project, location: project.path.slice(0, project.path.lastIndexOf("/")) })
													}
												>
													<PencilIcon />
													Edit
												</ContextMenuItem>
												<ContextMenuItem onClick={() => changeIcon(project)}>
													<ImageIcon />
													Change icon…
												</ContextMenuItem>
												{project.icon && (
													<ContextMenuItem
														onClick={() => run(() => api.setProjectIcon(project.id, null), "Could not remove the icon")}
													>
														<ImageOffIcon />
														Remove icon
													</ContextMenuItem>
												)}
												<ContextMenuItem onClick={() => api.revealProject(project.id)}>
													<FolderSearchIcon />
													Show in Finder
												</ContextMenuItem>
												<ContextMenuSeparator />
												<ContextMenuItem variant="destructive" onClick={() => setEdit({ kind: "delete", project })}>
													<Trash2Icon />
													Delete
												</ContextMenuItem>
											</ContextMenuContent>
										</ContextMenu>
									);
								})}
							</div>
						)}
					</section>
				</div>
			</main>

			<Dialog open={edit !== null && edit.kind !== "delete"} onOpenChange={(open) => !open && setEdit(null)}>
				<DialogContent className="sm:max-w-sm">
					<form key={shown?.kind === "edit" ? shown.project.id : "create"} onSubmit={submit} className="flex flex-col gap-4">
						<DialogHeader>
							<DialogTitle>{shown?.kind === "edit" ? "Edit project" : "New project"}</DialogTitle>
						</DialogHeader>
						<Field>
							<FieldLabel htmlFor="project-name">Name</FieldLabel>
							<Input
								id="project-name"
								name="name"
								required
								autoFocus
								placeholder="Acme website"
								defaultValue={shown?.kind === "edit" ? shown.project.name : ""}
							/>
						</Field>
						{(shown?.kind === "create" || shown?.kind === "edit") && (
							<Field>
								<FieldLabel>Location</FieldLabel>
								<div className="flex items-center gap-2">
									<div
										className="min-w-0 flex-1 truncate rounded-md border bg-muted/40 px-2.5 py-1.5 text-xs text-muted-foreground"
										title={shown.location}
									>
										{shown.location.replace(/^\/Users\/[^/]+/, "~")}
									</div>
									<Button
										type="button"
										variant="outline"
										size="sm"
										onClick={async () => {
											const location = await openFile({
												directory: true,
												defaultPath: shown.location,
												title: "Choose where to save the project",
											});
											if (location) setEdit({ ...shown, location });
										}}
									>
										Change…
									</Button>
								</div>
							</Field>
						)}
						<DialogFooter>
							<Button type="submit" disabled={saving}>
								{saving && <Spinner />}
								{shown?.kind === "edit" ? "Save" : "Create"}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>

			<AlertDialog open={edit?.kind === "delete"} onOpenChange={(open) => !open && setEdit(null)}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Delete {shown?.kind === "delete" && shown.project.name}?</AlertDialogTitle>
						<AlertDialogDescription>The project file moves to the Trash, so you can still restore it from there.</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							disabled={saving}
							onClick={() =>
								shown?.kind === "delete" &&
								run(async () => {
									await api.deleteProject(shown.project.id);
									closeTab(shown.project.id);
								}, "Could not delete the project")
							}
						>
							{saving && <Spinner />}
							Delete
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}
