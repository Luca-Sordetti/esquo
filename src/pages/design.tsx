import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import {
	ChevronDownIcon,
	CopyIcon,
	FolderCodeIcon,
	ImportIcon,
	LinkIcon,
	PanelRightIcon,
	PlayIcon,
	Redo2Icon,
	ShareIcon,
	SparklesIcon,
	Undo2Icon,
	UnlinkIcon,
} from "lucide-react";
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
import { Sidebar, SidebarInset, SidebarProvider, useSidebar } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { listen } from "@tauri-apps/api/event";
import { Canvas } from "@/canvas/canvas";
import { copyFrames, deleteSelection, pasteFrames, previewScreen, shareScreens } from "@/canvas/actions";
import { api, errorMessage, type ProjectMeta, type ShareState } from "@/lib/api";
import { useStore } from "@/lib/store";
import { LayersPanel } from "@/panels/layers";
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
			<DropdownMenuTrigger render={<Button variant="ghost" size="sm" className="text-muted-foreground" disabled={busy} />}>
				{busy ? <Spinner /> : <ShareIcon />}
				Share
				<ChevronDownIcon />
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

function DesignTitleBar({ project }: { project: ProjectMeta }) {
	const { toggleSidebar } = useSidebar();
	const openSettings = useStore((state) => state.openSettings);
	const tasteVersion = useStore((state) => state.tasteVersion);
	const [pending, setPending] = useState(0);
	const running = useStore((state) => isRunning(state.chat));

	useEffect(() => {
		api.listMemories(project.id).then((memories) => setPending(memories.filter((memory) => memory.status === "pending").length));
	}, [project.id, tasteVersion]);

	return (
		<TitleBar
			actions={
				<>
					<Tooltip>
						<TooltipTrigger render={<Button variant="ghost" size="sm" className="text-muted-foreground" onClick={previewScreen} />}>
							<PlayIcon />
							Preview
						</TooltipTrigger>
						<TooltipContent side="bottom">Open the selected screen as a clickable prototype in your browser</TooltipContent>
					</Tooltip>
					<ShareMenu project={project} />
					<Tooltip>
						<TooltipTrigger render={<Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => openSettings("learn")} />}>
							<SparklesIcon />
							Taste
							{pending > 0 && (
								<span className="rounded-full bg-primary px-1.5 text-[0.65rem] font-medium text-primary-foreground tabular-nums">
									{pending}
								</span>
							)}
						</TooltipTrigger>
						<TooltipContent side="bottom">What the agent learned about your taste</TooltipContent>
					</Tooltip>
					<DropdownMenu>
						<DropdownMenuTrigger render={<Button variant="ghost" size="sm" className="text-muted-foreground" disabled={running} />}>
							<ImportIcon />
							Import
							<ChevronDownIcon />
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end" className="w-64">
							<DropdownMenuItem
								onClick={async () => {
									const folder = await openDialog({ directory: true, title: "Choose the project folder to import" });
									if (typeof folder === "string") importCodebase(folder);
								}}
							>
								<FolderCodeIcon />
								<div className="flex flex-col">
									<span>From codebase…</span>
									<span className="text-xs text-muted-foreground">Rebuild every page from its source code</span>
								</div>
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				</>
			}
		>
			<TitleBarButton label="Toggle layers" onClick={toggleSidebar}>
				<PanelRightIcon />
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

export function DesignPage({ project }: { project: ProjectMeta }) {
	useEffect(() => {
		const listener = (event: KeyboardEvent) => {
			const typing = event.target instanceof Element && event.target.closest("input, textarea, [contenteditable], [role=dialog], [role=menu]");
			if (typing) return;
			if (event.key === "Backspace" || event.key === "Delete") {
				event.preventDefault();
				deleteSelection();
				return;
			}
			if (event.key === "Escape") return useStore.getState().select(null);
			const key = event.key.toLowerCase();
			if ((event.metaKey || event.ctrlKey) && key === "c" && copyFrames()) return event.preventDefault();
			if ((event.metaKey || event.ctrlKey) && key === "v" && !event.shiftKey) {
				event.preventDefault();
				pasteFrames();
				return;
			}
			if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z") return;
			event.preventDefault();
			api.undo(project.id, event.shiftKey);
		};
		window.addEventListener("keydown", listener);
		return () => window.removeEventListener("keydown", listener);
	}, [project.id]);

	return (
		<SidebarProvider style={{ "--sidebar-width": "15rem" } as React.CSSProperties} className="h-svh min-h-0 flex-col animate-in fade-in-0 duration-300">
			<DesignTitleBar project={project} />

			<div className="flex min-h-0 flex-1 [&>[data-slot=sidebar]]:order-last">
				<Sidebar side="right" variant="inset" className="h-auto data-[side=right]:top-(--titlebar-height)">
					<LayersPanel />
				</Sidebar>

				<SidePanel />

				<SidebarInset className="min-h-0 min-w-0 overflow-hidden md:peer-data-[variant=inset]:mr-0 md:peer-data-[variant=inset]:ml-2 md:peer-data-[variant=inset]:peer-data-[state=collapsed]:mr-2">
					<Canvas />
				</SidebarInset>
			</div>

			<SignalDialog />
		</SidebarProvider>
	);
}
