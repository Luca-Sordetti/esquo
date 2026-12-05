import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open as openFile } from "@tauri-apps/plugin-dialog";
import {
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
	PresentationIcon,
	SmartphoneIcon,
} from "@/components/icons";
import { ArrowUpIcon, ChevronDownIcon, FileIcon, PenToolIcon, PlusIcon, ScanIcon, Trash2Icon, XIcon } from "@/components/icons";
import { importFigma, pickFigmaFile } from "@/canvas/actions";
import { useCallback, useEffect, useRef, useState } from "react";
import { importCodebase, newChat, type Part, send } from "@/agent/chat";
import { AgentsPicker, ModelPicker } from "@/agent/composer";
import { Truncated } from "@/components/truncated";
import { Logo } from "@/components/logo";
import { ProjectPreview } from "@/components/project-preview";
import { Rail } from "@/components/rail";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { loadChat, useStore } from "@/lib/store";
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

type Pending = { id: string; name: string; path?: string; file?: File };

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
	const [options, setOptions] = useState(() => {
		const { provider, model, effort, agents } = newChat();
		return { provider, model, effort, agents };
	});
	const changeOptions = useCallback((patch: Partial<typeof options>) => setOptions((current) => ({ ...current, ...patch })), []);
	const [pending, setPending] = useState<Pending[]>([]);
	const [dragging, setDragging] = useState(false);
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

	useEffect(() => {
		const unlisten = getCurrentWebview().onDragDropEvent(({ payload }) => {
			setDragging(payload.type === "enter" || payload.type === "over");
			if (payload.type === "drop") addPaths(payload.paths);
		});
		return () => {
			unlisten.then((stopListening) => stopListening());
		};
	}, []);

	function addPaths(paths: string[]) {
		setPending((current) => [...current, ...paths.map((path) => ({ id: crypto.randomUUID(), name: path.split("/").pop() ?? "file", path }))]);
	}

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
		if ((!text && pending.length === 0) || starting) return;
		const name =
			kind ??
			(text || pending[0].name.replace(/\.[^.]+$/, ""))
				.split(/\s+/)
				.slice(0, 4)
				.join(" ")
				.replace(/[^\p{L}\p{N} '-]/gu, "");
		start(name || "Untitled", async (project) => {
			useStore.setState((state) => ({ chat: { ...state.chat, ...options } }));
			if (system) await api.applyDesignSystem(project.id, system.id);
			const files = await Promise.all(
				pending.map(async (item) => {
					const attached = item.file ? await api.attachFile(project.id, item.file) : await api.attachPath(project.id, item.path ?? "");
					return { type: "chip", kind: "file", path: attached.path, name: item.name, size: attached.size } satisfies Part;
				}),
			);
			await send([
				...files,
				{
					type: "text",
					text: `${files.length > 0 ? " " : ""}${kind ? `${kind}: ${text}` : text}${system ? `\n\n[Use the project's design system "${system.name}": its tokens and components are already on the canvas.]` : ""}`,
				},
			]);
		});
	}

	async function importFolder() {
		const folder = await openFile({ directory: true, title: "Choose the project folder to import" });
		if (typeof folder === "string") start(folder.split("/").filter(Boolean).pop() ?? "Import", () => importCodebase(folder));
	}

	async function importFigmaFile() {
		const path = await pickFigmaFile();
		if (path)
			start(
				path
					.split("/")
					.pop()
					?.replace(/\.fig$/i, "")
					.trim() || "Figma import",
				(project) => importFigma(project.id, path),
			);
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
		const chat = await loadChat(item.project.id, item.id).catch(() => null);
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

	const pill =
		"inline-flex items-center gap-1.5 rounded-full transition-colors duration-150 ease-out outline-none focus-visible:outline-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0";
	const card =
		"group flex flex-col text-left outline-none focus-visible:[&>div:first-child]:shadow-[0_0_0_2px_var(--primary)] data-popup-open:[&>div:first-child]:shadow-[0_0_0_2px_var(--primary)]";
	const thumbnail = "overflow-hidden rounded-2xl bg-stage transition-[box-shadow] duration-200 group-hover:shadow-[0_0_0_2px_var(--primary)]";

	return (
		<div className="flex h-svh flex-col bg-background">
			<TitleBar>
				<div className="flex items-center gap-2 px-1.5 text-[15px] font-medium">
					<Logo className="size-5" />
					UI Designer
				</div>
			</TitleBar>

			<div className="flex min-h-0 flex-1">
				<Rail />
				<main className="flex min-w-0 flex-1 flex-col overflow-hidden px-10 animate-in fade-in-0 duration-300">
					<section aria-labelledby="home-title" className="mx-auto w-full max-w-3xl shrink-0 pt-12 text-center">
						<h1 id="home-title" className="text-[32px] font-semibold tracking-tight text-balance">
							What should we design?
						</h1>
						<p className="mt-2 text-[15px] text-muted-foreground">
							Describe it and the agent builds it live on the canvas. It starts a new project.
						</p>
						<div className="mt-7 flex flex-wrap justify-center gap-2">
							{kinds.map((item) => (
								<button
									key={item.id}
									type="button"
									aria-pressed={kind === item.id}
									onClick={() => {
										setKind(kind === item.id ? null : item.id);
										promptRef.current?.focus();
									}}
									className={cn(
										pill,
										"h-9 border px-3.5 text-[14px]",
										kind === item.id ? "border-transparent bg-bubble text-foreground" : "hover:bg-muted [&_svg]:text-muted-foreground",
									)}
								>
									<item.icon filled={kind === item.id} />
									{item.id}
								</button>
							))}
						</div>
						<form
							onSubmit={(event) => {
								event.preventDefault();
								submitPrompt();
							}}
							className={cn(
								"mt-5 flex flex-col rounded-composer border bg-background p-4 text-left shadow-sm transition-colors duration-150 ease-out focus-within:border-foreground/20 dark:bg-card",
								dragging && "border-primary/60 bg-primary/5",
							)}
						>
							{pending.length > 0 && (
								<ul className="mb-2 flex flex-wrap gap-1.5">
									{pending.map((item) => (
										<li key={item.id} className="flex h-7 max-w-60 items-center gap-1.5 rounded-full bg-muted pr-1 pl-2.5 text-[13px]">
											<FileIcon className="size-3.5 shrink-0 text-muted-foreground" />
											<Truncated text={item.name} />
											<button
												type="button"
												aria-label={`Remove ${item.name}`}
												onClick={() => setPending((current) => current.filter((other) => other.id !== item.id))}
												className="flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 ease-out hover:bg-background hover:text-foreground [&_svg]:size-3"
											>
												<XIcon />
											</button>
										</li>
									))}
								</ul>
							)}
							<label htmlFor="home-prompt" className="sr-only">
								Describe what to design
							</label>
							<textarea
								id="home-prompt"
								ref={promptRef}
								rows={3}
								value={prompt}
								spellCheck={false}
								autoCorrect="off"
								autoCapitalize="off"
								onChange={(event) => setPrompt(event.target.value)}
								onPaste={(event) => {
									const files = [...event.clipboardData.files].filter(
										(file) => file.type.startsWith("image/") || file.type.startsWith("video/"),
									);
									if (files.length === 0) return;
									event.preventDefault();
									setPending((current) => [
										...current,
										...files.map((file) => ({ id: crypto.randomUUID(), name: file.name || "Pasted image.png", file })),
									]);
								}}
								onKeyDown={(event) => {
									if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
									event.preventDefault();
									submitPrompt();
								}}
								placeholder={kind ? `Describe the ${kind.toLowerCase()}…` : "Describe what to design. It starts a new project."}
								className="max-h-48 resize-none bg-transparent text-[15px] leading-6 outline-none placeholder:text-muted-foreground"
							/>
							<div className="mt-2 flex min-w-0 items-center gap-1">
								<button
									type="button"
									aria-label="Attach files"
									onClick={async () => {
										const paths = await openFile({ multiple: true });
										if (paths) addPaths(paths);
									}}
									className={cn(
										pill,
										"size-8 shrink-0 justify-center text-muted-foreground hover:bg-muted hover:text-foreground [&_svg]:size-4.5",
									)}
								>
									<PlusIcon />
								</button>
								<AgentsPicker agents={options.agents} onChange={changeOptions} />
								<DropdownMenu>
									<DropdownMenuTrigger
										render={
											<button
												type="button"
												className={cn(
													pill,
													"h-8 min-w-0 shrink px-2.5 text-[13px] text-muted-foreground hover:bg-muted hover:text-foreground data-popup-open:bg-muted",
												)}
											/>
										}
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
								<span className="min-w-0 flex-1" />
								<ModelPicker chat={options} onChange={changeOptions} />
								<button
									type="submit"
									disabled={(!prompt.trim() && pending.length === 0) || starting}
									aria-label="Start"
									className={cn(pill, "size-8 justify-center bg-primary text-white hover:bg-primary-hover active:scale-[0.96]")}
								>
									{starting ? <Spinner /> : <ArrowUpIcon />}
								</button>
							</div>
						</form>
						<div className="mt-4 flex flex-wrap justify-center gap-2">
							{[
								{ label: "Import from codebase", icon: FolderCodeIcon, onClick: importFolder, disabled: starting },
								{ label: "Import Figma file", icon: PenToolIcon, onClick: importFigmaFile, disabled: starting },
								{ label: "Recreate a screenshot", icon: ScanIcon, onClick: recreateScreenshot, disabled: starting },
								{ label: "Open project…", icon: FolderOpenIcon, onClick: openExisting, disabled: false },
							].map((action) => (
								<button
									key={action.label}
									type="button"
									disabled={action.disabled}
									onClick={action.onClick}
									className={cn(pill, "h-8 px-3 text-[13px] text-muted-foreground hover:bg-muted hover:text-foreground")}
								>
									<action.icon />
									{action.label}
								</button>
							))}
						</div>
					</section>

					<div className="mx-auto mt-10 flex min-h-0 w-full max-w-6xl flex-1 gap-12">
						<section aria-labelledby="history-title" className="flex min-h-0 w-[260px] shrink-0 flex-col">
							<h2 id="history-title" className="flex h-9 items-center px-3 text-[15px] font-semibold">
								Recent chats
							</h2>
							{history.length === 0 && <p className="px-3 text-[13px] text-muted-foreground">Your conversations appear here.</p>}
							<ul className="mt-1 flex min-h-0 flex-col overflow-y-auto pb-10 [scrollbar-width:none]">
								{history.map((item) => (
									<li key={`${item.project.id}:${item.id}`}>
										<button
											type="button"
											onClick={() => openChat(item)}
											className="flex w-full min-w-0 flex-col rounded-xl px-3 py-2 text-left transition-colors duration-150 ease-out outline-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
										>
											<span className="truncate text-[14px]">{item.title}</span>
											<span className="truncate text-[12px] text-muted-foreground">{item.project.name}</span>
										</button>
									</li>
								))}
							</ul>
						</section>

						<Tabs
							value={files}
							onValueChange={(value: "projects" | "systems") => setFiles(value)}
							render={<section aria-label="Files" />}
							className="min-h-0 min-w-0 flex-1 gap-0"
						>
							<div className="flex items-center justify-between gap-3">
								<TabsList>
									<TabsTrigger value="projects" className="h-7 px-3.5">
										Projects
									</TabsTrigger>
									<TabsTrigger value="systems" className="h-7 px-3.5">
										Design systems
									</TabsTrigger>
								</TabsList>
								<button type="button" onClick={create} className={cn(pill, "h-9 border px-3.5 text-[13px] font-medium hover:bg-muted")}>
									<PlusIcon />
									New project
								</button>
							</div>
							<TabsContent value="projects" className="-mx-1 mt-4 min-h-0 flex-1 overflow-y-auto px-1 pt-1 pb-10 [scrollbar-width:none]">
								{projects.length === 0 && (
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
								{projects.length > 0 && (
									<div className="grid grid-cols-1 gap-x-5 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
										{projects.map((project) => {
											const hours = (project.updated - Date.now() / 1000) / 3600;
											const edited =
												Math.abs(hours) < 24
													? relative.format(Math.round(hours), "hour")
													: relative.format(Math.round(hours / 24), "day");
											return (
												<ContextMenu key={project.id}>
													<ContextMenuTrigger render={<button type="button" onClick={() => openProject(project)} className={card} />}>
														<div className={thumbnail}>
															<ProjectPreview project={project} />
														</div>
														<h3 className="mt-3 truncate px-1 text-[14px] font-medium">{project.name}</h3>
														<p className="px-1 text-[12px] text-muted-foreground">Edited {edited}</p>
													</ContextMenuTrigger>
													<ContextMenuContent className="w-48">
														<ContextMenuItem
															onClick={() =>
																setEdit({
																	kind: "edit",
																	project,
																	location: project.path.slice(0, project.path.lastIndexOf("/")),
																})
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
							</TabsContent>
							<TabsContent value="systems" className="-mx-1 mt-4 min-h-0 flex-1 overflow-y-auto px-1 pt-1 pb-10 [scrollbar-width:none]">
								{systems.length === 0 && (
									<Empty className="border border-dashed">
										<EmptyHeader>
											<EmptyTitle>No saved design systems</EmptyTitle>
											<EmptyDescription>
												Open a project, generate its design system in the Design system tab, then save it to the library to reuse it
												anywhere.
											</EmptyDescription>
										</EmptyHeader>
									</Empty>
								)}
								{systems.length > 0 && (
									<div className="grid grid-cols-1 gap-x-5 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
										{systems.map((item) => {
											const source = projects.find((project) => project.id === item.project);
											const colors = Object.keys(item.tokens).filter((name) => name.startsWith("--color-")).length;
											return (
												<DropdownMenu key={item.id}>
													<DropdownMenuTrigger render={<button type="button" className={card} />}>
														<div className={thumbnail}>
															<DesignSystemPreview system={item} className="aspect-16/10" />
														</div>
														<h3 className="mt-3 truncate px-1 text-[14px] font-medium">{item.name}</h3>
														<p className="px-1 text-[12px] text-muted-foreground">
															{colors} colors · {item.components.length} components
														</p>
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
							</TabsContent>
						</Tabs>
					</div>
				</main>
			</div>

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
