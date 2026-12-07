import { FolderCodeIcon, MessageSquarePlusIcon } from "@/components/icons";
import { CheckIcon, ChevronDownIcon, PencilIcon, Trash2Icon } from "@/components/icons";
import { useState } from "react";
import { isRunning, newChat } from "@/agent/chat";
import { Composer } from "@/agent/composer";
import { Messages } from "@/agent/messages";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api, type ChatSummary } from "@/lib/api";
import { loadChat, useStore } from "@/lib/store";
import { Truncated } from "@/components/truncated";
import { language, t } from "@/lib/i18n";

const titles: Record<string, string> = { "New chat": t("New chat"), Comments: t("Comments") };
const relative = new Intl.RelativeTimeFormat(language, { numeric: "auto" });

export function AgentPanel() {
	const chat = useStore((state) => state.chat);
	const project = useStore((state) => state.project);
	const running = isRunning(chat);
	const [chats, setChats] = useState<ChatSummary[]>([]);
	const [renaming, setRenaming] = useState(false);
	const shownTitle = titles[chat.title] ?? chat.title;

	const rename = (value: string) => {
		setRenaming(false);
		const title = value.replace(/\s+/g, " ").trim();
		const current = useStore.getState().chat;
		if (!title || title === (titles[current.title] ?? current.title) || !project) return;
		const next = { ...current, title };
		useStore.setState({ chat: next });
		api.saveChat(project.id, next).catch(() => undefined);
	};

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="flex items-center gap-1 px-4 pt-3">
				{renaming ? (
					<Input
						autoFocus
						aria-label={t("Chat name")}
						defaultValue={shownTitle}
						maxLength={80}
						onFocus={(event) => event.currentTarget.select()}
						onBlur={(event) => rename(event.currentTarget.value)}
						onKeyDown={(event) => {
							if (event.key === "Enter") event.currentTarget.blur();
							if (event.key !== "Escape") return;
							event.currentTarget.value = shownTitle;
							event.currentTarget.blur();
						}}
						className="h-8 flex-1 px-2 focus-visible:border-input focus-visible:ring-0"
					/>
				) : (
					<DropdownMenu onOpenChange={(open) => open && project && api.listChats(project.id).then(setChats)}>
						<DropdownMenuTrigger
							render={<Button variant="ghost" size="sm" disabled={running} className="min-w-0 flex-1 justify-start gap-1 px-2" />}
						>
							<Truncated text={shownTitle} />
							<ChevronDownIcon className="text-muted-foreground" />
						</DropdownMenuTrigger>
						<DropdownMenuContent align="start" finalFocus={false} className="max-h-96 w-72">
							{chat.turns.length > 0 && (
								<>
									<DropdownMenuItem onClick={() => setRenaming(true)}>
										<PencilIcon />
										{t("Rename chat")}
									</DropdownMenuItem>
									<DropdownMenuSeparator />
								</>
							)}
							<DropdownMenuGroup>
								<DropdownMenuLabel>{t("Chats in this project")}</DropdownMenuLabel>
								{chats.length === 0 && <div className="px-2 py-1.5 text-sm text-muted-foreground">{t("No saved chats yet.")}</div>}
								{chats.map((item) => {
									const hours = (item.updated - Date.now()) / 3600000;
									const when =
										Math.abs(hours) < 24 ? relative.format(Math.round(hours), "hour") : relative.format(Math.round(hours / 24), "day");
									return (
										<DropdownMenuItem
											key={item.id}
											className="group/chat"
											onClick={async () => project && useStore.setState({ chat: await loadChat(project.id, item.id) })}
										>
											<span className="min-w-0 flex-1 truncate">{titles[item.title] ?? item.title}</span>
											<span className="shrink-0 text-xs text-muted-foreground group-hover/chat:hidden">{when}</span>
											{item.id === chat.id && <CheckIcon className="group-hover/chat:hidden" />}
											<button
												type="button"
												aria-label={t("Delete chat")}
												className="hidden shrink-0 text-muted-foreground transition-colors group-hover/chat:block hover:text-destructive"
												onClick={async (event) => {
													event.stopPropagation();
													if (!project) return;
													await api.deleteChat(project.id, item.id);
													setChats((current) => current.filter((other) => other.id !== item.id));
													if (item.id === useStore.getState().chat.id) useStore.setState((state) => ({ chat: newChat(state.chat) }));
												}}
											>
												<Trash2Icon className="size-3.5" />
											</button>
										</DropdownMenuItem>
									);
								})}
							</DropdownMenuGroup>
						</DropdownMenuContent>
					</DropdownMenu>
				)}
				<Tooltip>
					<TooltipTrigger
						render={
							<Button
								variant="ghost"
								size="icon-sm"
								className="text-muted-foreground"
								disabled={running}
								onClick={() => useStore.setState((state) => ({ chat: newChat(state.chat) }))}
							/>
						}
					>
						<MessageSquarePlusIcon />
						<span className="sr-only">{t("New chat")}</span>
					</TooltipTrigger>
					<TooltipContent>{t("New chat")}</TooltipContent>
				</Tooltip>
			</div>
			{chat.codebase && (
				<div className="mx-3 mb-2 flex items-center gap-2 rounded-lg border bg-card px-2.5 py-1.5 text-xs text-muted-foreground">
					<FolderCodeIcon className="size-3.5 shrink-0" />
					<Truncated text={chat.codebase.split("/").filter(Boolean).pop() ?? chat.codebase} className="text-foreground" />
					<span className="ml-auto shrink-0">{t("read-only")}</span>
				</div>
			)}
			<Messages />
			<Composer />
		</div>
	);
}
