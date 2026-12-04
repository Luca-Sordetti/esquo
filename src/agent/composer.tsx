import { Extension } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import { Placeholder, UndoRedo } from "@tiptap/extensions";
import { EditorContent, type JSONContent, useEditor } from "@tiptap/react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open as openFile } from "@tauri-apps/plugin-dialog";
import { LockIcon, RocketIcon, SquareIcon } from "@/components/icons";
import { ArrowUpIcon, BookmarkIcon, BrainIcon, CheckIcon, ChevronDownIcon, LayoutGridIcon, PlusIcon, UsersIcon } from "@/components/icons";
import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { type AgentOptions, type Chat, type Chip, isRunning, type Part, send, stop } from "@/agent/chat";
import { ChipNode } from "@/agent/chip";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { type Attached, api, errorMessage, type Provider, type Reference } from "@/lib/api";
import { useRetained } from "@/hooks/use-retained";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const providers: Record<Provider, string> = { claude: "Claude", codex: "Codex" };
const focuses: { id: AgentOptions["focus"]; label: string }[] = [
	{ id: "layout", label: "Layout" },
	{ id: "style", label: "Style" },
	{ id: "creative", label: "Creative" },
];

type ChatOptions = Pick<Chat, "provider" | "model" | "effort" | "agents">;

function updateChat(patch: Partial<Chat>) {
	useStore.setState((state) => ({ chat: { ...state.chat, ...patch } }));
}

function rememberChoice(provider: Provider, model: string, effort: string) {
	const { settings } = useStore.getState();
	if (!settings) return;
	const next =
		provider === "claude"
			? { ...settings, provider, claudeModel: model, claudeEffort: effort }
			: { ...settings, provider, codexModel: model, codexEffort: effort };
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
					<div className="text-sm font-medium">Parallel agents</div>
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
								{ id: "divide", title: "Divide and conquer", detail: "Agents split the work" },
								{ id: "versions", title: "Build separate versions", detail: "Make variations in parallel" },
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
							<div className="text-sm font-medium">Explore variations one by one</div>
							<div className="text-xs text-muted-foreground">Slower, but explores more deeply</div>
						</div>
						<DropdownMenu>
							<DropdownMenuTrigger render={<Button variant="outline" size="sm" className="w-20 justify-between" />}>
								{agents.explore > 1 ? agents.explore : "Off"}
								<ChevronDownIcon />
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end" className="w-24">
								{[0, 2, 3, 4].map((explore) => (
									<DropdownMenuItem key={explore} onClick={() => set({ explore })}>
										{explore > 1 ? explore : "Off"}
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
		const list = models?.[chat.provider];
		if (!list?.length || list.some((model) => model.id === chat.model)) return;
		const saved = chat.provider === "claude" ? settings?.claudeModel : settings?.codexModel;
		const savedEffort = (chat.provider === "claude" ? settings?.claudeEffort : settings?.codexEffort) ?? "";
		const pick = list.find((model) => model.id === saved) ?? list[0];
		onChange({ model: pick.id, effort: pick.efforts.includes(savedEffort) ? savedEffort : pick.defaultEffort });
	}, [models, chat.provider, chat.model, settings, onChange]);

	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger
					render={<Button variant="ghost" size="sm" className="h-8 min-w-0 shrink gap-1 rounded-full px-2.5 text-muted-foreground" />}
				>
					<span className="truncate">{current?.label ?? `${providers[chat.provider]} default`}</span>
					<ChevronDownIcon />
				</DropdownMenuTrigger>
				<DropdownMenuContent side="top" align="start" className="max-h-80 w-56">
					{(Object.keys(providers) as Provider[]).map((provider, index) => (
						<DropdownMenuGroup key={provider}>
							{index > 0 && <DropdownMenuSeparator />}
							<DropdownMenuLabel>{providers[provider]}</DropdownMenuLabel>
							{models?.[provider].map((model) => (
								<DropdownMenuItem
									key={model.id}
									onClick={() => {
										const effort = model.efforts.includes(chat.effort) ? chat.effort : model.defaultEffort;
										onChange({ provider, model: model.id, effort });
										rememberChoice(provider, model.id, effort);
									}}
								>
									{model.label}
									{chat.provider === provider && chat.model === model.id && <CheckIcon className="ml-auto" />}
								</DropdownMenuItem>
							))}
						</DropdownMenuGroup>
					))}
				</DropdownMenuContent>
			</DropdownMenu>
			{current && current.efforts.length > 0 && (
				<DropdownMenu>
					<DropdownMenuTrigger render={<Button variant="ghost" size="sm" className="h-8 gap-1 rounded-full px-2.5 text-muted-foreground" />}>
						<BrainIcon />
						<span className="capitalize">{chat.effort || current.defaultEffort}</span>
					</DropdownMenuTrigger>
					<DropdownMenuContent side="top" align="start" className="w-40">
						<DropdownMenuGroup>
							<DropdownMenuLabel>Thinking effort</DropdownMenuLabel>
							{current.efforts.map((effort) => (
								<DropdownMenuItem
									key={effort}
									className="capitalize"
									onClick={() => {
										onChange({ effort });
										rememberChoice(chat.provider, chat.model, effort);
									}}
								>
									{effort}
									{(chat.effort || current.defaultEffort) === effort && <CheckIcon className="ml-auto" />}
								</DropdownMenuItem>
							))}
						</DropdownMenuGroup>
					</DropdownMenuContent>
				</DropdownMenu>
			)}
		</>
	);
}

