import {
	CameraIcon,
	DownloadIcon,
	FileCodeIcon,
	LinkIcon,
	PencilIcon,
	FolderTreeIcon,
	GlobeIcon,
	LocateFixedIcon,
	MessageSquarePlusIcon,
	EyeIcon,
	ImageIcon,
	PaletteIcon,
	PenToolIcon,
	ScanSearchIcon,
	Undo2Icon,
	WrenchIcon,
} from "@/components/icons";
import { BookOpenIcon, BookmarkIcon, BrainIcon, ChevronRightIcon, SearchIcon, SparklesIcon, UsersIcon } from "@/components/icons";
import { type ComponentType, memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { agentColors, type Run, type Turn } from "@/agent/chat";
import { ChipView } from "@/agent/chip";
import { mainPrompt } from "@/agent/prompt";
import { Markdown } from "@/agent/markdown";
import { restoreCheckpoint } from "@/canvas/actions";
import { useCollab } from "@/canvas/collab";
import { Logo } from "@/components/logo";
import { ArrowDownIcon } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

const tools: Record<string, { icon: ComponentType<{ className?: string }>; label: string }> = {
	get_document: { icon: ScanSearchIcon, label: t("Read the canvas") },
	edit_document: { icon: PenToolIcon, label: t("Edited the design") },
	generate_image: { icon: ImageIcon, label: t("Generated an image") },
	read_skill: { icon: BookOpenIcon, label: t("Read skill") },
	get_style: { icon: PaletteIcon, label: t("Looked at styles") },
	read_memory: { icon: SparklesIcon, label: t("Recalled your taste") },
	remember: { icon: BookmarkIcon, label: t("Noted a preference") },
	view_reference: { icon: EyeIcon, label: t("Studied a reference") },
	view_frame: { icon: CameraIcon, label: t("Checked the result") },
	codebase_tree: { icon: FolderTreeIcon, label: t("Explored the code") },
	read_code: { icon: FileCodeIcon, label: t("Read code") },
	write_code: { icon: PencilIcon, label: t("Wrote code") },
	link_screen: { icon: LinkIcon, label: t("Linked a screen to its code") },
	export: { icon: DownloadIcon, label: t("Exported") },
	comments: { icon: MessageSquarePlusIcon, label: t("Handled comments") },
	delegate: { icon: UsersIcon, label: t("Briefed the agents") },
	WebFetch: { icon: GlobeIcon, label: t("Opened a page") },
	WebSearch: { icon: SearchIcon, label: t("Searched the web") },
};

const examples = [
	t("Design a landing page for a coffee subscription"),
	t("Create a mobile onboarding flow in three screens"),
	t("Build an analytics dashboard for a SaaS"),
];

const TurnView = memo(function TurnView({ turn, distant, restorable }: { turn: Turn; distant: boolean; restorable: boolean }) {
	const [open, setOpen] = useState(false);
	const [now, setNow] = useState(Date.now());
	const running = turn.runs.some((run) => run.running);
	const multiple = turn.runs.length > 1;
	const following = useStore((state) => state.following);

	useEffect(() => {
		if (!running) return;
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, [running]);

	const started = Math.min(...turn.runs.map((run) => run.started));
	const ended = running ? now : Math.max(...turn.runs.map((run) => run.ended ?? run.started));
	const seconds = Math.max(0, Math.round((ended - started) / 1000));
	const duration = seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`;
	const steps = turn.runs
		.flatMap((run) => run.steps.map((step, index) => ({ step, run, order: step.at ?? run.started + index })))
		.sort((a, b) => a.order - b.order);
	const work = steps.filter(({ step }) => step.kind === "tool" || step.kind === "thinking");
	const replies = steps.filter(({ step }) => step.kind === "text" || step.kind === "error" || step.kind === "steer");
	const thinking = turn.runs.filter((run) => run.liveThinking);
	const expandable = work.length > 0 || thinking.length > 0;
	const lastTool = work.findLast(({ step }) => step.kind === "tool");
	const status = thinking.length > 0 || !lastTool ? t("Thinking") : (tools[lastTool.step.name ?? ""]?.label ?? t("Working"));
	const label = (run: Run) => (run.label === "Lead" ? t("Lead") : run.label);
	const agent = (run: Run) =>
		multiple && <span className={cn("shrink-0 font-medium", agentColors[(run.slot ?? 0) % agentColors.length].text)}>{label(run)}</span>;

	return (
		<div className={cn("group/turn flex flex-col gap-3", distant && "[contain-intrinsic-size:auto_10rem] [content-visibility:auto]")}>
			<div className="ml-8 max-w-[calc(100%-2rem)] min-w-0 self-end rounded-2xl bg-bubble px-4 py-2.5 text-[15px] break-words leading-relaxed whitespace-pre-wrap select-text animate-in fade-in-0 slide-in-from-bottom-1 duration-200 ease-out">
				{turn.parts.map((part, index) => (part.type === "text" ? <span key={index}>{part.text}</span> : <ChipView key={index} chip={part} />))}
			</div>
			<div className="flex flex-col gap-2 animate-in fade-in-0 slide-in-from-bottom-1 duration-200 ease-out">
				{replies.map(({ step, run }) =>
					step.kind === "steer" ? (
						<div
							key={step.id}
							className="ml-8 max-w-[calc(100%-2rem)] min-w-0 self-end rounded-2xl bg-bubble px-4 py-2.5 text-[15px] break-words leading-relaxed whitespace-pre-wrap select-text animate-in fade-in-0 slide-in-from-bottom-1 duration-200 ease-out"
						>
							{(step.parts ?? [{ type: "text", text: step.text }]).map((part, index) =>
								part.type === "text" ? <span key={index}>{part.text}</span> : <ChipView key={index} chip={part} />,
							)}
						</div>
					) : (
						<div key={step.id} className="flex flex-col gap-1">
							{multiple && <div className="text-xs">{agent(run)}</div>}
							{step.kind === "error" ? (
								<div className="rounded-lg border border-destructive/40 px-3 py-2 text-sm text-destructive select-text">{step.text}</div>
							) : (
								<Markdown text={step.text} />
							)}
						</div>
					),
				)}
				{turn.runs
					.filter((run) => run.live)
					.map((run) => (
						<div key={run.id} className="flex flex-col gap-1">
							{multiple && <div className="text-xs">{agent(run)}</div>}
							<Markdown text={run.live} />
						</div>
					))}
				{turn.runs.length > 0 && (
					<div className="flex flex-col">
						<div className="flex min-w-0 items-center gap-1.5">
							<button
								type="button"
								aria-expanded={expandable ? open : undefined}
								disabled={!expandable}
								onClick={() => setOpen(!open)}
								className="flex min-w-0 items-center gap-1.5 text-sm whitespace-nowrap text-muted-foreground transition-colors enabled:hover:text-foreground"
							>
								{multiple && (
									<span className="flex -space-x-1">
										{turn.runs.map((run) => (
											<span
												key={run.id}
												className={cn(
													"size-2 rounded-full ring-2 ring-sidebar",
													agentColors[(run.slot ?? 0) % agentColors.length].bg,
													run.running && "animate-pulse",
												)}
											/>
										))}
									</span>
								)}
								{running ? (
									<>
										<span className="text-shimmer font-medium">
											{multiple
												? t("{count} agents working…", { count: turn.runs.filter((run) => run.running).length })
												: t("{status}…", { status })}
										</span>
										<span className="tabular-nums">{duration}</span>
									</>
								) : (
									<span>
										{multiple
											? t("{count} agents worked for {duration}", { count: turn.runs.length, duration })
											: t("Worked for {duration}", { duration })}
									</span>
								)}
								{expandable && <ChevronRightIcon className={cn("size-3 transition-transform duration-200", open && "rotate-90")} />}
							</button>
							{turn.runs
								.filter((run) => run.running)
								.map((run) => {
									const color = agentColors[(run.slot ?? 0) % agentColors.length];
									const active = following === run.id;
									return (
										<Tooltip key={run.id}>
											<TooltipTrigger
												render={
													<button
														type="button"
														aria-label={t("Follow {agent}", { agent: label(run) })}
														aria-pressed={active}
														onClick={() => {
															useCollab.setState({ following: null });
															useStore.setState({ following: active ? null : run.id });
														}}
														className={cn(
															"flex size-5 shrink-0 items-center justify-center rounded-full transition-colors",
															active ? cn(color.bg, "text-black") : cn(color.text, "hover:bg-muted"),
														)}
													/>
												}
											>
												<LocateFixedIcon filled={active} className="size-3" />
											</TooltipTrigger>
											<TooltipContent>
												{active ? t("Stop following") : t("Follow {agent} on the canvas", { agent: label(run) })}
											</TooltipContent>
										</Tooltip>
									);
								})}
							{restorable && !running && (
								<Tooltip>
									<TooltipTrigger
										render={
											<button
												type="button"
												aria-label={t("Restore the design to before this message")}
												onClick={() => restoreCheckpoint(turn.id, null)}
												className="ml-auto flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-[opacity,color,background-color] group-hover/turn:opacity-100 hover:bg-muted hover:text-foreground focus-visible:opacity-100"
											/>
										}
									>
										<Undo2Icon className="size-3.5" />
									</TooltipTrigger>
									<TooltipContent>{t("Restore the design to before this message")}</TooltipContent>
								</Tooltip>
							)}
						</div>
						<div
							className={cn(
								"grid transition-[grid-template-rows] duration-200 ease-out",
								open && expandable ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
							)}
						>
							<div className="overflow-hidden">
								<div className="mt-2 ml-1.5 flex flex-col gap-1.5 border-l pl-3">
									{work.map(({ step, run }) => {
										if (step.kind === "thinking") {
											return (
												<div key={step.id} className="flex gap-2 text-xs text-muted-foreground animate-in fade-in-0 duration-200">
													<BrainIcon className="mt-0.5 size-3 shrink-0" />
													<p className="line-clamp-4 whitespace-pre-wrap">
														{agent(run)} {step.text}
													</p>
												</div>
											);
										}
										const tool = tools[step.name ?? ""] ?? { icon: WrenchIcon, label: step.name ?? t("Tool") };
										return (
											<div key={step.id} className="flex items-center gap-2 text-xs animate-in fade-in-0 duration-200">
												<tool.icon className="size-3 shrink-0 text-muted-foreground" />
												{agent(run)}
												<span className="shrink-0">{tool.label}</span>
												{step.text && <span className="truncate text-muted-foreground">{step.text}</span>}
											</div>
										);
									})}
									{thinking.map((run) => (
										<div key={run.id} className="flex gap-2 text-xs text-muted-foreground">
											<BrainIcon className="mt-0.5 size-3 shrink-0 animate-pulse" />
											<p className="line-clamp-4 whitespace-pre-wrap">
												{agent(run)} {run.liveThinking}
											</p>
										</div>
									))}
								</div>
							</div>
						</div>
					</div>
				)}
			</div>
		</div>
	);
});

export function Messages() {
	const turns = useStore((state) => state.chat.turns);
	const list = useRef<HTMLDivElement>(null);
	const pinned = useRef(true);
	const last = turns.at(-1);
	const tail = last?.runs.map((run) => run.steps.length + run.live.length + run.liveThinking.length).join();

	const chatId = useStore((state) => state.chat.id);
	const projectId = useStore((state) => state.project?.id);
	const lastRunning = last?.runs.some((run) => run.running) ?? false;
	const [kept, setKept] = useState<Set<string>>(new Set());
	const [away, setAway] = useState(false);
	const jumping = useRef(false);

	useEffect(() => {
		if (!projectId || lastRunning) return;
		api.listCheckpoints(projectId)
			.then((list) => setKept(new Set(list.map((checkpoint) => checkpoint.id))))
			.catch(() => undefined);
	}, [projectId, chatId, turns.length, lastRunning]);

	useLayoutEffect(() => {
		pinned.current = true;
		setAway(false);
	}, [turns.length, chatId]);

	useEffect(() => {
		const element = list.current;
		if (!element) return;
		const observer = new ResizeObserver(() => {
			if (pinned.current) element.scrollTop = element.scrollHeight;
		});
		observer.observe(element);
		for (const child of element.children) observer.observe(child);
		return () => observer.disconnect();
	}, [turns.length, chatId]);

	useLayoutEffect(() => {
		const element = list.current;
		if (element && pinned.current) element.scrollTop = element.scrollHeight;
	}, [turns.length, tail, chatId]);

	if (turns.length === 0) {
		const blank = useStore.getState().snapshot.roots.length === 0;
		return (
			<div className="flex flex-1 flex-col justify-end gap-3 px-6 pb-4 animate-in fade-in-0 duration-300">
				<Logo className="size-6 text-muted-foreground" />
				<div>
					<div className="text-[15px] font-medium">{t("What should we design?")}</div>
					<p className="text-sm text-muted-foreground">
						{blank
							? t("Plan, research or brief first: the canvas opens with the first frame.")
							: t("The canvas updates live while the agent works.")}
					</p>
				</div>
				<div className="flex flex-col gap-1.5">
					{examples.map((example) => (
						<button
							key={example}
							type="button"
							onClick={() => mainPrompt.editor?.chain().setContent(example).focus("end").run()}
							className="rounded-xl border px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
						>
							{example}
						</button>
					))}
				</div>
			</div>
		);
	}

	return (
		<div className="relative flex min-h-0 flex-1 flex-col">
			<div
				ref={list}
				onScroll={(event) => {
					const element = event.currentTarget;
					const bottom = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
					if (jumping.current && !bottom) return;
					jumping.current = false;
					pinned.current = bottom;
					setAway(!bottom);
				}}
				onWheel={() => (jumping.current = false)}
				onPointerDown={() => (jumping.current = false)}
				className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 pt-6 pb-4 contain-content [scrollbar-width:none]"
			>
				{turns.map((turn, index) => (
					<TurnView key={turn.id} turn={turn} distant={index < turns.length - 3} restorable={kept.has(turn.id)} />
				))}
			</div>
			<button
				type="button"
				aria-label={t("Scroll to bottom")}
				tabIndex={away ? 0 : -1}
				onClick={() => {
					const element = list.current;
					if (!element) return;
					pinned.current = true;
					jumping.current = true;
					setAway(false);
					element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
				}}
				className={cn(
					"absolute bottom-3 left-1/2 flex size-8 -translate-x-1/2 items-center justify-center rounded-full border bg-background text-foreground shadow-sm transition-[opacity,translate,background-color] duration-200 ease-out hover:bg-muted [&_svg]:size-4",
					away ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-1 opacity-0",
				)}
			>
				<ArrowDownIcon />
			</button>
		</div>
	);
}
