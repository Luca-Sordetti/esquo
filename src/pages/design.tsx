import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { FolderCodeIcon, PenToolIcon, UnlinkIcon } from "@/components/icons";
import { CopyIcon, LinkIcon, SidebarIcon, PlayIcon, Redo2Icon, ShareIcon, Undo2Icon } from "@/components/icons";
import { AgentPanel } from "@/agent/agent-panel";
import { Rail } from "@/components/rail";
import { cn } from "@/lib/utils";
import { importCodebase, isRunning } from "@/agent/chat";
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
import { useEffect, useState } from "react";
import { SignalDialog } from "@/components/signal-dialog";
import { TitleBar, TitleBarButton } from "@/components/title-bar";
import { Button } from "@/components/ui/button";
import { listen } from "@tauri-apps/api/event";
import { Canvas } from "@/canvas/canvas";
import { copyFrames, deleteSelection, importFigma, pasteClipboard, pickFigmaFile, previewScreen, shareScreens } from "@/canvas/actions";
import { toggleComments, useComments } from "@/canvas/comments";
import { api, errorMessage, type ProjectMeta, type ShareState } from "@/lib/api";
import { useStore } from "@/lib/store";
import { SidePanel } from "@/panels/side-panel";

function ShareMenu({ project }: { project: ProjectMeta }) {
	const [share, setShare] = useState<ShareState | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		api.shareState(project.id)
			.then(setShare)
			.catch(() => setShare(null));
		const synced = listen<{ project: string; error: string | null }>("share-synced", ({ payload }) => {
			if (payload.project === project.id && payload.error)
				toast.add({ title: "Could not update the shared link", description: payload.error, type: "error" });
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
			toast.add({ title: "Could not change live updates", description: errorMessage(error), type: "error" });
		});
	}

	async function unpublish() {
		setBusy(true);
		try {
			await api.unpublishShare(project.id);
			setShare(null);
			toast.add({ title: "The link no longer works", type: "success" });
		} catch (error) {
			toast.add({ title: "Could not stop sharing", description: errorMessage(error), type: "error" });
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
						aria-label="Share"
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
						<span>{share ? "Update and copy link" : "Publish and copy link"}</span>
						<span className="text-xs text-muted-foreground">Anyone with the link can view every screen</span>
					</div>
				</DropdownMenuItem>
				{share && (
					<>
						<DropdownMenuItem
							onClick={() => writeText(share.url).then(() => toast.add({ title: "Link copied", description: share.url, type: "success" }))}
						>
							<CopyIcon />
							Copy link
						</DropdownMenuItem>
						<DropdownMenuCheckboxItem checked={share.live} onCheckedChange={setLive}>
							<div className="flex flex-col">
								<span>Live updates</span>
								<span className="text-xs text-muted-foreground">Updates the link after your edits, once agents finish</span>
							</div>
						</DropdownMenuCheckboxItem>
						<DropdownMenuSeparator />
						<DropdownMenuItem variant="destructive" onClick={unpublish}>
							<UnlinkIcon />
							Stop sharing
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
					<DropdownMenuItem
						disabled={running}
						onClick={async () => {
							const folder = await openDialog({ directory: true, title: "Choose the project folder to import" });
							if (typeof folder === "string") importCodebase(folder);
						}}
					>
						<FolderCodeIcon />
						<div className="flex flex-col">
							<span>Import from codebase…</span>
							<span className="text-xs text-muted-foreground">Rebuild every page from its source code</span>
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
							<span>Import Figma file…</span>
							<span className="text-xs text-muted-foreground">Add the pages and frames of a .fig file</span>
						</div>
					</DropdownMenuItem>
				</>
			}
			actions={
				<>
					<TitleBarButton label="Preview in browser" onClick={previewScreen}>
						<PlayIcon />
					</TitleBarButton>
					<ShareMenu project={project} />
					<TitleBarButton label="Toggle panel" active={panel} onClick={onTogglePanel}>
						<SidebarIcon side="right" filled={panel} />
					</TitleBarButton>
				</>
			}
		>
			<TitleBarButton label="Toggle agent" onClick={onToggleChat}>
				<SidebarIcon side="left" filled={chat} />
			</TitleBarButton>
			<TitleBarButton label="Undo (⌘Z)" onClick={() => api.undo(project.id, false)}>
				<Undo2Icon />
			</TitleBarButton>
			<TitleBarButton label="Redo (⇧⌘Z)" onClick={() => api.undo(project.id, true)}>
				<Redo2Icon />
			</TitleBarButton>
		</TitleBar>
	);
}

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

	useEffect(() => {
		try {
			localStorage.setItem("pane:chat", String(chat));
			localStorage.setItem("pane:panel", String(panel));
		} catch {}
	}, [chat, panel]);

	useEffect(() => {
		let fallback = 0;
		const listener = (event: KeyboardEvent) => {
			const typing = event.target instanceof Element && event.target.closest("input, textarea, [contenteditable], [role=dialog], [role=menu]");
			if (typing) return;
			if (event.key === "Delete" || event.key === "Backspace") {
				const editing = document.activeElement?.closest("input, textarea, select, [contenteditable]");
				if (editing || event.metaKey || event.ctrlKey || event.altKey || useStore.getState().selection.length === 0) return;
				event.preventDefault();
				deleteSelection();
				return;
			}
			if (event.key === "Escape" && useComments.getState().active) return toggleComments(false);
			if (event.key === "Escape") return useStore.getState().select(null);
			const key = event.key.toLowerCase();
			if (key === "c" && !event.metaKey && !event.ctrlKey && !event.altKey) return toggleComments();
			if ((event.metaKey || event.ctrlKey) && key === "c" && copyFrames()) return event.preventDefault();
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
			const typing = event.target instanceof Element && event.target.closest("input, textarea, [contenteditable], [role=dialog], [role=menu]");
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
			<div className="flex min-h-0 flex-1">
				<Rail onAgent={() => setChat(true)} />
				<section
					aria-label="Agent"
					inert={!chat}
					className={cn(
						"flex shrink-0 justify-end overflow-hidden transition-[width,border-color] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
						chat ? "w-90 border-r" : "w-0 border-r border-transparent",
					)}
				>
					<div className="flex w-90 shrink-0 flex-col">
						<AgentPanel />
					</div>
				</section>
				<main className="flex min-w-0 flex-1 flex-col">
					<Canvas />
				</main>
				<SidePanel open={panel} />
			</div>
			<SignalDialog />
		</div>
	);
}
