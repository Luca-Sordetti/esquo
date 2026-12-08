import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
	AccessibilityIcon,
	CopyPlusIcon,
	FlipHorizontal2Icon,
	FlipVertical2Icon,
	HistoryIcon,
	LanguagesIcon,
	QrCodeIcon,
	RefreshCwIcon,
	RotateCwIcon,
	RulerIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type Chip, importCodebase, isRunning } from "@/agent/chat";
import { mainPrompt } from "@/agent/prompt";
import { checkAccessibility, checkConsistency } from "@/canvas/accessibility";
import {
	copySelection,
	copySvg,
	deleteSelection,
	darkTheme,
	designStates,
	exportCode,
	exportPdf,
	exportSelection,
	importFigma,
	pickFigmaFile,
	previewScreen,
	shareScreens,
	tidyUp,
	matchingLayers,
	selectMatching,
	transformable,
	transformSelection,
} from "@/canvas/actions";
import { useBrandDialog } from "@/canvas/brand";
import { canvasCommands, type Vision, visions } from "@/canvas/canvas";
import { layerCommands } from "@/canvas/commands";
import { toggleComments } from "@/canvas/comments";
import { gridShown, toggleLayoutGrid } from "@/canvas/grid";
import { croppable, startCrop } from "@/canvas/crop";
import { editImage, IMAGE_ASPECTS, imageTarget, vectorizeImage } from "@/canvas/image-actions";
import { isFixed } from "@/canvas/frame";
import { useBrowser } from "@/canvas/import-url";
import { viewOnPhone } from "@/canvas/phone";
import { exportStoreShots, refreshStoreShots, storeShots } from "@/canvas/store-shots";
import {
	BookOpenIcon,
	ConnectIcon,
	CopyIcon,
	DownloadIcon,
	EyeIcon,
	FileIcon,
	FolderCodeIcon,
	FrameIcon,
	GlobeIcon,
	HomeIcon,
	LayoutGridIcon,
	LinkIcon,
	MessageSquarePlusIcon,
	MoonIcon,
	PaletteIcon,
	PenToolIcon,
	PlayIcon,
	PlusIcon,
	Redo2Icon,
	SearchIcon,
	SettingsIcon,
	ShareIcon,
	SidebarIcon,
	SmartphoneIcon,
	SparklesIcon,
	SunIcon,
	Trash2Icon,
	Undo2Icon,
	MousePointerClickIcon,
	ImageIcon,
} from "@/components/icons";
import { ProjectIcon } from "@/components/project-icon";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { toast } from "@/components/ui/toast";
import { useRetained } from "@/hooks/use-retained";
import { api, type Checkpoint, errorMessage, type Skill } from "@/lib/api";
import { t } from "@/lib/i18n";
import { pageOf, useStore } from "@/lib/store";
import { setTheme, useTheme } from "@/lib/theme";
import { designPanes } from "@/pages/design";

type Command = { id: string; group: string; label: string; hint?: string; icon?: React.ReactNode; shortcut?: string; keep?: boolean; run: () => unknown };

