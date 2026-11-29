import { HomeIcon, PlusIcon, SettingsIcon, XIcon } from "lucide-react";
import { ProjectIcon } from "@/components/project-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export function TitleBarButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
	return (
		<Tooltip>
			<TooltipTrigger render={<Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={onClick} />}>
				{children}
				<span className="sr-only">{label}</span>
			</TooltipTrigger>
			<TooltipContent side="bottom">{label}</TooltipContent>
		</Tooltip>
	);
}

function ProjectTabs() {
	const tabs = useStore((state) => state.tabs);
	const active = useStore((state) => state.project?.id ?? null);
	const openProject = useStore((state) => state.openProject);
	const closeProject = useStore((state) => state.closeProject);
	const closeTab = useStore((state) => state.closeTab);
	const tab = "flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[0.8rem] text-muted-foreground transition-colors hover:text-foreground";

	return (
		<nav
			aria-label="Open projects"
			className="flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-lg border bg-background/50 p-0.5 [scrollbar-width:none]"
		>
			<button type="button" onClick={closeProject} className={cn(tab, active === null && "bg-muted font-medium text-foreground")}>
				<HomeIcon className="size-3.5" />
				Home
			</button>
			{tabs.map((item) => (
				<div
					key={item.id}
					onAuxClick={(event) => event.button === 1 && closeTab(item.id)}
					className={cn(tab, "group/tab pr-1", item.id === active && "bg-muted font-medium text-foreground")}
				>
					<button type="button" onClick={() => openProject(item)} className="flex min-w-0 items-center gap-1.5">
						<ProjectIcon project={item} className="size-4 rounded-sm text-[0.5rem]" />
						<span className="max-w-36 truncate">{item.name}</span>
					</button>
					<button
						type="button"
						aria-label={`Close ${item.name}`}
						onClick={() => closeTab(item.id)}
						className={cn(
							"flex size-4.5 items-center justify-center rounded-sm text-muted-foreground opacity-0 transition-opacity group-hover/tab:opacity-100 hover:bg-foreground/10 hover:text-foreground",
							item.id === active && "opacity-100",
						)}
					>
						<XIcon className="size-3" />
					</button>
				</div>
			))}
			{tabs.length > 0 && (
				<button type="button" aria-label="Open another project" onClick={closeProject} className={cn(tab, "px-1.5")}>
					<PlusIcon className="size-3.5" />
				</button>
			)}
		</nav>
	);
}

export function TitleBar({ children, actions }: { children?: React.ReactNode; actions?: React.ReactNode }) {
	const openSettings = useStore((state) => state.openSettings);

	return (
		<div data-tauri-drag-region className="grid h-(--titlebar-height) shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 pr-3 pl-21">
			<div data-tauri-drag-region className="flex min-w-0 items-center gap-0.5">
				{children}
			</div>
			<ProjectTabs />
			<div data-tauri-drag-region className="flex min-w-0 items-center justify-end gap-2">
				{import.meta.env.DEV && <Badge variant="secondary">DEV</Badge>}
				{actions}
				<TitleBarButton label="Settings (⌘,)" onClick={() => openSettings()}>
					<SettingsIcon />
				</TitleBarButton>
			</div>
		</div>
	);
}