export function Composer() {
	const project = useStore((state) => state.project);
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
	const [attaching, setAttaching] = useState(false);
	const [dragging, setDragging] = useState(false);
	const [empty, setEmpty] = useState(true);
	const submit = useRef(() => undefined as void);
	const dataDir = useStore((state) => state.dataDir);
	const [mention, setMention] = useState<{ from: number; to: number; query: string } | null>(null);
	const [references, setReferences] = useState<Reference[]>([]);
	const [highlight, setHighlight] = useState(0);
	const [previewing, setPreviewing] = useState<Reference | null>(null);
	const shownPreview = useRetained(previewing);
	const picker = useRef<{ move: (step: number) => boolean; pick: () => boolean; close: () => boolean }>({
		move: () => false,
		pick: () => false,
		close: () => false,
	});

	const editor = useEditor({
		extensions: [
			Document,
			Paragraph,
			Text,
			ChipNode,
			UndoRedo,
			Placeholder.configure({ placeholder: "Describe a design or paste a screenshot or video…" }),
			Extension.create({
				name: "submit",
				addKeyboardShortcuts() {
					return {
						Enter: ({ editor }) => {
							if (editor.view.composing) return false;
							if (!picker.current.pick()) submit.current();
							return true;
						},
						Tab: () => picker.current.pick(),
						ArrowDown: () => picker.current.move(1),
						ArrowUp: () => picker.current.move(-1),
						Escape: () => picker.current.close(),
						"Shift-Enter": ({ editor }) => editor.commands.splitBlock(),
					};
				},
			}),
		],
		editorProps: {
			attributes: {
				spellcheck: "false",
				autocorrect: "off",
				autocapitalize: "off",
				class: "max-h-48 min-h-14 overflow-x-hidden overflow-y-auto px-1 py-1 text-[15px] leading-relaxed break-words outline-none select-text [scrollbar-width:none]",
			},
			handlePaste: (_view, event) => {
				const files = [...(event.clipboardData?.files ?? [])].filter((file) => file.type.startsWith("image/") || file.type.startsWith("video/"));
				if (files.length === 0 || !project) return false;
				attach(files.map(async (file) => ({ ...(await api.attachFile(project.id, file)), name: file.name || "Pasted image.png" })));
				return true;
			},
		},
		onUpdate: ({ editor }) => {
			setEmpty(editor.isEmpty);
			const key = `draft:${useStore.getState().chat.id}`;
			try {
				if (editor.isEmpty) localStorage.removeItem(key);
				else localStorage.setItem(key, JSON.stringify(editor.getJSON()));
			} catch {
				return;
			}
		},
		onTransaction: ({ editor }) => {
			const { from, empty: collapsed } = editor.state.selection;
			const before = collapsed ? editor.state.doc.textBetween(Math.max(0, from - 40), from, "\n", "\uFFFC") : "";
			const match = /(?:^|\s)@([\w-]*)$/.exec(before);
			setMention((current) => {
				if (!match) return null;
				if (current?.query !== match[1].toLowerCase()) setHighlight(0);
				return { from: from - match[1].length - 1, to: from, query: match[1].toLowerCase() };
			});
		},
	});

	useEffect(() => {
		if (!editor) return;
		let draft: JSONContent | null = null;
		try {
			draft = JSON.parse(localStorage.getItem(`draft:${chatId}`) ?? "null");
		} catch {
			draft = null;
		}
		editor.commands.setContent(draft ?? "", { emitUpdate: false });
		setEmpty(editor.isEmpty);
	}, [editor, chatId]);

	const mentionOpen = mention !== null;
	useEffect(() => {
		if (!mentionOpen) return;
		api.listReferences()
			.then((items) => setReferences(items.filter((item) => item.scope === "global" || item.project === project?.id)))
			.catch(() => setReferences([]));
	}, [mentionOpen, project?.id]);

	const matches = mention
		? references.filter((item) => (item.note || "Reference").toLowerCase().includes(mention.query) || item.id.startsWith(mention.query)).slice(0, 6)
		: [];

	function insertReference(reference: Reference) {
		if (!editor || !mention) return;
		const image = reference.files.find((file) => !file.endsWith(".html"));
		const chip: Chip = {
			kind: "reference",
			id: reference.id,
			name: reference.note.trim().slice(0, 40) || "Reference",
			image: image ? `${dataDir}/taste/references/${image}` : null,
		};
		editor
			.chain()
			.focus()
			.deleteRange({ from: mention.from, to: mention.to })
			.insertContent([
				{ type: "chip", attrs: { chip } },
				{ type: "text", text: " " },
			])
			.run();
		setMention(null);
	}

	picker.current = {
		move: (step) => {
			if (matches.length === 0) return false;
			setHighlight((index) => (index + step + matches.length) % matches.length);
			return true;
		},
		pick: () => {
			const chosen = matches[highlight];
			if (!chosen) return false;
			insertReference(chosen);
			return true;
		},
		close: () => {
			if (!mention) return false;
			setMention(null);
			return true;
		},
	};

	async function attach(uploads: Promise<Attached & { name: string }>[]) {
		setAttaching(true);
		try {
			const files = await Promise.all(uploads);
			const content = files.flatMap((file) => [
				{ type: "chip", attrs: { chip: { kind: "file", path: file.path, name: file.name, size: file.size } satisfies Chip } },
				{ type: "text", text: " " },
			]);
			editor?.chain().focus().insertContent(content).run();
		} catch (error) {
			toast.add({ title: "Could not attach the file", description: errorMessage(error), type: "error" });
		} finally {
			setAttaching(false);
		}
	}

	const attachPaths = useRef<(paths: string[]) => void>(() => undefined);
	attachPaths.current = (paths) => {
		if (!project) return;
		attach(paths.map(async (path) => ({ ...(await api.attachPath(project.id, path)), name: path.split("/").pop() ?? "file" })));
	};

	submit.current = () => {
		if (!editor || running) return;
		const parts: Part[] = [];
		editor.state.doc.forEach((paragraph, _offset, index) => {
			if (index > 0) parts.push({ type: "text", text: "\n" });
			paragraph.forEach((child) => {
				if (child.isText) parts.push({ type: "text", text: child.text ?? "" });
				if (child.type.name === "chip") parts.push({ type: "chip", ...(child.attrs.chip as Chip) });
			});
		});
		if (!parts.some((part) => part.type === "chip" || part.text.trim())) return;
		editor.commands.clearContent(true);
		send(parts);
	};

	useEffect(() => {
		const unlisten = getCurrentWebview().onDragDropEvent(({ payload }) => {
			setDragging(payload.type === "enter" || payload.type === "over");
			if (payload.type === "drop") attachPaths.current(payload.paths);
		});
		return () => {
			unlisten.then((stopListening) => stopListening());
		};
	}, []);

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
		<div className="relative p-4 pt-0">
			{mention && (
				<div className="absolute right-3 bottom-full left-3 mb-2 flex flex-col gap-0.5 rounded-xl border bg-popover p-1 shadow-lg animate-in fade-in-0 slide-in-from-bottom-1 duration-150">
					<div className="flex justify-between px-2 pt-1 pb-0.5 text-xs text-muted-foreground">
						<span>References</span>
						<span>Right-click to preview</span>
					</div>
					{matches.length === 0 && (
						<p className="px-2 pb-1.5 text-sm text-muted-foreground">
							{references.length === 0 ? "No references yet. Add some in Settings › Learn design." : "No matching reference."}
						</p>
					)}
					{matches.map((reference, index) => {
						const image = reference.files.find((file) => !file.endsWith(".html"));
						return (
							<button
								key={reference.id}
								type="button"
								onMouseDown={(event) => {
									event.preventDefault();
									if (event.button === 0) insertReference(reference);
								}}
								onContextMenu={(event) => {
									event.preventDefault();
									setPreviewing(reference);
								}}
								onMouseEnter={() => setHighlight(index)}
								className={cn("flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left", index === highlight && "bg-muted")}
							>
								{image ? (
									<img
										src={convertFileSrc(`${dataDir}/taste/references/${image}`)}
										alt=""
										className="h-8 w-11 shrink-0 rounded object-cover"
									/>
								) : (
									<span className="flex h-8 w-11 shrink-0 items-center justify-center rounded bg-muted">
										<BookmarkIcon className="size-3.5 text-muted-foreground" />
									</span>
								)}
								<span className="flex min-w-0 flex-col">
									<span className="truncate text-sm">{reference.note || "Reference"}</span>
									<span className="text-xs text-muted-foreground">
										{reference.files.length === 1 ? "1 screen" : `${reference.files.length} screens`}
										{reference.scope === "project" && " · this project"}
									</span>
								</span>
							</button>
						);
					})}
				</div>
			)}
			<Dialog open={previewing !== null} onOpenChange={(open) => !open && setPreviewing(null)}>
				<DialogContent className="grid-rows-[auto_minmax(0,1fr)_auto] gap-3 p-3 h-[min(56rem,calc(100dvh-4rem))] w-[min(64rem,calc(100vw-4rem))] max-w-none sm:max-w-none">
					{shownPreview && (
						<>
							<DialogTitle className="truncate pr-8 text-sm">{shownPreview.note || "Reference"}</DialogTitle>
							<div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
								{shownPreview.files
									.filter((file) => !file.endsWith(".html"))
									.map((file) => (
										<img
											key={file}
											src={convertFileSrc(`${dataDir}/taste/references/${file}`)}
											alt=""
											loading="lazy"
											className="w-full rounded-lg border object-contain"
										/>
									))}
							</div>
							<DialogFooter className="-mx-3 -mb-3 p-3">
								<Button
									disabled={!mention}
									onClick={() => {
										insertReference(shownPreview);
										setPreviewing(null);
									}}
								>
									Use reference
								</Button>
							</DialogFooter>
						</>
					)}
				</DialogContent>
			</Dialog>
			<div
				className={cn(
					"flex flex-col gap-2 rounded-composer border bg-background p-3 shadow-sm transition-colors focus-within:border-ring/40 dark:bg-card dark:shadow-black/40",
					dragging && "border-primary/60 bg-primary/5",
				)}
			>
				<EditorContent editor={editor} />
				<div className="flex min-w-0 items-center gap-1">
					<Button
						variant="ghost"
						size="icon"
						aria-label="Attach files"
						className="rounded-full"
						disabled={attaching}
						onClick={async () => {
							const paths = await openFile({ multiple: true });
							if (paths) attachPaths.current(paths);
						}}
					>
						{attaching ? <Spinner /> : <PlusIcon className="size-4.5" />}
					</Button>
					<AgentsPicker agents={options.agents} onChange={updateChat} />
					<div className="min-w-0 flex-1" />
					<ModelPicker chat={options} onChange={updateChat} />
					{running ? (
						<Button size="icon" variant="secondary" className="rounded-full" aria-label="Stop" onClick={stop}>
							<SquareIcon />
						</Button>
					) : (
						<Button
							size="icon"
							className="rounded-full active:scale-[0.96]"
							aria-label="Send"
							disabled={empty || attaching}
							onClick={() => submit.current()}
						>
							<ArrowUpIcon />
						</Button>
					)}
				</div>
			</div>
		</div>
	);
}
