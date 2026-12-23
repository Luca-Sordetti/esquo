import { LockIcon, PencilIcon, RocketIcon, SquareIcon, XIcon } from "@/components/icons";
import type { Editor, JSONContent } from "@tiptap/core";
import { ArrowUpIcon, CheckIcon, ChevronDownIcon, LayoutGridIcon, SearchIcon, UsersIcon } from "@/components/icons";
import { GitBranchIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { type AgentOptions, type Chat, type Chip, dequeue, isRunning, type Queued, send, steer, stop, useQueue } from "@/agent/chat";
import { ChipView } from "@/agent/chip";
import { usePrompt } from "@/agent/prompt";
import { VoiceButton } from "@/agent/voice";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/components/ui/toast";
import { api, errorMessage, type ModelOption, type Provider, type Settings } from "@/lib/api";
import { refreshModels, savedChoice, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";
import { ProviderLogo } from "@/components/provider-logo";

const providers: Record<Provider, string> = { claude: "Claude", codex: "Codex", opencode: "opencode", agy: "Gemini (agy)" };
const focuses: { id: AgentOptions["focus"]; label: string }[] = [
	{ id: "layout", label: t("Layout") },
	{ id: "style", label: t("Style") },
	{ id: "creative", label: t("Creative") },
];

type ChatOptions = Pick<Chat, "provider" | "model" | "effort" | "agents">;

function updateChat(patch: Partial<Chat>) {
	useStore.setState((state) => ({ chat: { ...state.chat, ...patch } }));
}

function rememberChoice(provider: Provider, model: string, effort: string) {
	const { settings } = useStore.getState();
	if (!settings) return;
	const choices: Record<Provider, Partial<Settings>> = {
		claude: { claudeModel: model, claudeEffort: effort },
		codex: { codexModel: model, codexEffort: effort },
		opencode: { opencodeModel: model },
		agy: { agyModel: model },
	};
	const next = { ...settings, provider, ...choices[provider] };
	useStore.setState({ settings: next });
	api.saveSettings(next).catch(() => undefined);
}

export function AgentsPicker({ agents, onChange }: { agents: AgentOptions; onChange: (patch: Partial<ChatOptions>) => void }) {
	const set = (patch: Partial<AgentOptions>) => onChange({ agents: { ...agents, ...patch } });

	return (
		<Popover>
			<PopoverTrigger
				render={
					<Button
						variant="ghost"
						size="sm"
						className={cn(
							"h-8 gap-1.5 rounded-full px-2 text-muted-foreground",
							(agents.count > 1 || agents.explore > 1) && "text-amber-600 dark:text-amber-400",
						)}
					/>
				}
			>
				<UsersIcon />
				{agents.count > 1 && <span className="tabular-nums">{agents.count}</span>}
				{agents.explore > 1 && (
					<>
						<LayoutGridIcon />
						<span className="tabular-nums">{agents.explore}</span>
					</>
				)}
			</PopoverTrigger>
			<PopoverContent side="top" align="start" className="w-96 gap-4 p-4">
				<div className="flex flex-col gap-2.5">
					<div className="text-sm font-medium">{t("Parallel agents")}</div>
					<div className="grid grid-cols-6 gap-1.5">
						{[1, 2, 3, 4, 5].map((count) => (
							<button
								key={count}
								type="button"
								onClick={() => set({ count })}
								className={cn(
									"flex h-9 items-center justify-center gap-1 rounded-lg border text-sm transition-colors hover:bg-muted",
									agents.count === count && "border-ring bg-muted text-foreground",
								)}
							>
								{count === 1 && <RocketIcon className="size-3.5" />}
								{count}
							</button>
						))}
						<div className="flex h-9 items-center justify-center gap-1 rounded-lg border border-dashed text-sm text-muted-foreground/60">
							<LockIcon className="size-3" />6
						</div>
					</div>
					<div className={cn("grid grid-cols-2 gap-1.5 transition-opacity", agents.count === 1 && "pointer-events-none opacity-50")}>
						{(
							[
								{ id: "divide", title: t("Divide and conquer"), detail: t("Agents split the work") },
								{ id: "versions", title: t("Build separate versions"), detail: t("Make variations in parallel") },
							] as const
						).map((mode) => (
							<button
								key={mode.id}
								type="button"
								onClick={() => set({ mode: mode.id })}
								className={cn(
									"flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors hover:bg-muted",
									agents.mode === mode.id && "border-ring bg-muted",
								)}
							>
								<span className="text-sm font-medium">{mode.title}</span>
								<span className="text-xs text-muted-foreground">{mode.detail}</span>
							</button>
						))}
					</div>
				</div>
				<div className="flex flex-col gap-2.5 border-t pt-4">
					<div className="flex items-center justify-between gap-3">
						<div>
							<div className="text-sm font-medium">{t("Explore variations one by one")}</div>
							<div className="text-xs text-muted-foreground">{t("Slower, but explores more deeply")}</div>
						</div>
						<DropdownMenu>
							<DropdownMenuTrigger render={<Button variant="outline" size="sm" className="w-20 justify-between" />}>
								{agents.explore > 1 ? agents.explore : t("Off")}
								<ChevronDownIcon />
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end" className="w-24">
								{[0, 2, 3, 4].map((explore) => (
									<DropdownMenuItem key={explore} onClick={() => set({ explore })}>
										{explore > 1 ? explore : t("Off")}
										{agents.explore === explore && <CheckIcon className="ml-auto" />}
									</DropdownMenuItem>
								))}
							</DropdownMenuContent>
						</DropdownMenu>
					</div>
					<div className={cn("grid grid-cols-3 gap-1.5 transition-opacity", agents.explore < 2 && "pointer-events-none opacity-50")}>
						{focuses.map((focus) => (
							<button
								key={focus.id}
								type="button"
								onClick={() => set({ focus: focus.id })}
								className={cn(
									"h-9 rounded-lg border text-sm transition-colors hover:bg-muted",
									agents.focus === focus.id && "border-ring bg-muted font-medium",
								)}
							>
								{focus.label}
							</button>
						))}
					</div>
				</div>
			</PopoverContent>
		</Popover>
	);
}

export function ModelPicker({ chat, onChange }: { chat: ChatOptions; onChange: (patch: Partial<ChatOptions>) => void }) {
	const models = useStore((state) => state.models);
	const settings = useStore((state) => state.settings);
	const current = models?.[chat.provider].find((model) => model.id === chat.model);

	useEffect(() => {
		if (!models || !settings) return;
		if (current) {
			if (chat.effort !== current.defaultEffort && !current.efforts.includes(chat.effort)) onChange({ effort: current.defaultEffort });
			return;
		}
		const preferred = chat.model ? chat.provider : settings.provider;
		const provider = [preferred, ...(Object.keys(models) as Provider[])].find((item) => models[item]?.length);
		if (!provider) return;
		const list = models[provider];
		const saved = savedChoice(settings, provider);
		const pick = list.find((model) => model.id === saved.model) ?? list[0];
		onChange({ provider, model: pick.id, effort: pick.efforts.includes(saved.effort) ? saved.effort : pick.defaultEffort });
	}, [models, current, chat.provider, chat.model, chat.effort, settings, onChange]);

	const effort = chat.effort || current?.defaultEffort;
	const [open, setOpen] = useState(false);
	const [selectedTab, setTab] = useState<Provider>(chat.provider);
	const [query, setQuery] = useState("");
	const available = (Object.keys(providers) as Provider[]).filter((provider) => models?.[provider].length);
	const tab = available.includes(selectedTab) ? selectedTab : (available[0] ?? chat.provider);
	const search = query.trim().toLowerCase();
	const results = (search ? available : [tab]).flatMap((provider) =>
		(models?.[provider] ?? [])
			.filter((model) => !search || `${model.label} ${model.group ?? ""} ${providers[provider]}`.toLowerCase().includes(search))
			.map((model) => ({ provider, model })),
	);
	const pick = (provider: Provider, model: ModelOption) => {
		const next = model.efforts.includes(chat.effort) ? chat.effort : model.defaultEffort;
		onChange({ provider, model: model.id, effort: next });
		rememberChoice(provider, model.id, next);
		setOpen(false);
	};

	return (
		<Popover
			open={open}
			onOpenChange={(next) => {
				setOpen(next);
				if (!next) return;
				refreshModels();
				setTab(chat.provider);
				setQuery("");
			}}
		>
			<PopoverTrigger
				aria-label={t("Model")}
				render={<Button variant="ghost" size="sm" className="h-8 min-w-0 shrink gap-1 rounded-full px-2 text-muted-foreground" />}
			>
				<ProviderLogo provider={chat.provider} className="size-3.5" />
				<span className="truncate text-foreground">{current?.label ?? t("{provider} default", { provider: providers[chat.provider] })}</span>
				{current && current.efforts.length > 0 && effort && <span className="shrink-0 capitalize">{effortLabels[effort] ?? effort}</span>}
			</PopoverTrigger>
			<PopoverContent side="top" align="end" className="w-136 max-w-[calc(100vw-2rem)] flex-row gap-0 overflow-hidden p-0">
				<div className="relative flex flex-col gap-1 border-r p-1.5">
					<span
						aria-hidden
						className={cn(
							"absolute top-3.5 right-2 h-5 w-0.5 rounded-full bg-primary transition-[translate,opacity] duration-200 ease-out motion-reduce:transition-none",
							search && "opacity-0",
						)}
						style={{ translate: `0 ${available.indexOf(tab) * 2.5}rem` }}
					/>
					{available.map((provider) => (
						<button
							key={provider}
							type="button"
							aria-label={providers[provider]}
							aria-pressed={!search && tab === provider}
							onClick={() => {
								setTab(provider);
								setQuery("");
							}}
							className={cn(
								"flex size-9 items-center justify-center rounded-md transition-colors hover:bg-muted",
								!search && tab === provider && "bg-muted",
							)}
						>
							<ProviderLogo provider={provider} />
						</button>
					))}
				</div>
				<div className="flex min-w-0 flex-1 flex-col border-r">
					<label className="flex items-center gap-2 border-b px-3 py-2.5">
						<SearchIcon className="size-4 shrink-0 text-muted-foreground" />
						<input
							autoFocus
							value={query}
							onChange={(event) => setQuery(event.target.value)}
							onKeyDown={(event) => {
								if (event.key !== "Enter" || !results[0]) return;
								event.preventDefault();
								pick(results[0].provider, results[0].model);
							}}
							placeholder={t("Search models…")}
							aria-label={t("Search models")}
							className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
						/>
					</label>
					<div className="flex h-72 flex-col overflow-y-auto p-1">
						{results.length === 0 && <p className="px-2 py-1.5 text-sm text-muted-foreground">{models ? t("No models match.") : t("Loading…")}</p>}
						{results.map(({ provider, model }) => (
							<button
								key={`${provider}:${model.id}`}
								type="button"
								onClick={() => pick(provider, model)}
								className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted"
							>
								{search && <ProviderLogo provider={provider} className="size-3.5" />}
								<span className="truncate">{model.label}</span>
								{model.group && <span className="truncate text-xs text-muted-foreground">{model.group}</span>}
								{chat.provider === provider && chat.model === model.id && <CheckIcon className="ml-auto size-4 shrink-0" />}
							</button>
						))}
					</div>
				</div>
				<div className="flex w-44 shrink-0 flex-col">
					<div className="flex items-center gap-2 border-b px-3 py-2.5 text-sm">
						<span className="text-muted-foreground">{t("Reasoning")}</span>
						<span className="ml-auto truncate text-xs text-muted-foreground" title={current?.label}>
							{current?.label}
						</span>
					</div>
					<div className="flex flex-col p-1">
						{!current?.efforts.length && <p className="px-2 py-1.5 text-sm text-muted-foreground">{t("Not adjustable for this model.")}</p>}
						{current?.efforts.map((option) => (
							<button
								key={option}
								type="button"
								onClick={() => {
									onChange({ effort: option });
									rememberChoice(chat.provider, chat.model, option);
									setOpen(false);
								}}
								className="flex items-center rounded-md px-2 py-1.5 text-left text-sm capitalize transition-colors hover:bg-muted"
							>
								{effortLabels[option] ?? option}
								{effort === option && <CheckIcon className="ml-auto size-4" />}
							</button>
						))}
					</div>
				</div>
			</PopoverContent>
		</Popover>
	);
}

const effortLabels: Record<string, string> = {
	none: t("None"),
	minimal: t("Minimal"),
	low: t("Low"),
	medium: t("Medium"),
	high: t("High"),
	xhigh: t("Extra high"),
	max: t("Max"),
};

const noQueue: Queued[] = [];

function Queue({ editor }: { editor: Editor | null }) {
	const chatId = useStore((state) => state.chat.id);
	const provider = useStore((state) => state.chat.provider);
	const running = useStore((state) => isRunning(state.chat));
	const items = useQueue((state) => state[chatId] ?? noQueue);
	const [steering, setSteering] = useState<string | null>(null);

	useEffect(() => {
		const next = items[0];
		if (running || !next) return;
		dequeue(chatId, next.id);
		send(next.parts);
	}, [running, items, chatId]);

	if (items.length === 0) return null;

	return (
		<ul aria-label={t("Queued messages")} className="mx-3 flex flex-col rounded-t-xl border border-b-0 bg-muted/40 px-1 py-1">
			{items.map((item) => {
				const steerable = running && provider !== "opencode" && !item.parts.some((part) => part.type === "chip" && part.kind === "file");
				return (
					<li key={item.id} className="group/queued flex min-w-0 items-center gap-1 py-0.5 pr-0.5 pl-2 text-sm">
						<span className="line-clamp-1 min-w-0 flex-1 break-all text-muted-foreground">
							{item.parts.map((part, index) =>
								part.type === "text" ? <span key={index}>{part.text}</span> : <ChipView key={index} chip={part} />,
							)}
						</span>
						{steerable && (
							<Button
								variant="ghost"
								size="sm"
								className="h-6 shrink-0 rounded-md px-2 text-xs"
								disabled={steering === item.id}
								onClick={async () => {
									setSteering(item.id);
									try {
										await steer(item);
									} catch (error) {
										toast.add({ title: t("Could not steer the agent"), description: errorMessage(error), type: "error" });
									} finally {
										setSteering(null);
									}
								}}
							>
								{t("Steer")}
							</Button>
						)}
						<Button
							variant="ghost"
							size="icon-xs"
							aria-label={t("Edit queued message")}
							className="shrink-0 text-muted-foreground"
							onClick={() => {
								if (!editor) return;
								const paragraphs: JSONContent[][] = [[]];
								for (const part of item.parts) {
									if (part.type === "chip") {
										const { type: _type, ...chip } = part;
										paragraphs[paragraphs.length - 1].push({ type: "chip", attrs: { chip } });
										continue;
									}
									part.text.split("\n").forEach((line, index) => {
										if (index > 0) paragraphs.push([]);
										if (line) paragraphs[paragraphs.length - 1].push({ type: "text", text: line });
									});
								}
								dequeue(chatId, item.id);
								editor.commands.setContent({ type: "doc", content: paragraphs.map((content) => ({ type: "paragraph", content })) });
								editor.commands.focus("end");
							}}
						>
							<PencilIcon />
						</Button>
						<Button
							variant="ghost"
							size="icon-xs"
							aria-label={t("Remove queued message")}
							className="shrink-0 text-muted-foreground"
							onClick={() => dequeue(chatId, item.id)}
						>
							<XIcon />
						</Button>
					</li>
				);
			})}
		</ul>
	);
}

function GitBranch({ disabled }: { disabled: boolean }) {
	const path = useStore((state) => state.chat.codebase ?? state.project?.path);
	const [git, setGit] = useState<{ path: string; current: string; branches: string[] } | null>(null);
	const [switching, setSwitching] = useState(false);
	const refresh = () => {
		if (!path) return;
		api.gitBranches(path)
			.then((result) => setGit(result && { path, ...result }))
			.catch(() => setGit(null));
	};

	useEffect(refresh, [path]);

	if (!git || git.path !== path) return null;

	return (
		<DropdownMenu onOpenChange={(open) => open && refresh()}>
			<DropdownMenuTrigger
				disabled={disabled || switching}
				render={<Button variant="ghost" size="sm" className="mt-1 h-6 max-w-full gap-1 rounded-md px-1.5 text-xs text-muted-foreground" />}
			>
				<GitBranchIcon className="size-3.5" />
				<span className="truncate">{git.current}</span>
				<ChevronDownIcon className="size-3" />
			</DropdownMenuTrigger>
			<DropdownMenuContent side="top" align="start" className="max-h-80 w-64">
				<DropdownMenuGroup>
					<DropdownMenuLabel>{t("Switch branch")}</DropdownMenuLabel>
					{git.branches.map((branch) => (
						<DropdownMenuItem
							key={branch}
							onClick={async () => {
								if (branch === git.current) return;
								setSwitching(true);
								try {
									await api.gitSwitch(git.path, branch);
									toast.add({ title: t("Switched to {branch}", { branch }), type: "success" });
								} catch (error) {
									toast.add({ title: t("Could not switch branch"), description: errorMessage(error), type: "error" });
								} finally {
									setSwitching(false);
									refresh();
								}
							}}
						>
							<span className="truncate">{branch}</span>
							{branch === git.current && <CheckIcon className="ml-auto" />}
						</DropdownMenuItem>
					))}
				</DropdownMenuGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

export function Composer() {
	const running = useStore((state) => isRunning(state.chat));
	const selection = useStore((state) => state.selection);
	const selectedNodes = useStore(useShallow((state) => state.selection.map((id) => state.snapshot.nodes.get(id))));
	const page = useStore((state) => state.page);
	const options = useStore(
		useShallow((state) => ({ provider: state.chat.provider, model: state.chat.model, effort: state.chat.effort, agents: state.chat.agents })),
	);
	const chatId = useStore((state) => state.chat.id);
	const shownPage = useRef(page);
	const autoChip = useRef<string | null>(null);
	const prompt = usePrompt({
		placeholder: t("Describe a design or paste a screenshot or video…"),
		draftKey: `draft:${chatId}`,
		dropAnywhere: true,
		className: "max-h-48 min-h-14 text-[15px]",
		onSubmit: (parts) => {
			const { chat } = useStore.getState();
			if (!isRunning(chat)) {
				send(parts);
				return true;
			}
			useQueue.setState((state) => ({ [chat.id]: [...(state[chat.id] ?? []), { id: crypto.randomUUID(), parts }] }));
			return true;
		},
	});
	const { editor } = prompt;

	useEffect(() => {
		if (!editor) return;
		const { state } = editor;
		const transaction = state.tr.setMeta("addToHistory", false);
		const automatic: { pos: number; size: number; chip: Chip }[] = [];
		state.doc.descendants((node, pos) => {
			if (node.type.name === "chip" && node.attrs.auto) automatic.push({ pos, size: node.nodeSize, chip: node.attrs.chip });
		});
		const chips = selection.flatMap((id, index) => {
			const node = selectedNodes[index];
			if (!node) return [];
			return [{ kind: "node", id, name: node.name || node.text?.slice(0, 32) || `<${node.tag}>` } satisfies Chip];
		});
		const key = chips.map((chip) => chip.id).join(",");
		if (automatic.length === 0 && key && autoChip.current === key && shownPage.current === page) return;
		autoChip.current = key || null;
		const same =
			automatic.length === chips.length &&
			automatic.every(({ chip }, index) => chip.kind === "node" && chip.id === chips[index].id && chip.name === chips[index].name);
		const last = automatic.at(-1);
		const typedAfter = last ? state.doc.textBetween(last.pos + last.size, state.doc.content.size, "\n").trim() !== "" : false;
		const keep = typedAfter || shownPage.current !== page;
		shownPage.current = page;
		if (same) return;
		const content = chips.flatMap((chip) => [state.schema.nodes.chip.create({ chip, auto: true }), state.schema.text(" ")]);
		if (keep) {
			for (const item of automatic) transaction.setNodeMarkup(item.pos, undefined, { chip: item.chip, auto: false });
		} else {
			for (const item of [...automatic].reverse()) {
				const end = item.pos + item.size;
				transaction.delete(item.pos, state.doc.textBetween(end, Math.min(end + 1, state.doc.content.size - 1)) === " " ? end + 1 : end);
			}
		}
		const append = content.length > 0 && (keep || automatic.length === 0);
		if (append) {
			const end = transaction.doc.content.size - 1;
			const before = transaction.doc.textBetween(Math.max(1, end - 1), end);
			transaction.insert(end, [...(before && before !== " " ? [state.schema.text(" ")] : []), ...content]);
		} else if (content.length > 0) {
			transaction.insert(transaction.mapping.map(automatic[0].pos), content);
		}
		if (!transaction.docChanged) return;
		editor.view.dispatch(transaction);
		if (append && typedAfter) editor.commands.focus("end");
	}, [editor, selection, selectedNodes, page]);

	return (
		<div ref={prompt.zone} className="relative p-4 pt-0">
			{prompt.overlays}
			<Queue editor={editor} />
			<div
				className={cn(
					"flex flex-col gap-2 rounded-composer border bg-background p-3 shadow-sm transition-colors focus-within:border-ring/40 dark:bg-card dark:shadow-black/40",
					prompt.dragging && "border-primary/60 bg-primary/5",
				)}
			>
				{prompt.content}
				<div className="flex min-w-0 items-center gap-1">
					{prompt.attachButton}
					<AgentsPicker agents={options.agents} onChange={updateChat} />
					<div className="min-w-0 flex-1" />
					<ModelPicker chat={options} onChange={updateChat} />
					<VoiceButton editor={editor} />
					{running && (
						<Button size="icon" variant="secondary" className="rounded-full" aria-label={t("Stop")} onClick={stop}>
							<SquareIcon />
						</Button>
					)}
					{running && !prompt.empty && (
						<Button
							size="icon"
							className="rounded-full active:scale-[0.96]"
							aria-label={t("Queue message")}
							disabled={prompt.attaching}
							onClick={prompt.submit}
						>
							<ArrowUpIcon />
						</Button>
					)}
					{!running && (
						<Button
							size="icon"
							className="rounded-full active:scale-[0.96]"
							aria-label={t("Send")}
							disabled={prompt.empty || prompt.attaching}
							onClick={prompt.submit}
						>
							<ArrowUpIcon />
						</Button>
					)}
				</div>
			</div>
			<GitBranch disabled={running} />
		</div>
	);
}
