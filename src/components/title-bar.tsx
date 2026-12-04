import { ChevronDownIcon, HomeIcon, PlusIcon, XIcon } from "@/components/icons";
import { ProjectIcon } from "@/components/project-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export function TitleBarButton({ label, onClick, active, children }: { label: string; onClick: () => void; active?: boolean; children: React.ReactNode }) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						variant="ghost"
						size="icon"
						aria-pressed={active}
						className={cn("text-muted-foreground [&_svg:not([class*='size-'])]:size-4.5", active && "bg-muted text-foreground")}
						onClick={onClick}
					/>
				}
			>
				{children}
				<span className="sr-only">{label}</span>
			</TooltipTrigger>
			<TooltipContent side="bottom">{label}</TooltipContent>
		</Tooltip>
	);
}

function ProjectTabs({ projectMenu }: { projectMenu?: React.ReactNode }) {
	const tabs = useStore((state) => state.tabs);
	const active = useStore((state) => state.project?.id ?? null);
	const openProject = useStore((state) => state.openProject);
	const closeProject = useStore((state) => state.closeProject);
	const closeTab = useStore((state) => state.closeTab);
	const tab =
		"flex h-9 shrink-0 items-center gap-2 rounded-xl px-3 text-sm text-muted-foreground transition-colors duration-150 ease-out hover:bg-muted hover:text-foreground";

	return (
		<nav aria-label="Open projects" className="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]">
			<button type="button" onClick={closeProject} className={cn(tab, active === null && "bg-muted font-medium text-foreground")}>
				<HomeIcon className="size-4" />
				Home
			</button>
			{tabs.map((item) => {
				const current = item.id === active;
				return (
					<div
						key={item.id}
						onAuxClick={(event) => event.button === 1 && closeTab(item.id)}
						className={cn(tab, "group/tab gap-1 pr-1.5 pl-2", current && "bg-muted text-foreground hover:bg-muted")}
					>
						<button type="button" onClick={() => openProject(item)} className="flex min-w-0 items-center gap-2">
							<ProjectIcon project={item} className="size-5 rounded-md text-[0.65rem] font-semibold" />
							<span className={cn("max-w-40 truncate", current && "pr-3 font-medium")}>{item.name}</span>
						</button>
						{current && projectMenu && (
							<DropdownMenu>
								<DropdownMenuTrigger
									aria-label="Project options"
									className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground dark:hover:bg-white/10"
								>
									<ChevronDownIcon className="size-3.5" />
								</DropdownMenuTrigger>
								<DropdownMenuContent align="start" className="w-64">
									{projectMenu}
								</DropdownMenuContent>
							</DropdownMenu>
						)}
						<button
							type="button"
							aria-label={`Close ${item.name}`}
							onClick={() => closeTab(item.id)}
							className={cn(
								"flex size-6 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-[opacity,color,background-color] group-hover/tab:opacity-100 hover:bg-background hover:text-foreground dark:hover:bg-white/10",
								current && "opacity-100",
							)}
						>
							<XIcon className="size-3.5" />
						</button>
					</div>
				);
			})}
			{tabs.length > 0 && (
				<button type="button" aria-label="Open another project" onClick={closeProject} className={cn(tab, "size-8 justify-center px-0")}>
					<PlusIcon className="size-4.5" />
				</button>
			)}
		</nav>
	);
}

export function TitleBar({
	children,
	actions,
	projectMenu,
	leadingClassName,
}: {
	children?: React.ReactNode;
	actions?: React.ReactNode;
	projectMenu?: React.ReactNode;
	leadingClassName?: string;
}) {
	return (
		<header data-tauri-drag-region className="flex h-(--titlebar-height) shrink-0 items-center border-b">
			<div data-tauri-drag-region className={cn("flex shrink-0 items-center gap-1 pr-3 pl-21", leadingClassName)}>
				{children}
			</div>
			<div data-tauri-drag-region className="flex min-w-0 flex-1 items-center pl-2">
				<ProjectTabs projectMenu={projectMenu} />
			</div>
			<div data-tauri-drag-region className="flex shrink-0 items-center gap-1 pr-3">
				{import.meta.env.DEV && <Badge variant="secondary">DEV</Badge>}
				{actions}
			</div>
		</header>
	);
}
