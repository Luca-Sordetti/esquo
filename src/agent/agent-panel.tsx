import { FolderCodeIcon, MessageSquarePlusIcon } from "@/components/icons";
import { CheckIcon, ChevronDownIcon, Trash2Icon } from "@/components/icons";
import { useState } from "react";
import { type Chat, isRunning, newChat } from "@/agent/chat";
import { Composer } from "@/agent/composer";
import { Messages } from "@/agent/messages";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api, type ChatSummary } from "@/lib/api";
import { liveChats, useStore } from "@/lib/store";
import { Truncated } from "@/components/truncated";

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export function AgentPanel() {
	const chat = useStore((state) => state.chat);
	const project = useStore((state) => state.project);
	const running = isRunning(chat);
	const [chats, setChats] = useState<ChatSummary[]>([]);

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="flex items-center gap-1 px-4 pt-3">
				<DropdownMenu onOpenChange={(open) => open && project && api.listChats(project.id).then(setChats)}>
					<DropdownMenuTrigger render={<Button variant="ghost" size="sm" disabled={running} className="min-w-0 flex-1 justify-start gap-1 px-2" />}>
						<Truncated text={chat.title} />
						<ChevronDownIcon className="text-muted-foreground" />
					</DropdownMenuTrigger>
					<DropdownMenuContent align="start" className="max-h-96 w-72">
						<DropdownMenuGroup>
							<DropdownMenuLabel>Chats in this project</DropdownMenuLabel>
							{chats.length === 0 && <div className="px-2 py-1.5 text-sm text-muted-foreground">No saved chats yet.</div>}
							{chats.map((item) => {
								const hours = (item.updated - Date.now()) / 3600000;
								const when = Math.abs(hours) < 24 ? relative.format(Math.round(hours), "hour") : relative.format(Math.round(hours / 24), "day");
								return (
									<DropdownMenuItem
										key={item.id}
										className="group/chat"
										onClick={async () =>
											project &&
											useStore.setState({ chat: liveChats.get(item.id)?.chat ?? (await api.loadChat<Chat>(project.id, item.id)) })
										}
									>
										<span className="min-w-0 flex-1 truncate">{item.title}</span>
										<span className="shrink-0 text-xs text-muted-foreground group-hover/chat:hidden">{when}</span>
										{item.id === chat.id && <CheckIcon className="group-hover/chat:hidden" />}
										<button
											type="button"
											aria-label="Delete chat"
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
						<span className="sr-only">New chat</span>
					</TooltipTrigger>
					<TooltipContent>New chat</TooltipContent>
				</Tooltip>
			</div>
			{chat.codebase && (
				<div className="mx-3 mb-2 flex items-center gap-2 rounded-lg border bg-card px-2.5 py-1.5 text-xs text-muted-foreground">
					<FolderCodeIcon className="size-3.5 shrink-0" />
					<Truncated text={chat.codebase.split("/").filter(Boolean).pop() ?? chat.codebase} className="text-foreground" />
					<span className="ml-auto shrink-0">read-only</span>
				</div>
			)}
			<Messages />
			<Composer />
		</div>
	);
}
