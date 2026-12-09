import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { GlobeIcon, PaletteIcon, PenToolIcon, UnlinkIcon, UsersIcon } from "@/components/icons";
import { LogOutIcon } from "lucide-react";
import { CopyIcon, LinkIcon, SidebarIcon, PlayIcon, Redo2Icon, ShareIcon, SmartphoneIcon, Undo2Icon } from "@/components/icons";
import { PhoneDialog, viewOnPhone } from "@/canvas/phone";
import { ProjectBrandDialog, useBrandDialog } from "@/canvas/brand";
import { AgentPanel } from "@/agent/agent-panel";
import { Rail } from "@/components/rail";
import { cn } from "@/lib/utils";
import { isRunning } from "@/agent/chat";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { type Dispatch, type SetStateAction, useEffect, useState } from "react";
import { SignalDialog } from "@/components/signal-dialog";
import { TitleBar, TitleBarButton } from "@/components/title-bar";
import { Button } from "@/components/ui/button";
import { listen } from "@tauri-apps/api/event";
import { Canvas } from "@/canvas/canvas";
import { setTool, toolForKey, useTool } from "@/canvas/tools";
import { copyElements, runShortcut } from "@/canvas/commands";
import {
	copyFrames,
	deleteSelection,
	importFigma,
	pasteClipboard,
	pickFigmaFile,
	previewScreen,
	shareScreens,
	transformable,
	transformSelection,
} from "@/canvas/actions";
import { toggleComments, useComments } from "@/canvas/comments";
import { ImportBrowser, useBrowser, useUrlImports } from "@/canvas/import-url";
import { api, errorMessage, type CollabState, type ProjectMeta, type ShareState } from "@/lib/api";
import { PeerAvatars, useCollab } from "@/canvas/collab";
import { useStore } from "@/lib/store";
import { croppable, endCrop, startCrop, useCrop } from "@/canvas/crop";
import { FloatingInspector, SidePanel } from "@/panels/side-panel";
import { linkFolder, useLinkWatch } from "@/canvas/link";
import { t } from "@/lib/i18n";

const collabLabels: Record<CollabState["status"], string> = {
	connecting: t("Connecting…"),
	online: t("Live with collaborators"),
	offline: t("Offline, edits sync when back online"),
	removed: t("Collaboration ended"),
};

