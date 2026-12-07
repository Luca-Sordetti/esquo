import { MoonIcon, SunIcon } from "@/components/icons";
import { AgentIcon, BookOpenIcon, ConnectIcon, HomeIcon, JoinIcon, SettingsIcon, SparklesIcon } from "@/components/icons";
import { open as openFile } from "@tauri-apps/plugin-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { useEffect, useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useCollab } from "@/canvas/collab";
import { api, errorMessage } from "@/lib/api";
import { useStore } from "@/lib/store";
import { setTheme, useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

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

function JoinDialog() {
	const invite = useCollab((state) => state.invite);
	const open = invite !== null;
	const onClose = () => useCollab.setState({ invite: null });
	const openProject = useStore((state) => state.openProject);
	const refreshProjects = useStore((state) => state.refreshProjects);
	const [location, setLocation] = useState("");
	const [joining, setJoining] = useState(false);

	useEffect(() => {
		if (open) api.defaultLocation().then(setLocation);
	}, [open]);

	async function submit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const invite = String(new FormData(event.currentTarget).get("invite"));
		setJoining(true);
		try {
			const project = await api.joinCollab(invite, location);
			await refreshProjects();
			await openProject(project);
			onClose();
		} catch (error) {
			toast.add({ title: t("Could not join the project"), description: errorMessage(error), type: "error" });
		} finally {
			setJoining(false);
		}
	}

	return (
		<Dialog open={open} onOpenChange={(next) => !next && onClose()}>
			<DialogContent className="sm:max-w-sm">
				<form onSubmit={submit} className="flex flex-col gap-4">
					<DialogHeader>
						<DialogTitle>{t("Join a shared project")}</DialogTitle>
						<DialogDescription>{t("Paste the invite link or code a collaborator copied from their Share menu.")}</DialogDescription>
					</DialogHeader>
					<Field>
						<FieldLabel htmlFor="invite-code">{t("Invite link or code")}</FieldLabel>
						<Input
							id="invite-code"
							name="invite"
							required
							autoFocus
							defaultValue={invite ?? ""}
							placeholder={t("Paste the link or code you received")}
						/>
					</Field>
					<Field>
						<FieldLabel>{t("Location")}</FieldLabel>
						<div className="flex items-center gap-2">
							<div className="min-w-0 flex-1 truncate rounded-md border bg-muted/40 px-2.5 py-1.5 text-xs text-muted-foreground" title={location}>
								{location.replace(/^\/Users\/[^/]+/, "~")}
							</div>
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={async () => {
									const picked = await openFile({ directory: true, defaultPath: location, title: t("Choose where to save the project") });
									if (typeof picked === "string") setLocation(picked);
								}}
							>
								{t("Change…")}
							</Button>
						</div>
					</Field>
					<DialogFooter>
						<Button type="submit" disabled={joining || !location}>
							{joining && <Spinner />}
							{t("Join")}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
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
	const joining = useCollab((state) => state.invite !== null);
	const projectId = project?.id ?? null;

	useEffect(() => {
		api.listMemories(projectId).then((memories) => setPending(memories.filter((memory) => memory.status === "pending").length));
	}, [projectId, tasteVersion]);

	return (
		<aside className="flex w-14 shrink-0 flex-col items-center gap-2 border-r py-3">
			<RailButton label={t("Home")} active={!project} onClick={closeProject}>
				<HomeIcon filled={!project} />
			</RailButton>
			{onAgent && (
				<RailButton label={t("Agent")} active onClick={onAgent}>
					<AgentIcon filled />
				</RailButton>
			)}
			<RailButton label={t("Taste")} onClick={() => openSettings("learn")}>
				<SparklesIcon />
				{pending > 0 && (
					<span className="absolute top-1 right-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary px-1 text-[0.6rem] font-medium text-primary-foreground tabular-nums">
						{pending}
					</span>
				)}
			</RailButton>
			<span className="my-1 h-px w-6 bg-border" />
			<RailButton label={t("Skills")} onClick={() => openSettings("skills")}>
				<BookOpenIcon />
			</RailButton>
			<RailButton label={t("Connect agents")} onClick={() => openSettings("connect")}>
				<ConnectIcon />
			</RailButton>
			<div className="mt-auto flex flex-col items-center gap-2">
				<RailButton label={t("Join a shared project")} active={joining} onClick={() => useCollab.setState({ invite: "" })}>
					<JoinIcon filled={joining} />
				</RailButton>
				<RailButton label={dark ? t("Light theme") : t("Dark theme")} onClick={() => setTheme(dark ? "light" : "dark")}>
					{dark ? <SunIcon /> : <MoonIcon />}
				</RailButton>
				<RailButton label={t("Settings (⌘,)")} onClick={() => openSettings("general")}>
					<SettingsIcon />
				</RailButton>
			</div>
			<JoinDialog />
		</aside>
	);
}