export function CommandPalette() {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [highlight, setHighlight] = useState(0);
	const [skills, setSkills] = useState<Skill[]>([]);
	const [versions, setVersions] = useState<{ root: string; list: Checkpoint[] } | null>(null);
	const restore = useRef(true);
	const list = useRef<HTMLDivElement>(null);
	const state = useStore((current) => (open ? current : null));
	const theme = useTheme();
	const dark = theme === "dark" || (theme === "system" && document.documentElement.classList.contains("dark"));

	useEffect(() => {
		const listener = (event: KeyboardEvent) => {
			if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== "k") return;
			event.preventDefault();
			if (open) return setOpen(false);
			restore.current = true;
			setQuery("");
			setHighlight(0);
			setVersions(null);
			setOpen(true);
		};
		window.addEventListener("keydown", listener);
		return () => window.removeEventListener("keydown", listener);
	}, [open]);

	useEffect(() => {
		if (!open) return;
		api.listSkills()
			.then((items) => setSkills(items.filter((item) => item.enabled)))
			.catch(() => setSkills([]));
	}, [open]);

	useEffect(() => {
		list.current?.querySelector("[data-highlighted]")?.scrollIntoView({ block: "nearest" });
	}, [highlight, query]);

	const commands: Command[] = [];
	const add = (when: unknown, command: Omit<Command, "id">) => {
		if (when) commands.push({ ...command, id: `${command.group}:${command.label}` });
	};

	if (state && versions) {
		for (const version of versions.list)
			commands.push({
				id: version.id,
				group: t("Version history"),
				label: t("Before “{label}”", { label: version.label }),
				hint: new Date(version.created * 1000).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" }),
				icon: <HistoryIcon />,
				run: () => canvasCommands.current?.compare({ root: versions.root, version }),
			});
	} else if (state) {
		const { project, snapshot, selection } = state;
		const canvas = canvasCommands.current;
		const panes = designPanes.current;
		if (project) {
			const page = snapshot.pages.some((item) => item.id === state.page) ? (state.page as string) : snapshot.pages[0].id;
			const roots = snapshot.roots.filter((id) => pageOf(snapshot, id) === page);
			const count = selection.length;
			const picked = selection.filter((id) => roots.includes(id));
			const versionRoot = count === 1 && picked.length === 1 ? picked[0] : null;
			const slides = roots.filter((id) => snapshot.nodes.get(id)?.kind === "slide");
			const pdfTargets = picked.length > 0 ? picked : slides;
			const filmable = picked.filter((id) => isFixed(snapshot.nodes.get(id)));
			const translatable = picked.filter((id) => snapshot.nodes.get(id)?.kind !== "component");
			const tidyTargets = picked.length > 1 ? picked : roots;
			const store = storeShots(snapshot);
			const running = isRunning(state.chat);
			const selected = t("Selection");

			add(count === 1, { group: selected, label: t("Copy as PNG"), hint: "2x", icon: <CopyIcon />, run: copySelection });
			add(count === 1, { group: selected, label: t("Copy as SVG"), hint: t("Paste in Figma"), icon: <CopyIcon />, run: copySvg });
			for (const [format, name] of [
				["react", "React"],
				["vue", "Vue"],
				["html", "HTML"],
			] as const) {
				add(versionRoot, {
					group: selected,
					label: t("Copy as {format} code", { format: name }),
					icon: <CopyIcon />,
					run: () => versionRoot && exportCode(versionRoot, format, false),
				});
				add(versionRoot, {
					group: selected,
					label: t("Export {format} code to folder…", { format: name }),
					icon: <DownloadIcon />,
					run: () => versionRoot && exportCode(versionRoot, format, true),
				});
			}
			add(count > 0, { group: selected, label: t("Export as PNG"), hint: "2x", icon: <DownloadIcon />, run: () => exportSelection("png") });
			add(count > 0, { group: selected, label: t("Export as JPG"), hint: "2x", icon: <DownloadIcon />, run: () => exportSelection("jpeg") });
			add(count > 0, { group: selected, label: t("Export as SVG"), icon: <DownloadIcon />, run: () => exportSelection("svg") });
			add(pdfTargets.length > 0, {
				group: count > 0 ? selected : t("Project"),
				label: pdfTargets === slides ? t("Export slides as PDF") : t("Export as PDF"),
				icon: <DownloadIcon />,
				run: () => exportPdf(pdfTargets),
			});
			add(canvas && filmable.length > 0 && filmable.length === count, {
				group: selected,
				label: t("Export as video…"),
				icon: <DownloadIcon />,
				run: () => canvas?.film(filmable),
			});
			add(count > 0 && store.frames.length > 0, {
				group: selected,
				label: t("Export store screenshots…"),
				icon: <DownloadIcon />,
				run: exportStoreShots,
			});
			add(versionRoot, {
				group: selected,
				label: t("Check accessibility"),
				icon: <AccessibilityIcon />,
				run: () => versionRoot && checkAccessibility(versionRoot),
			});
			add(versionRoot, { group: selected, label: t("Check consistency"), icon: <RulerIcon />, run: () => versionRoot && checkConsistency(versionRoot) });
			add(versionRoot && !running, {
				group: selected,
				label: t("Design states"),
				icon: <CopyPlusIcon />,
				run: () => versionRoot && designStates(versionRoot),
			});
			add(canvas && !running && filmable.length > 0 && filmable.length === count, {
				group: selected,
				label: t("Store screenshots…"),
				icon: <SmartphoneIcon />,
				run: () => canvas?.market(filmable),
			});
			add(count > 0 && store.sources.length > 0, {
				group: selected,
				label: t("Refresh store screenshots"),
				icon: <RefreshCwIcon />,
				run: refreshStoreShots,
			});
			add(canvas && !running && translatable.length > 0 && translatable.length === count, {
				group: selected,
				label: t("Translate…"),
				icon: <LanguagesIcon />,
				run: () => canvas?.translate(translatable),
			});
			add(canvas && versionRoot, {
				group: selected,
				label: t("Version history…"),
				icon: <HistoryIcon />,
				keep: true,
				run: () =>
					versionRoot &&
					api
						.frameVersions(project.id, versionRoot)
						.then((list) => {
							if (list.length === 0) return toast.add({ title: t("No earlier versions") });
							setVersions({ root: versionRoot, list });
							setQuery("");
							setHighlight(0);
						})
						.catch((error) => toast.add({ title: t("Could not load the versions"), description: errorMessage(error), type: "error" })),
			});
			const image = imageTarget();
			add(croppable(), { group: selected, label: t("Crop image"), icon: <ImageIcon />, shortcut: "↵", run: startCrop });
			add(image, { group: selected, label: t("Remove image background"), icon: <SparklesIcon />, run: () => editImage("remove-background") });
			add(image, { group: selected, label: t("Image variations…"), icon: <SparklesIcon />, run: () => editImage("variations") });
			add(image, { group: selected, label: t("Vectorize image"), icon: <SparklesIcon />, run: vectorizeImage });
			for (const aspect of IMAGE_ASPECTS)
				add(image, {
					group: selected,
					label: t("Extend image to {aspect}", { aspect }),
					icon: <SparklesIcon />,
					run: () => editImage("extend", aspect),
				});
			const fillTarget = count === 1 && !state.part ? snapshot.nodes.get(selection[0]) : undefined;
			const shaded = Boolean(fillTarget?.attrs["data-shader"]);
			add(fillTarget && !["instance", "svg", "img"].includes(fillTarget.tag), {
				group: selected,
				label: shaded ? t("Remove shader") : t("Add shader fill"),
				icon: <SparklesIcon />,
				run: () =>
					fillTarget &&
					api
						.applyOps(project.id, [
							{
								op: "update",
								id: fillTarget.id,
								attrs: shaded ? { "data-shader": null, "data-shader-props": null } : { "data-shader": "mesh-gradient" },
							},
						])
						.catch((error) => toast.add({ title: t("Could not add the shader"), description: errorMessage(error), type: "error" })),
			});
			const transforms = transformable();
			add(transforms, {
				group: selected,
				label: t("Flip horizontal"),
				icon: <FlipHorizontal2Icon />,
				shortcut: "⇧H",
				run: () => transformSelection("flip-x"),
			});
			add(transforms, {
				group: selected,
				label: t("Flip vertical"),
				icon: <FlipVertical2Icon />,
				shortcut: "⇧V",
				run: () => transformSelection("flip-y"),
			});
			add(transforms, {
				group: selected,
				label: t("Rotate 90°"),
				icon: <RotateCwIcon />,
				shortcut: "⇧R",
				run: () => transformSelection("rotate"),
			});
			add(matchingLayers().length > 1, {
				group: selected,
				label: t("Select matching layers"),
				icon: <MousePointerClickIcon />,
				shortcut: "⌥⌘A",
				run: selectMatching,
			});
			for (const item of layerCommands.flat())
				if (!["copy", "cut", "paste"].includes(item.id))
					add(item.enabled(), { group: selected, label: item.label, shortcut: item.shortcut, run: item.run });
			add(count > 0, { group: selected, label: t("Delete"), icon: <Trash2Icon />, shortcut: "⌫", run: deleteSelection });

			add(true, { group: t("Project"), label: t("Preview in browser"), icon: <PlayIcon />, run: previewScreen });
			add(true, { group: t("Project"), label: t("View on phone"), icon: <QrCodeIcon />, run: viewOnPhone });
			add(true, { group: t("Project"), label: t("Publish and copy share link"), icon: <ShareIcon />, run: shareScreens });
			add(tidyTargets.length > 1, {
				group: t("Project"),
				label: tidyTargets === roots ? t("Tidy up page") : t("Tidy up selection"),
				icon: <LayoutGridIcon />,
				run: () => tidyUp(tidyTargets),
			});
			const hasDark = Object.keys(snapshot.darkTokens).some((name) => name.startsWith("--color-"));
			add(!running, {
				group: t("Project"),
				label: hasDark ? t("Update dark theme") : t("Create dark theme"),
				icon: <MoonIcon />,
				run: () => darkTheme(hasDark),
			});
			add(true, { group: t("Project"), label: t("Undo"), icon: <Undo2Icon />, shortcut: "⌘Z", run: () => api.undo(project.id, false) });
			add(true, { group: t("Project"), label: t("Redo"), icon: <Redo2Icon />, shortcut: "⇧⌘Z", run: () => api.undo(project.id, true) });
			add(!running, {
				group: t("Project"),
				label: t("Import from codebase…"),
				icon: <FolderCodeIcon />,
				run: async () => {
					const folder = await openDialog({ directory: true, title: t("Choose the project folder to import") });
					if (typeof folder === "string") importCodebase(folder);
				},
			});
			add(true, {
				group: t("Project"),
				label: t("Import Figma file…"),
				icon: <PenToolIcon />,
				run: async () => {
					const path = await pickFigmaFile();
					if (path) importFigma(project.id, path);
				},
			});
			add(true, { group: t("Project"), label: t("Import from URL…"), icon: <GlobeIcon />, run: () => useBrowser.setState({ open: true }) });
			add(true, { group: t("Project"), label: t("Import brand kit…"), icon: <PaletteIcon />, run: () => useBrandDialog.setState({ open: true }) });

			add(panes, { group: t("View"), label: t("Toggle agent panel"), icon: <SidebarIcon side="left" />, run: () => panes?.setChat((shown) => !shown) });
			add(panes, {
				group: t("View"),
				label: t("Toggle project panel"),
				icon: <SidebarIcon side="right" />,
				run: () => panes?.setPanel((shown) => !shown),
			});
			add(true, { group: t("View"), label: t("Toggle comments"), icon: <MessageSquarePlusIcon />, shortcut: "C", run: () => toggleComments() });
			const gridTargets = picked.length > 0 ? picked : roots;
			add(gridTargets.length > 0, {
				group: t("View"),
				label: gridShown(gridTargets) ? t("Hide layout grid") : t("Show layout grid"),
				icon: <LayoutGridIcon />,
				shortcut: "⌃G",
				run: () => toggleLayoutGrid(),
			});
			add(canvas, { group: t("View"), label: t("Toggle prototype links"), icon: <LinkIcon />, run: () => canvas?.toggleFlows() });
			for (const key of Object.keys(visions) as Vision[])
				add(canvas, {
					group: t("View"),
					label: key === "none" ? t("Normal vision") : t("Simulate {vision}", { vision: visions[key].label.toLowerCase() }),
					icon: <EyeIcon />,
					run: () => canvas?.changeVision(key),
				});
		}

		add(project, { group: t("App"), label: t("Home"), icon: <HomeIcon />, run: state.closeProject });
		add(true, {
			group: t("App"),
			label: t("New project"),
			icon: <PlusIcon />,
			run: () => {
				restore.current = false;
				state.closeProject();
				requestAnimationFrame(() => mainPrompt.editor?.commands.focus("end"));
			},
		});
		add(true, { group: t("App"), label: t("Settings"), icon: <SettingsIcon />, shortcut: "⌘,", run: () => state.openSettings("general") });
		add(true, { group: t("App"), label: t("Manage skills"), icon: <BookOpenIcon />, run: () => state.openSettings("skills") });
		add(true, { group: t("App"), label: t("Taste"), hint: t("Learn design"), icon: <SparklesIcon />, run: () => state.openSettings("learn") });
		add(true, { group: t("App"), label: t("Agent providers"), icon: <SettingsIcon />, run: () => state.openSettings("providers") });
		add(true, { group: t("App"), label: t("Connect agents"), icon: <ConnectIcon />, run: () => state.openSettings("connect") });
		add(true, {
			group: t("App"),
			label: dark ? t("Switch to light theme") : t("Switch to dark theme"),
			icon: dark ? <SunIcon /> : <MoonIcon />,
			run: () => setTheme(dark ? "light" : "dark"),
		});

		for (const skill of skills)
			add(true, {
				group: t("Skills"),
				label: `/${skill.name}`,
				hint: skill.description,
				icon: <BookOpenIcon />,
				run: () => {
					restore.current = false;
					panes?.setChat(true);
					requestAnimationFrame(() =>
						mainPrompt.editor
							?.chain()
							.focus("end")
							.insertContent([
								{ type: "chip", attrs: { chip: { kind: "skill", name: skill.name } satisfies Chip } },
								{ type: "text", text: " " },
							])
							.run(),
					);
				},
			});

		if (project) {
			for (const item of snapshot.pages)
				commands.push({ id: `page:${item.id}`, group: t("Pages"), label: item.name, icon: <FileIcon />, run: () => state.setPage(item.id) });
			for (const id of snapshot.roots) {
				const node = snapshot.nodes.get(id);
				commands.push({
					id: `frame:${id}`,
					group: t("Frames"),
					label: node?.name || id,
					hint: snapshot.pages.find((item) => item.id === pageOf(snapshot, id))?.name,
					icon: <FrameIcon />,
					run: () => state.revealNode(id),
				});
			}
		}

		const others = state.projects.filter((item) => item.id !== project?.id && !state.tabs.some((tab) => tab.id === item.id));
		for (const item of [...state.tabs.filter((tab) => tab.id !== project?.id), ...others])
			commands.push({
				id: `project:${item.id}`,
				group: state.tabs.includes(item) ? t("Open projects") : t("Projects"),
				label: item.name,
				icon: <ProjectIcon project={item} className="size-4 rounded-[4px] text-[0.55rem] font-semibold ring-1 ring-black/5 dark:ring-white/10" />,
				run: () => state.openProject(item),
			});
	}

	const shown = useRetained(state ? commands : null) ?? [];
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	const matches = shown.filter((item) => words.every((word) => `${item.label} ${item.group} ${item.hint ?? ""}`.toLowerCase().includes(word)));

	function run(command: Command) {
		if (!command.keep) setOpen(false);
		command.run();
	}

	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogContent showCloseButton={false} finalFocus={() => restore.current} className="gap-0 overflow-hidden p-0 sm:max-w-xl">
				<DialogTitle className="sr-only">{t("Command palette")}</DialogTitle>
				<div className="flex items-center gap-2 border-b px-3">
					<SearchIcon className="size-4 shrink-0 text-muted-foreground" />
					<Input
						value={query}
						placeholder={versions ? t("Search versions…") : t("Search actions, frames, skills and projects…")}
						role="combobox"
						aria-expanded
						aria-controls="command-list"
						aria-activedescendant={matches[highlight] ? `command-${highlight}` : undefined}
						className="h-11 border-0 bg-transparent px-0 focus-visible:ring-0 dark:bg-transparent"
						onChange={(event) => {
							setQuery(event.target.value);
							setHighlight(0);
						}}
						onKeyDown={(event) => {
							if (event.key === "ArrowDown" || event.key === "ArrowUp") {
								event.preventDefault();
								if (matches.length > 0)
									setHighlight((index) => (index + (event.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length);
								return;
							}
							if (event.key !== "Enter" || event.nativeEvent.isComposing || !matches[highlight]) return;
							event.preventDefault();
							run(matches[highlight]);
						}}
					/>
				</div>
				<div ref={list} id="command-list" role="listbox" className="h-96 overflow-y-auto p-1.5">
					{matches.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">{t("No results")}</p>}
					{matches.map((item, index) => (
						<div key={item.id}>
							{item.group !== matches[index - 1]?.group && (
								<div className="px-2.5 pt-2.5 pb-1 text-xs font-medium text-muted-foreground">{item.group}</div>
							)}
							<div
								id={`command-${index}`}
								role="option"
								aria-selected={index === highlight}
								data-highlighted={index === highlight || undefined}
								onPointerMove={() => index !== highlight && setHighlight(index)}
								onClick={() => run(item)}
								className="flex h-9 cursor-default items-center gap-2.5 rounded-lg px-2.5 text-sm data-highlighted:bg-muted [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"
							>
								{item.icon}
								<span className="min-w-0 truncate">{item.label}</span>
								<span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{item.hint}</span>
								{item.shortcut && <Kbd>{item.shortcut}</Kbd>}
							</div>
						</div>
					))}
				</div>
			</DialogContent>
		</Dialog>
	);
}