function ShareMenu({ project }: { project: ProjectMeta }) {
	const [share, setShare] = useState<ShareState | null>(null);
	const [busy, setBusy] = useState(false);
	const [collab, setCollab] = useState<CollabState | null>(null);
	const status = useCollab((state) => state.status[project.id]);

	useEffect(() => {
		api.collabState(project.id)
			.then(setCollab)
			.catch(() => setCollab(null));
	}, [project.id, status]);

	useEffect(() => {
		api.shareState(project.id)
			.then(setShare)
			.catch(() => setShare(null));
		const synced = listen<{ project: string; error: string | null }>("share-synced", ({ payload }) => {
			if (payload.project === project.id && payload.error)
				toast.add({ title: t("Could not update the shared link"), description: payload.error, type: "error" });
		});
		return () => {
			synced.then((stop) => stop());
		};
	}, [project.id]);

	async function publish() {
		setBusy(true);
		const url = await shareScreens();
		if (url) setShare((current) => ({ url, live: current?.live ?? false }));
		setBusy(false);
	}

	async function setLive(live: boolean) {
		if (!share) return;
		setShare({ ...share, live });
		await api.setShareLive(project.id, live).catch((error) => {
			setShare({ ...share, live: !live });
			toast.add({ title: t("Could not change live updates"), description: errorMessage(error), type: "error" });
		});
	}

	async function invite() {
		setBusy(true);
		try {
			const state = await api.startCollab(project.id);
			setCollab(state);
			if (state) {
				await writeText(state.link);
				toast.add({ title: t("Invite link copied"), description: t("Collaborators open it to join this project in Esquo."), type: "success" });
			}
		} catch (error) {
			toast.add({ title: t("Could not start collaborating"), description: errorMessage(error), type: "error" });
		}
		setBusy(false);
	}

	async function leave() {
		setBusy(true);
		try {
			await api.leaveCollab(project.id);
			setCollab(null);
			useCollab.setState((state) => ({ peers: { ...state.peers, [project.id]: {} } }));
		} catch (error) {
			toast.add({ title: t("Could not stop collaborating"), description: errorMessage(error), type: "error" });
		}
		setBusy(false);
	}

	async function unpublish() {
		setBusy(true);
		try {
			await api.unpublishShare(project.id);
			setShare(null);
			toast.add({ title: t("The link no longer works"), type: "success" });
		} catch (error) {
			toast.add({ title: t("Could not stop sharing"), description: errorMessage(error), type: "error" });
		}
		setBusy(false);
	}

	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={
					<Button
						variant="ghost"
						size="icon"
						aria-label={t("Share")}
						className="text-muted-foreground [&_svg:not([class*='size-'])]:size-4.5 data-popup-open:bg-muted data-popup-open:text-foreground"
						disabled={busy}
					/>
				}
			>
				{busy ? <Spinner /> : <ShareIcon />}
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-64">
				<DropdownMenuItem onClick={publish}>
					<LinkIcon />
					<div className="flex flex-col">
						<span>{share ? t("Update and copy link") : t("Publish and copy link")}</span>
						<span className="text-xs text-muted-foreground">{t("Anyone with the link can view every screen")}</span>
					</div>
				</DropdownMenuItem>
				<DropdownMenuSeparator />
				{collab ? (
					<>
						<DropdownMenuItem
							onClick={() =>
								writeText(collab.link).then(() =>
									toast.add({
										title: t("Invite link copied"),
										description: t("Collaborators open it to join this project in Esquo."),
										type: "success",
									}),
								)
							}
						>
							<UsersIcon />
							<div className="flex flex-col">
								<span>{t("Copy invite link")}</span>
								<span className="text-xs text-muted-foreground">{collabLabels[status ?? collab.status]}</span>
							</div>
						</DropdownMenuItem>
						<DropdownMenuItem
							onClick={() =>
								writeText(collab.invite).then(() =>
									toast.add({
										title: t("Invite code copied"),
										description: t("Collaborators paste it in the Join button in the sidebar."),
										type: "success",
									}),
								)
							}
						>
							<CopyIcon />
							{t("Copy invite code")}
						</DropdownMenuItem>
						<DropdownMenuItem variant="destructive" onClick={leave}>
							<LogOutIcon />
							{collab.owner ? t("Stop collaborating") : t("Leave collaboration")}
						</DropdownMenuItem>
					</>
				) : (
					<DropdownMenuItem onClick={invite}>
						<UsersIcon />
						<div className="flex flex-col">
							<span>{t("Invite collaborators")}</span>
							<span className="text-xs text-muted-foreground">{t("Edit this project together in real time")}</span>
						</div>
					</DropdownMenuItem>
				)}
				{share && (
					<>
						<DropdownMenuSeparator />
						<DropdownMenuItem
							onClick={() => writeText(share.url).then(() => toast.add({ title: t("Link copied"), description: share.url, type: "success" }))}
						>
							<CopyIcon />
							{t("Copy link")}
						</DropdownMenuItem>
						<DropdownMenuCheckboxItem checked={share.live} onCheckedChange={setLive}>
							<div className="flex flex-col">
								<span>{t("Live updates")}</span>
								<span className="text-xs text-muted-foreground">{t("Updates the link after your edits, once agents finish")}</span>
							</div>
						</DropdownMenuCheckboxItem>
						<DropdownMenuSeparator />
						<DropdownMenuItem variant="destructive" onClick={unpublish}>
							<UnlinkIcon />
							{t("Stop sharing")}
						</DropdownMenuItem>
					</>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

function DesignTitleBar({
	project,
	chat,
	panel,
	onToggleChat,
	onTogglePanel,
}: {
	project: ProjectMeta;
	chat: boolean;
	panel: boolean;
	onToggleChat: () => void;
	onTogglePanel: () => void;
}) {
	const running = useStore((state) => isRunning(state.chat));

	return (
		<TitleBar
			leadingClassName={cn("transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none", chat ? "w-104" : "w-50")}
			projectMenu={
				<>
					<DropdownMenuItem disabled={running} onClick={linkFolder}>
						<LinkIcon />
						<div className="flex flex-col">
							<span>{t("Link codebase…")}</span>
							<span className="text-xs text-muted-foreground">
								{t("Import screens from code or write code from screens, and keep both in sync")}
							</span>
						</div>
					</DropdownMenuItem>
					<DropdownMenuItem
						onClick={async () => {
							const path = await pickFigmaFile();
							if (path) importFigma(project.id, path);
						}}
					>
						<PenToolIcon />
						<div className="flex flex-col">
							<span>{t("Import Figma file…")}</span>
							<span className="text-xs text-muted-foreground">{t("Add the pages and frames of a .fig file")}</span>
						</div>
					</DropdownMenuItem>
					<DropdownMenuItem onClick={() => useBrowser.setState({ open: true })}>
						<GlobeIcon />
						<div className="flex flex-col">
							<span>{t("Import from URL…")}</span>
							<span className="text-xs text-muted-foreground">{t("Turn a live web page into an editable screen")}</span>
						</div>
					</DropdownMenuItem>
					<DropdownMenuItem onClick={() => useBrandDialog.setState({ open: true })}>
						<PaletteIcon />
						<div className="flex flex-col">
							<span>{t("Import brand kit…")}</span>
							<span className="text-xs text-muted-foreground">{t("Colors, fonts and logo from a website or logo file")}</span>
						</div>
					</DropdownMenuItem>
				</>
			}
			actions={
				<>
					<TitleBarButton label={t("Preview in browser")} onClick={previewScreen}>
						<PlayIcon />
					</TitleBarButton>
					<TitleBarButton label={t("View on phone")} onClick={viewOnPhone}>
						<SmartphoneIcon />
					</TitleBarButton>
					<PeerAvatars projectId={project.id} />
					<ShareMenu project={project} />
					<TitleBarButton label={t("Toggle panel")} active={panel} onClick={onTogglePanel}>
						<SidebarIcon side="right" filled={panel} />
					</TitleBarButton>
				</>
			}
		>
			<TitleBarButton label={t("Toggle agent")} onClick={onToggleChat}>
				<SidebarIcon side="left" filled={chat} />
			</TitleBarButton>
			<TitleBarButton label={t("Undo (⌘Z)")} onClick={() => api.undo(project.id, false)}>
				<Undo2Icon />
			</TitleBarButton>
			<TitleBarButton label={t("Redo (⇧⌘Z)")} onClick={() => api.undo(project.id, true)}>
				<Redo2Icon />
			</TitleBarButton>
		</TitleBar>
	);
}

export const designPanes: { current: { setChat: Dispatch<SetStateAction<boolean>>; setPanel: Dispatch<SetStateAction<boolean>> } | null } = { current: null };

function stored(key: string) {
	try {
		return localStorage.getItem(key) !== "false";
	} catch {
		return true;
	}
}

export function DesignPage({ project }: { project: ProjectMeta }) {
	const [chat, setChat] = useState(() => stored("pane:chat"));
	const [panel, setPanel] = useState(() => stored("pane:panel"));
	const blank = useStore((state) => state.snapshot.roots.length === 0);
	const wide = chat && blank;
	useUrlImports();
	useLinkWatch(project.id);

	useEffect(() => {
		designPanes.current = { setChat, setPanel };
		return () => {
			designPanes.current = null;
		};
	}, []);

	useEffect(() => {
		try {
			localStorage.setItem("pane:chat", String(chat));
			localStorage.setItem("pane:panel", String(panel));
		} catch {}
	}, [chat, panel]);

	useEffect(() => {
		let fallback = 0;
		const listener = (event: KeyboardEvent) => {
			const origin = event.composedPath()[0];
			const typing = origin instanceof Element && origin.closest("input, textarea, [contenteditable], [role=dialog], [role=menu]");
			if (typing) return;
			if (event.key === "Delete" || event.key === "Backspace") {
				let focused = document.activeElement;
				while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
				const editing = focused?.closest("input, textarea, select, [contenteditable]");
				if (editing || event.metaKey || event.ctrlKey || event.altKey || useStore.getState().selection.length === 0) return;
				event.preventDefault();
				deleteSelection();
				return;
			}
			if ((event.key === "Escape" || event.key === "Enter") && useCrop.getState().target) return endCrop();
			if (event.key === "Enter" && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && croppable()) {
				event.preventDefault();
				return startCrop();
			}
			if (runShortcut(event)) return;
			if (event.key === "Escape" && useTool.getState().tool !== "move") return setTool("move");
			if (event.key === "Escape" && useComments.getState().active) return toggleComments(false);
			if (event.key === "Escape") return useStore.getState().select(null);
			const key = event.key.toLowerCase();
			const transform = ({ h: "flip-x", v: "flip-y", r: "rotate" } as const)[key as "h" | "v" | "r"];
			if (transform && event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey && transformable()) {
				event.preventDefault();
				return transformSelection(transform);
			}
			const plain = !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;
			const tool = plain ? toolForKey(key) : null;
			if (tool) return setTool(tool);
			if (key === "c" && !event.metaKey && !event.ctrlKey && !event.altKey) {
				setTool("move");
				return toggleComments();
			}
			if ((event.metaKey || event.ctrlKey) && key === "c" && (copyFrames() || copyElements())) return event.preventDefault();
			if ((event.metaKey || event.ctrlKey) && key === "v" && !event.shiftKey) {
				clearTimeout(fallback);
				fallback = window.setTimeout(() => pasteClipboard(null), 100);
				return;
			}
			if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z") return;
			event.preventDefault();
			api.undo(project.id, event.shiftKey);
		};
		const paste = (event: ClipboardEvent) => {
			const origin = event.composedPath()[0];
			const typing = origin instanceof Element && origin.closest("input, textarea, [contenteditable], [role=dialog], [role=menu]");
			if (typing) return;
			clearTimeout(fallback);
			event.preventDefault();
			pasteClipboard(event.clipboardData);
		};
		window.addEventListener("keydown", listener);
		window.addEventListener("paste", paste);
		return () => {
			clearTimeout(fallback);
			window.removeEventListener("keydown", listener);
			window.removeEventListener("paste", paste);
		};
	}, [project.id]);

	return (
		<div className="flex h-svh min-h-0 flex-col animate-in fade-in-0 duration-300">
			<DesignTitleBar project={project} chat={chat} panel={panel} onToggleChat={() => setChat(!chat)} onTogglePanel={() => setPanel(!panel)} />
			<div className="relative flex min-h-0 flex-1 overflow-hidden">
				<Rail onAgent={() => setChat(true)} />
				<section
					aria-label={t("Agent")}
					inert={!chat}
					className={cn(
						"flex shrink-0 justify-end overflow-hidden transition-[width,border-color] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
						wide && "w-full border-r border-transparent",
						chat && !wide && "w-90 border-r",
						!chat && "w-0 border-r border-transparent",
					)}
				>
					<div className="flex w-full min-w-90 shrink-0 flex-col">
						<div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col">
							<AgentPanel />
						</div>
					</div>
				</section>
				<main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
					<Canvas />
					<FloatingInspector />
				</main>
				<SidePanel open={panel && !wide} />
				<ImportBrowser projectId={project.id} />
			</div>
			<SignalDialog />
			<PhoneDialog />
			<ProjectBrandDialog projectId={project.id} />
		</div>
	);
}
