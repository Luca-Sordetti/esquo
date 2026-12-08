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
import { ArrowUpIcon, ChevronDownIcon, PaletteIcon, PenToolIcon, PlusIcon, ScanIcon, SparklesIcon, Trash2Icon, XIcon } from "@/components/icons";
import { applyBrand, BrandDialog, type BrandKit } from "@/canvas/brand";
import { importFigma, pickFigmaFile } from "@/canvas/actions";
import { useCallback, useEffect, useRef, useState } from "react";
import { importCodebase, newChat, type Part, send } from "@/agent/chat";
import { AgentsPicker, ModelPicker } from "@/agent/composer";
import { usePrompt } from "@/agent/prompt";
import { VoiceButton } from "@/agent/voice";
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { useRetained } from "@/hooks/use-retained";
import { api, type DesignSystem, errorMessage, type ProjectMeta } from "@/lib/api";
import { DesignSystemPreview } from "@/components/design-system-preview";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { loadChat, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { language, t } from "@/lib/i18n";

type Edit = { kind: "create"; location: string } | { kind: "edit"; project: ProjectMeta; location: string } | { kind: "delete"; project: ProjectMeta };

const relative = new Intl.RelativeTimeFormat(language, { numeric: "auto" });

const kinds = [
	{
		id: "Landing page",
		label: t("Landing page"),
		placeholder: t("Describe the landing page…"),
		icon: LayoutTemplateIcon,
		examples: [
			t("A landing page for a coffee subscription, warm and editorial"),
			t("A launch page for an AI note-taking app with pricing and FAQ"),
			t("A portfolio for an architecture studio with large photos"),
		],
	},
	{
		id: "Mobile app",
		label: t("Mobile app"),
		placeholder: t("Describe the mobile app…"),
		icon: SmartphoneIcon,
		examples: [
			t("A three-screen onboarding for a meditation app"),
			t("A habit tracker with a home, stats and settings screen"),
			t("A food delivery app: restaurant list, menu and checkout"),
		],
	},
	{
		id: "Web app",
		label: t("Web app"),
		placeholder: t("Describe the web app…"),
		icon: MonitorIcon,
		examples: [
			t("A project management board with tasks, filters and a detail panel"),
			t("An email client with folders, a message list and a reader"),
			t("A CRM contact page with activity timeline and deals"),
		],
	},
	{
		id: "Dashboard",
		label: t("Dashboard"),
		placeholder: t("Describe the dashboard…"),
		icon: LayoutDashboardIcon,
		examples: [
			t("An analytics dashboard for a SaaS: revenue, signups and churn"),
			t("An e-commerce admin with orders, inventory and top products"),
			t("A server monitoring dashboard with uptime, latency and alerts"),
		],
	},
	{
		id: "Slides",
		label: t("Slides"),
		placeholder: t("Describe the slides…"),
		icon: PresentationIcon,
		examples: [
			t("A 10-slide seed pitch deck for a climate tech startup"),
			t("A quarterly business review with charts and key metrics"),
			t("A product launch keynote, bold and minimal"),
		],
	},
];

type History = { project: ProjectMeta; id: string; title: string; updated: number };

export function HomePage() {
	const projects = useStore((state) => state.projects);
	const openProject = useStore((state) => state.openProject);
	const refreshProjects = useStore((state) => state.refreshProjects);
	const [edit, setEdit] = useState<Edit | null>(null);
	const [saving, setSaving] = useState(false);
	const shown = useRetained(edit);
	const [previewing, setPreviewing] = useState<DesignSystem | null>(null);
	const previewed = useRetained(previewing);
	const [previews, setPreviews] = useState<Record<string, string>>({});
	const [kind, setKind] = useState<string | null>(null);
	const [examplesOpen, setExamplesOpen] = useState(false);
	const [exampleKind, setExampleKind] = useState(kinds[0].id);
	const [starting, setStarting] = useState(false);
	const [history, setHistory] = useState<History[]>([]);
	const [systems, setSystems] = useState<DesignSystem[]>([]);
	const [system, setSystem] = useState<DesignSystem | null>(null);
	const [brand, setBrand] = useState<BrandKit | null>(null);
	const [brandOpen, setBrandOpen] = useState(false);
	const [files, setFiles] = useState<"projects" | "systems">("projects");
	const [options, setOptions] = useState(() => {
		const { provider, model, effort, agents } = newChat();
		return { provider, model, effort, agents };
	});
	const changeOptions = useCallback((patch: Partial<typeof options>) => setOptions((current) => ({ ...current, ...patch })), []);
	const prompt = usePrompt({
		placeholder: kinds.find((item) => item.id === kind)?.placeholder ?? t("Describe what to design. It starts a new project."),
		draftKey: "draft:home",
		dropAnywhere: true,
		attachTo: "home",
		menuBelow: true,
		className: "max-h-48 min-h-18 text-[15px]",
		onSubmit: (parts) => {
			submitPrompt(parts);
			return false;
		},
	});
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

	function openPreview(item: DesignSystem) {
		setPreviewing(item);
		if (previews[item.id]) return;
		api.previewDesignSystem(item.id)
			.then((html) => setPreviews((current) => ({ ...current, [item.id]: html })))
			.catch((error) => toast.add({ title: t("Could not preview the design system"), description: errorMessage(error), type: "error" }));
	}

	async function start(name: string, then: (project: ProjectMeta) => Promise<unknown>) {
		setStarting(true);
		try {
			const project = await api.createProject(name, await api.defaultLocation());
			await openProject(project);
			await then(project);
		} catch (error) {
			toast.add({ title: t("Could not start the project"), description: errorMessage(error), type: "error" });
		} finally {
			setStarting(false);
		}
	}

	function submitPrompt(parts: Part[]) {
		if (starting) return;
		const text = parts
			.map((part) => (part.type === "text" ? part.text : ""))
			.join("")
			.trim();
		const firstChip = parts.find((part) => part.type === "chip");
		const name =
			kind ??
			(text || (firstChip?.name ?? "").replace(/\.[^.]+$/, ""))
				.split(/\s+/)
				.slice(0, 4)
				.join(" ")
				.replace(/[^\p{L}\p{N} '-]/gu, "");
		start(name || t("Untitled"), async (project) => {
			useStore.setState((state) => ({ chat: { ...state.chat, ...options } }));
			if (system) await api.applyDesignSystem(project.id, system.id);
			const brandNote = brand ? await applyBrand(project.id, brand) : "";
			const attached = await Promise.all(
				parts.map(async (part) => {
					if (part.type !== "chip" || part.kind !== "file") return part;
					return { ...part, ...(await api.attachPath(project.id, part.path)) };
				}),
			);
			await send([
				...(kind ? [{ type: "text", text: `${kind}: ` } satisfies Part] : []),
				...attached,
				...(system
					? [
							{
								type: "text",
								text: `\n\n[Use the project's design system "${system.name}": its tokens and components are already on the canvas.]`,
							} satisfies Part,
						]
					: []),
				...(brandNote ? [{ type: "text", text: brandNote } satisfies Part] : []),
			]);
			localStorage.removeItem("draft:home");
		});
	}

	async function importFolder() {
		const folder = await openFile({ directory: true, title: t("Choose the project folder to import") });
		if (typeof folder === "string") start(folder.split("/").filter(Boolean).pop() ?? t("Import"), () => importCodebase(folder));
	}

	async function importFigmaFile() {
		const path = await pickFigmaFile();
		if (path)
			start(
				path
					.split("/")
					.pop()
					?.replace(/\.fig$/i, "")
					.trim() || t("Figma import"),
				(project) => importFigma(project.id, path),
			);
	}

	async function recreateScreenshot() {
		const path = await openFile({
			filters: [{ name: t("Images"), extensions: ["png", "jpg", "jpeg", "webp"] }],
			title: t("Choose a screenshot to recreate"),
		});
		if (typeof path !== "string") return;
		start(t("Screenshot"), async (project) => {
			const attached = await api.attachPath(project.id, path);
			const parts: Part[] = [
				{ type: "chip", kind: "file", path: attached.path, name: path.split("/").pop() ?? "screenshot.png", size: attached.size },
				{ type: "text", text: " Recreate this screenshot faithfully as an editable screen." },
			];
			await send(parts, { solo: true });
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
		const path = await openFile({ filters: [{ name: t("Images"), extensions: ["png", "jpg", "jpeg", "webp", "gif", "svg"] }] });
		if (path) run(() => api.setProjectIcon(project.id, path), t("Could not change the icon"));
	}

	function submit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const name = String(new FormData(event.currentTarget).get("name"));
		if (shown?.kind === "edit") {
			const { project, location } = shown;
			return run(async () => {
				if (name !== project.name) await api.renameProject(project.id, name);
				if (location !== project.path.slice(0, project.path.lastIndexOf("/"))) await api.moveProject(project.id, location);
			}, t("Could not update the project"));
		}
		if (shown?.kind === "create") run(async () => openProject(await api.createProject(name, shown.location)), t("Could not create the project"));
	}

	async function create() {
		setEdit({ kind: "create", location: await api.defaultLocation() });
	}

	async function openExisting() {
		const path = await openFile({ directory: true, title: t("Open an .esquo project") });
		if (path) run(async () => openProject(await api.importProject(path)), t("Could not open the project"));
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
					Esquo
				</div>
			</TitleBar>

			<div className="flex min-h-0 flex-1">
				<Rail />
				<main className="flex min-w-0 flex-1 flex-col overflow-hidden px-10 animate-in fade-in-0 duration-300">
					<section aria-labelledby="home-title" className="mx-auto w-full max-w-3xl shrink-0 pt-12 text-center">
						<h1 id="home-title" className="text-[32px] font-semibold tracking-tight text-balance">
							{t("What should we design?")}
						</h1>
						<p className="mt-2 text-[15px] text-muted-foreground">
							{t("Describe it and the agent builds it live on the canvas. It starts a new project.")}
						</p>
						<div className="mt-7 flex flex-wrap justify-center gap-2">
							{kinds.map((item) => (
								<button
									key={item.id}
									type="button"
									aria-pressed={kind === item.id}
									onClick={() => {
										setKind(kind === item.id ? null : item.id);
										prompt.editor?.commands.focus();
									}}
									className={cn(
										pill,
										"h-9 border px-3.5 text-[14px]",
										kind === item.id ? "border-transparent bg-bubble text-foreground" : "hover:bg-muted [&_svg]:text-muted-foreground",
									)}
								>
									<item.icon filled={kind === item.id} />
									{item.label}
								</button>
							))}
						</div>
						<div ref={prompt.zone} className="relative mt-5 text-left">
							{prompt.overlays}
							<form
								onSubmit={(event) => {
									event.preventDefault();
									prompt.submit();
								}}
								className={cn(
									"flex flex-col rounded-composer border bg-background p-4 shadow-sm transition-colors duration-150 ease-out focus-within:border-foreground/20 dark:bg-card",
									prompt.dragging && "border-primary/60 bg-primary/5",
								)}
							>
								{prompt.content}
								<div className="mt-2 flex min-w-0 items-center gap-1">
									{prompt.attachButton}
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
											<span className="truncate">{system ? system.name : t("No design system")}</span>
											<ChevronDownIcon />
										</DropdownMenuTrigger>
										<DropdownMenuContent align="start" className="w-64">
											<DropdownMenuGroup>
												<DropdownMenuLabel>{t("Design system for the new project")}</DropdownMenuLabel>
												<DropdownMenuItem onClick={() => setSystem(null)}>{t("None")}</DropdownMenuItem>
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
									<button
										type="button"
										onClick={() => setBrandOpen(true)}
										className={cn(pill, "h-8 min-w-0 shrink px-2.5 text-[13px] text-muted-foreground hover:bg-muted hover:text-foreground")}
									>
										{brand ? (
											<span className="flex shrink-0 -space-x-1">
												{[brand.primary, brand.accent, brand.background]
													.filter((color): color is string => Boolean(color))
													.map((color) => (
														<span key={color} className="size-3 rounded-full ring-1 ring-black/20" style={{ background: color }} />
													))}
											</span>
										) : (
											<PaletteIcon />
										)}
										<span className="truncate">{brand ? brand.name : t("Brand")}</span>
										{brand && (
											<span
												role="button"
												aria-label={t("Remove brand")}
												onClick={(event) => {
													event.stopPropagation();
													setBrand(null);
												}}
												className="-mr-1 rounded-full p-0.5 hover:bg-foreground/10 [&_svg]:size-3.5"
											>
												<XIcon />
											</span>
										)}
									</button>
									<button
										type="button"
										onClick={() => {
											setExampleKind(kind ?? kinds[0].id);
											setExamplesOpen(true);
										}}
										className={cn(pill, "h-8 shrink-0 bg-primary/10 px-2.5 text-[13px] text-primary hover:bg-primary/15")}
									>
										<SparklesIcon />
										{t("Examples")}
									</button>
									<span className="min-w-0 flex-1" />
									<ModelPicker chat={options} onChange={changeOptions} />
									<VoiceButton editor={prompt.editor} />
									<button
										type="submit"
										disabled={prompt.empty || prompt.attaching || starting}
										aria-label={t("Start")}
										className={cn(pill, "size-8 justify-center bg-primary text-white hover:bg-primary-hover active:scale-[0.96]")}
									>
										{starting ? <Spinner /> : <ArrowUpIcon />}
									</button>
								</div>
							</form>
						</div>
						<div className="mt-4 flex flex-wrap justify-center gap-2">
							{[
								{ id: "codebase", label: t("Import from codebase"), icon: FolderCodeIcon, onClick: importFolder, disabled: starting },
								{ id: "figma", label: t("Import Figma file"), icon: PenToolIcon, onClick: importFigmaFile, disabled: starting },
								{ id: "screenshot", label: t("Recreate a screenshot"), icon: ScanIcon, onClick: recreateScreenshot, disabled: starting },
								{ id: "open", label: t("Open project…"), icon: FolderOpenIcon, onClick: openExisting, disabled: false },
							].map((action) => (
								<button
									key={action.id}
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
								{t("Recent chats")}
							</h2>
							{history.length === 0 && <p className="px-3 text-[13px] text-muted-foreground">{t("Your conversations appear here.")}</p>}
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
							render={<section aria-label={t("Files")} />}
							className="min-h-0 min-w-0 flex-1 gap-0"
						>
							<div className="flex items-center justify-between gap-3">
								<TabsList>
									<TabsTrigger value="projects" className="h-7 px-3.5">
										{t("Projects")}
									</TabsTrigger>
									<TabsTrigger value="systems" className="h-7 px-3.5">
										{t("Design systems")}
									</TabsTrigger>
								</TabsList>
								<button type="button" onClick={create} className={cn(pill, "h-9 border px-3.5 text-[13px] font-medium hover:bg-muted")}>
									<PlusIcon />
									{t("New project")}
								</button>
							</div>
							<TabsContent value="projects" className="-mx-1 mt-4 min-h-0 flex-1 overflow-y-auto px-1 pt-1 pb-10 [scrollbar-width:none]">
								{projects.length === 0 && (
									<Empty className="border border-dashed">
										<EmptyHeader>
											<EmptyMedia variant="icon">
												<Logo />
											</EmptyMedia>
											<EmptyTitle>{t("No projects yet")}</EmptyTitle>
											<EmptyDescription>{t("Describe a design above, or create an empty project.")}</EmptyDescription>
										</EmptyHeader>
										<EmptyContent>
											<Button variant="outline" onClick={create}>
												{t("New project")}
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
														<p className="px-1 text-[12px] text-muted-foreground">{t("Edited {time}", { time: edited })}</p>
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
															{t("Edit")}
														</ContextMenuItem>
														<ContextMenuItem onClick={() => changeIcon(project)}>
															<ImageIcon />
															{t("Change icon…")}
														</ContextMenuItem>
														{project.icon && (
															<ContextMenuItem
																onClick={() => run(() => api.setProjectIcon(project.id, null), t("Could not remove the icon"))}
															>
																<ImageOffIcon />
																{t("Remove icon")}
															</ContextMenuItem>
														)}
														<ContextMenuItem onClick={() => api.revealProject(project.id)}>
															<FolderSearchIcon />
															{t("Show in Finder")}
														</ContextMenuItem>
														<ContextMenuSeparator />
														<ContextMenuItem variant="destructive" onClick={() => setEdit({ kind: "delete", project })}>
															<Trash2Icon />
															{t("Delete")}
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
											<EmptyTitle>{t("No saved design systems")}</EmptyTitle>
											<EmptyDescription>
												{t(
													"Open a project, generate its design system in the Design system tab, then save it to the library to reuse it anywhere.",
												)}
											</EmptyDescription>
										</EmptyHeader>
									</Empty>
								)}
								{systems.length > 0 && (
									<div className="grid grid-cols-1 gap-x-5 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
										{systems.map((item) => {
											const colors = Object.keys(item.tokens).filter((name) => name.startsWith("--color-")).length;
											return (
												<button key={item.id} type="button" className={card} onClick={() => openPreview(item)}>
													<div className={thumbnail}>
														<DesignSystemPreview system={item} className="aspect-16/10" />
													</div>
													<h3 className="mt-3 truncate px-1 text-[14px] font-medium">{item.name}</h3>
													<p className="px-1 text-[12px] text-muted-foreground">
														{item.builtin && `${t("Built-in")} · `}
														{t("{colors} colors · {components} components", { colors, components: item.components.length })}
													</p>
												</button>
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
							<DialogTitle>{shown?.kind === "edit" ? t("Edit project") : t("New project")}</DialogTitle>
						</DialogHeader>
						<Field>
							<FieldLabel htmlFor="project-name">{t("Name")}</FieldLabel>
							<Input
								id="project-name"
								name="name"
								required
								autoFocus
								placeholder={t("Acme website")}
								defaultValue={shown?.kind === "edit" ? shown.project.name : ""}
							/>
						</Field>
						{(shown?.kind === "create" || shown?.kind === "edit") && (
							<Field>
								<FieldLabel>{t("Location")}</FieldLabel>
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
												title: t("Choose where to save the project"),
											});
											if (location) setEdit({ ...shown, location });
										}}
									>
										{t("Change…")}
									</Button>
								</div>
							</Field>
						)}
						<DialogFooter>
							<Button type="submit" disabled={saving}>
								{saving && <Spinner />}
								{shown?.kind === "edit" ? t("Save") : t("Create")}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>

			<AlertDialog open={edit?.kind === "delete"} onOpenChange={(open) => !open && setEdit(null)}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>{t("Delete {name}?", { name: shown?.kind === "delete" ? shown.project.name : "" })}</AlertDialogTitle>
						<AlertDialogDescription>{t("The project file moves to the Trash, so you can still restore it from there.")}</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>{t("Cancel")}</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							disabled={saving}
							onClick={() =>
								shown?.kind === "delete" &&
								run(async () => {
									await api.deleteProject(shown.project.id);
									closeTab(shown.project.id);
								}, t("Could not delete the project"))
							}
						>
							{saving && <Spinner />}
							{t("Delete")}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
			<Dialog open={previewing !== null} onOpenChange={(open) => !open && setPreviewing(null)}>
				<DialogContent className="flex h-[85vh] flex-col gap-4 sm:max-w-5xl">
					{previewed && (
						<>
							<DialogHeader>
								<DialogTitle>{previewed.name}</DialogTitle>
								<DialogDescription>
									{previewed.builtin && `${t("Built-in")} · `}
									{t("{colors} colors · {components} components", {
										colors: Object.keys(previewed.tokens).filter((name) => name.startsWith("--color-")).length,
										components: previewed.components.length,
									})}
								</DialogDescription>
							</DialogHeader>
							<SystemFrame html={previews[previewed.id]} />
							<DialogFooter>
								{!previewed.builtin && (
									<Button
										variant="ghost"
										className="mr-auto text-destructive hover:text-destructive"
										onClick={() =>
											api
												.deleteDesignSystem(previewed.id)
												.then(() => {
													setSystems((current) => current.filter((other) => other.id !== previewed.id));
													setPreviewing(null);
												})
												.catch((error) => toast.add({ title: t("Could not delete"), description: errorMessage(error), type: "error" }))
										}
									>
										<Trash2Icon />
										{t("Delete")}
									</Button>
								)}
								{projects.some((project) => project.id === previewed.project) && (
									<Button
										variant="outline"
										onClick={() => {
											const source = projects.find((project) => project.id === previewed.project);
											setPreviewing(null);
											if (source) openProject(source);
										}}
									>
										<FolderOpenIcon />
										{t("Open {name}", { name: projects.find((project) => project.id === previewed.project)?.name ?? "" })}
									</Button>
								)}
								<Button
									disabled={starting}
									onClick={() =>
										start(previewed.name, (project) => api.applyDesignSystem(project.id, previewed.id)).then(() => setPreviewing(null))
									}
								>
									{starting ? <Spinner /> : <PlusIcon />}
									{t("New project with it")}
								</Button>
							</DialogFooter>
						</>
					)}
				</DialogContent>
			</Dialog>

			<Dialog open={examplesOpen} onOpenChange={setExamplesOpen}>
				<DialogContent className="sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>{t("Example prompts")}</DialogTitle>
						<DialogDescription>{t("Pick one to fill the prompt, then edit it before sending.")}</DialogDescription>
					</DialogHeader>
					<div className="flex flex-wrap gap-1.5">
						{kinds.map((item) => (
							<button
								key={item.id}
								type="button"
								aria-pressed={exampleKind === item.id}
								onClick={() => setExampleKind(item.id)}
								className={cn(
									pill,
									"h-8 border px-3 text-[13px]",
									exampleKind === item.id ? "border-transparent bg-bubble text-foreground" : "hover:bg-muted [&_svg]:text-muted-foreground",
								)}
							>
								<item.icon filled={exampleKind === item.id} />
								{item.label}
							</button>
						))}
					</div>
					<div className="flex flex-col gap-2">
						{kinds
							.find((item) => item.id === exampleKind)
							?.examples.map((example) => (
								<button
									key={example}
									type="button"
									onClick={() => {
										setKind(exampleKind);
										setExamplesOpen(false);
										prompt.editor?.chain().setContent(example).focus("end").run();
									}}
									className="rounded-xl border px-3.5 py-3 text-left text-sm transition-colors duration-150 ease-out outline-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
								>
									{example}
								</button>
							))}
					</div>
				</DialogContent>
			</Dialog>
			<BrandDialog open={brandOpen} action={t("Use for new project")} onClose={() => setBrandOpen(false)} onUse={setBrand} />
		</div>
	);
}

function SystemFrame({ html }: { html: string | undefined }) {
	const box = useRef<HTMLDivElement>(null);
	const [scale, setScale] = useState(0);

	useEffect(() => {
		const element = box.current;
		if (!element) return;
		const observer = new ResizeObserver(() => setScale(element.clientWidth / 1440));
		observer.observe(element);
		return () => observer.disconnect();
	}, []);

	return (
		<div ref={box} className="relative min-h-0 flex-1 overflow-hidden rounded-lg border bg-white">
			{!html && <Spinner className="absolute inset-0 m-auto" />}
			{html && scale > 0 && (
				<iframe
					title={t("Design system preview")}
					srcDoc={html}
					className="absolute top-0 left-0 origin-top-left"
					style={{ width: 1440, height: `${100 / scale}%`, transform: `scale(${scale})` }}
				/>
			)}
		</div>
	);
}
