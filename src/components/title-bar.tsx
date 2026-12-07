import { ChevronDownIcon, HomeIcon, PlusIcon, XIcon } from "@/components/icons";
import { ProjectIcon } from "@/components/project-icon";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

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
	const icon =
		"flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 ease-out hover:bg-muted hover:text-foreground [&_svg]:size-4.5";
	const close =
		"flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-[opacity,color,background-color] duration-150 ease-out hover:bg-background hover:text-foreground dark:hover:bg-white/10";

	if (tabs.length === 0) return null;

	return (
		<nav aria-label={t("Open projects")} className="flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
			<button type="button" aria-label={t("Home")} onClick={closeProject} className={icon}>
				<HomeIcon />
			</button>
			<span aria-hidden className="mx-1.5 h-4 w-px shrink-0 bg-border" />
			{tabs.map((item) => {
				const current = item.id === active;
				return (
					<div
						key={item.id}
						aria-current={current ? "page" : undefined}
						onAuxClick={(event) => event.button === 1 && closeTab(item.id)}
						className={cn(
							"group/tab flex h-8 w-50 shrink-0 items-center gap-0.5 rounded-lg pr-1 pl-2.5 text-[13px] text-muted-foreground transition-colors duration-150 ease-out hover:bg-muted hover:text-foreground",
							current && "bg-muted text-foreground",
						)}
					>
						<button type="button" onClick={() => openProject(item)} className="flex h-full min-w-0 flex-1 items-center gap-2 text-left">
							<ProjectIcon project={item} className="size-4 rounded-[4px] text-[0.55rem] font-semibold ring-1 ring-black/5 dark:ring-white/10" />
							<span className={cn("min-w-0 flex-1 truncate", current && "font-medium")}>{item.name}</span>
						</button>
						{current && projectMenu && (
							<DropdownMenu>
								<DropdownMenuTrigger aria-label={t("Project options")} className={close}>
									<ChevronDownIcon className="size-3.5" />
								</DropdownMenuTrigger>
								<DropdownMenuContent align="start" className="w-64">
									{projectMenu}
								</DropdownMenuContent>
							</DropdownMenu>
						)}
						<button
							type="button"
							aria-label={t("Close {name}", { name: item.name })}
							onClick={() => closeTab(item.id)}
							className={cn(close, "opacity-0 group-hover/tab:opacity-100 focus-visible:opacity-100", current && "opacity-100")}
						>
							<XIcon className="size-3.5" />
						</button>
					</div>
				);
			})}
			<button type="button" aria-label={t("Open another project")} onClick={closeProject} className={icon}>
				<PlusIcon />
			</button>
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
				{actions}
			</div>
		</header>
	);
}
