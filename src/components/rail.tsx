import { MoonIcon, SunIcon } from "@/components/icons";
import { AgentIcon, BookOpenIcon, ConnectIcon, HomeIcon, SettingsIcon, SparklesIcon } from "@/components/icons";
import { useEffect, useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { useStore } from "@/lib/store";
import { setTheme, useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

function RailButton({ label, active, onClick, children }: { label: string; active?: boolean; onClick: () => void; children: React.ReactNode }) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						type="button"
						aria-label={label}
						aria-pressed={active}
						onClick={onClick}
						className={cn(
							"relative flex size-9 items-center justify-center rounded-xl text-muted-foreground transition-colors duration-150 ease-out hover:bg-muted hover:text-foreground [&_svg]:size-5",
							active && "bg-muted text-foreground",
						)}
					/>
				}
			>
				{children}
			</TooltipTrigger>
			<TooltipContent side="right">{label}</TooltipContent>
		</Tooltip>
	);
}

export function Rail({ onAgent }: { onAgent?: () => void }) {
	const project = useStore((state) => state.project);
	const closeProject = useStore((state) => state.closeProject);
	const openSettings = useStore((state) => state.openSettings);
	const tasteVersion = useStore((state) => state.tasteVersion);
	const theme = useTheme();
	const dark = theme === "dark" || (theme === "system" && document.documentElement.classList.contains("dark"));
	const [pending, setPending] = useState(0);
	const projectId = project?.id ?? null;

	useEffect(() => {
		api.listMemories(projectId).then((memories) => setPending(memories.filter((memory) => memory.status === "pending").length));
	}, [projectId, tasteVersion]);

	return (
		<aside className="flex w-14 shrink-0 flex-col items-center gap-2 border-r py-3">
			<RailButton label="Home" active={!project} onClick={closeProject}>
				<HomeIcon filled={!project} />
			</RailButton>
			{onAgent && (
				<RailButton label="Agent" active onClick={onAgent}>
					<AgentIcon filled />
				</RailButton>
			)}
			<RailButton label="Taste" onClick={() => openSettings("learn")}>
				<SparklesIcon />
				{pending > 0 && (
					<span className="absolute top-1 right-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary px-1 text-[0.6rem] font-medium text-primary-foreground tabular-nums">
						{pending}
					</span>
				)}
			</RailButton>
			<span className="my-1 h-px w-6 bg-border" />
			<RailButton label="Skills" onClick={() => openSettings("skills")}>
				<BookOpenIcon />
			</RailButton>
			<RailButton label="Connect agents" onClick={() => openSettings("connect")}>
				<ConnectIcon />
			</RailButton>
			<div className="mt-auto flex flex-col items-center gap-2">
				<RailButton label={dark ? "Light theme" : "Dark theme"} onClick={() => setTheme(dark ? "light" : "dark")}>
					{dark ? <SunIcon /> : <MoonIcon />}
				</RailButton>
				<RailButton label="Settings (⌘,)" onClick={() => openSettings("general")}>
					<SettingsIcon />
				</RailButton>
			</div>
		</aside>
	);
}
