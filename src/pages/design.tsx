import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { ChevronDownIcon, FolderCodeIcon, ImportIcon, PanelLeftIcon, Redo2Icon, SparklesIcon, Undo2Icon } from "lucide-react";
import { importCodebase, isRunning } from "@/agent/chat";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useEffect, useState } from "react";
import { SignalDialog } from "@/components/signal-dialog";
import { TitleBar, TitleBarButton } from "@/components/title-bar";
import { Button } from "@/components/ui/button";
import { Sidebar, SidebarInset, SidebarProvider, useSidebar } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { listen } from "@tauri-apps/api/event";
import { Canvas } from "@/canvas/canvas";
import { deleteSelection } from "@/canvas/actions";
import { capture } from "@/canvas/frame";
import { api, errorMessage, type ProjectMeta } from "@/lib/api";
import { useStore } from "@/lib/store";
import { LayersPanel } from "@/panels/layers";
import { RightPanel } from "@/panels/right-panel";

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
				<PanelLeftIcon />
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
		const unlisten = listen<{ request: string; project: string; root: string }>("capture", async ({ payload }) => {
			if (payload.project !== project.id) return;
			try {
				await api.captureDone(payload.request, await capture(payload.root), null);
			} catch (error) {
				await api.captureDone(payload.request, null, errorMessage(error));
			}
		});
		return () => {
			unlisten.then((stop) => stop());
		};
	}, [project.id]);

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

			<div className="flex min-h-0 flex-1">
				<Sidebar variant="inset" className="h-auto data-[side=left]:top-(--titlebar-height)">
					<LayersPanel />
				</Sidebar>

				<SidebarInset className="min-h-0 min-w-0 overflow-hidden">
					<Canvas />
				</SidebarInset>

				<RightPanel />
			</div>

			<SignalDialog />
		</SidebarProvider>
	);
}
