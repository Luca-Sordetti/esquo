import { frameContent, localBounds } from "@/canvas/geometry";
import type { JSONContent } from "@tiptap/react";
import { listen } from "@tauri-apps/api/event";
import { memo, useEffect, useState } from "react";
import { create } from "zustand";
import { isRunning, newChat, type Part, send } from "@/agent/chat";
import { ChipView } from "@/agent/chip";
import { usePrompt } from "@/agent/prompt";
import { CheckIcon, PencilIcon, PlusIcon, Trash2Icon, Undo2Icon, XIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api";
import { loadChat, pageOf, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

type Reply = { id: string; author: "agent" | "user"; parts: Part[]; created: number };
export type Comment = {
	id: string;
	root: string;
	node: string;
	mobile: boolean;
	dx: number;
	dy: number;
	parts: Part[];
	created: number;
	author?: "agent";
	resolved?: boolean;
	unseen?: boolean;
	replies?: Reply[];
};
type Anchor = Pick<Comment, "root" | "node" | "mobile" | "dx" | "dy">;

export const useComments = create<{
	project: string;
	list: Comment[];
	active: boolean;
	draft: Anchor | null;
	open: string | null;
	editing: string | null;
	working: boolean;
}>(() => ({
	project: "",
	list: [],
	active: false,
	draft: null,
	open: null,
	editing: null,
	working: false,
}));

function save(list: Comment[]) {
	useComments.setState({ list });
	api.saveComments(useComments.getState().project, list).catch(() => undefined);
}

export function toggleComments(active = !useComments.getState().active) {
	useComments.setState({ active, draft: null, open: null, editing: null });
}

async function sendComments() {
	const open = useComments.getState().list.filter((comment) => !comment.resolved);
	const { snapshot, project, chat } = useStore.getState();
	if (open.length === 0 || !project || useComments.getState().working) return;
	const parts: Part[] = [
		{
			type: "text",
			text: "Address each of these comment threads on the canvas. The user reads your answers only in the threads, never in this chat, so write everything they should know in the thread with the comments tool: reply and resolve the threads you addressed, and reply without resolving when you need their input (plain text, no fenced blocks). For a new issue on another layer, ask on that layer. End this chat with one short sentence.",
		},
	];
	open.forEach((comment, index) => {
		const node = snapshot.nodes.get(comment.node);
		parts.push({ type: "text", text: `\n${index + 1}. Thread ${comment.id} on ` });
		if (node) parts.push({ type: "chip", kind: "node", id: comment.node, name: node.name || node.text?.slice(0, 32) || `<${node.tag}>` });
		parts.push(
			{ type: "text", text: `${comment.mobile ? " (on the mobile layout)" : ""}\n${comment.author === "agent" ? "You asked" : "User"}: ` },
			...comment.parts,
		);
		for (const reply of comment.replies ?? []) parts.push({ type: "text", text: `\n${reply.author === "agent" ? "You" : "User"}: ` }, ...reply.parts);
	});
	toggleComments(false);
	useComments.setState({ working: true });
	try {
		const loaded = await loadChat(project.id, "comments").catch(() => ({ ...newChat(chat), id: "comments", title: t("Comments") }));
		const target = { ...loaded, agents: { ...loaded.agents, count: 1, explore: 0 } };
		if (!isRunning(target)) await send(parts, target);
	} finally {
		useComments.setState({ working: false });
	}
}

export const CommentPins = memo(function CommentPins({ page, projectId }: { page: string; projectId: string }) {
	const snapshot = useStore((state) => state.snapshot);
	const list = useComments((state) => state.list);
	const draft = useComments((state) => state.draft);
	const openId = useComments((state) => state.open);
	const editing = useComments((state) => state.editing);
	const active = useComments((state) => state.active);
	const [points, setPoints] = useState<Record<string, { x: number; y: number }>>({});
	const open = list.filter((comment) => !comment.resolved);
	const shown = list.filter((comment) => !comment.resolved || comment.unseen || active || comment.id === openId);
	const pins = [...shown, ...(draft ? [{ ...draft, id: "draft", parts: [], created: 0 }] : [])].filter(
		(comment) => snapshot.nodes.has(comment.root) && pageOf(snapshot, comment.root) === page,
	);

	useEffect(() => {
		useComments.setState({ project: projectId, list: [], draft: null, open: null });
		const load = () =>
			api
				.listComments<Comment & { text?: string }>(projectId)
				.then(
					(saved) =>
						useComments.getState().project === projectId &&
						useComments.setState({
							list: saved.map(({ text, ...comment }) => ({ ...comment, parts: comment.parts ?? [{ type: "text", text: text ?? "" }] })),
						}),
				)
				.catch(() => undefined);
		load();
		const stop = listen<{ project: string }>("comments-changed", ({ payload }) => payload.project === projectId && load());
		return () => {
			stop.then((unlisten) => unlisten());
		};
	}, [projectId]);

	useEffect(() => {
		const measure = () => {
			const next: Record<string, { x: number; y: number }> = {};
			for (const comment of pins) {
				const wrapper = document.querySelector<HTMLElement>(comment.mobile ? `[data-mobile="${comment.root}"]` : `[data-frame="${comment.root}"]`);
				if (!wrapper) continue;
				const element = frameContent(comment.root, comment.mobile)?.querySelector(`[data-id="${CSS.escape(comment.node)}"]`);
				const rect = element && localBounds(element);
				next[comment.id] = { x: wrapper.offsetLeft + (rect?.left ?? 0) + comment.dx, y: wrapper.offsetTop + (rect?.top ?? 0) + comment.dy };
			}
			setPoints(next);
		};
		const frame = requestAnimationFrame(measure);
		const timer = setTimeout(measure, 400);
		return () => {
			cancelAnimationFrame(frame);
			clearTimeout(timer);
		};
	}, [snapshot, list, draft, page]);

	return pins.map((comment) => {
		const point = points[comment.id];
		if (!point) return null;
		const pending = comment.id === "draft";
		const expanded = pending || openId === comment.id;
		const number = open.indexOf(comment as Comment) + 1;
		let label = number ? t("Comment {number}", { number }) : t("Resolved comment");
		if (pending) label = t("New comment");
		return (
			<div
				key={comment.id}
				className="absolute z-20 flex origin-top-left items-start gap-2"
				style={{ left: point.x, top: point.y, transform: "scale(calc(1 / var(--zoom)))" }}
				onPointerDown={(event) => event.stopPropagation()}
				onContextMenu={(event) => event.stopPropagation()}
			>
				<button
					type="button"
					aria-label={label}
					aria-expanded={expanded}
					onClick={() => {
						if (pending) return;
						useComments.setState({ open: expanded ? null : comment.id, editing: null });
						if ((comment as Comment).unseen) save(list.map((item) => (item.id === comment.id ? { ...item, unseen: false } : item)));
					}}
					className={cn(
						"flex size-7 -translate-y-full items-center justify-center rounded-full rounded-bl-none text-xs font-semibold shadow-md ring-2 ring-background",
						(comment as Comment).resolved ? "bg-muted text-muted-foreground" : "bg-primary text-primary-foreground",
					)}
				>
					{pending && <PlusIcon className="size-3.5" />}
					{!pending && (comment as Comment).resolved && <CheckIcon className="size-3.5" />}
					{!pending && !(comment as Comment).resolved && number}
				</button>
				{expanded && (
					<div className="-mt-7 w-80 rounded-xl border bg-popover p-2 text-sm text-popover-foreground shadow-lg">
						{pending && draft && <CommentEditor anchor={draft} />}
						{!pending && editing === comment.id && <CommentEditor anchor={comment} comment={comment as Comment} />}
						{!pending && editing !== comment.id && (
							<div className="flex flex-col gap-2">
								<div className="flex items-start gap-1">
									<div className="min-w-0 flex-1 px-1 py-0.5">
										{comment.author === "agent" && <p className="text-xs font-medium text-muted-foreground">{t("Agent")}</p>}
										<p
											className="break-words whitespace-pre-wrap select-text"
											onDoubleClick={() => comment.author !== "agent" && useComments.setState({ editing: comment.id })}
										>
											{comment.parts.map((part, index) =>
												part.type === "text" ? <span key={index}>{part.text}</span> : <ChipView key={index} chip={part} />,
											)}
										</p>
									</div>
									<Button
										variant="ghost"
										size="icon-xs"
										aria-label={(comment as Comment).resolved ? t("Reopen thread") : t("Resolve thread")}
										onClick={() => save(list.map((item) => (item.id === comment.id ? { ...item, resolved: !item.resolved } : item)))}
									>
										{(comment as Comment).resolved ? <Undo2Icon /> : <CheckIcon />}
									</Button>
									{comment.author !== "agent" && (
										<Button
											variant="ghost"
											size="icon-xs"
											aria-label={t("Edit comment")}
											onClick={() => useComments.setState({ editing: comment.id })}
										>
											<PencilIcon />
										</Button>
									)}
									<Button
										variant="ghost"
										size="icon-xs"
										aria-label={t("Delete thread")}
										onClick={() => save(list.filter((item) => item.id !== comment.id))}
									>
										<Trash2Icon />
									</Button>
								</div>
								{comment.replies?.map((reply) => (
									<div key={reply.id} className="border-t px-1 pt-2">
										<p className="text-xs font-medium text-muted-foreground">{reply.author === "agent" ? t("Agent") : t("You")}</p>
										<p className="break-words whitespace-pre-wrap select-text">
											{reply.parts.map((part, index) =>
												part.type === "text" ? <span key={index}>{part.text}</span> : <ChipView key={index} chip={part} />,
											)}
										</p>
									</div>
								))}
								<div className="border-t pt-2">
									<CommentEditor anchor={comment} replyTo={comment as Comment} />
								</div>
							</div>
						)}
					</div>
				)}
			</div>
		);
	});
});

function CommentEditor({ anchor, comment, replyTo }: { anchor: Anchor; comment?: Comment; replyTo?: Comment }) {
	const cancel = () => {
		useComments.setState(comment || replyTo ? { editing: null, open: null } : { draft: null });
		return true;
	};
	const prompt = usePrompt({
		placeholder: replyTo ? t("Reply…") : t("Tell the agent what to change, or paste an image…"),
		draftKey: null,
		className: "min-h-10 text-sm",
		onEscape: cancel,
		onSubmit: (parts) => {
			const { list } = useComments.getState();
			if (replyTo) {
				const reply: Reply = { id: crypto.randomUUID(), author: "user", parts, created: Date.now() };
				save(list.map((item) => (item.id === replyTo.id ? { ...item, resolved: false, replies: [...(item.replies ?? []), reply] } : item)));
				return true;
			}
			save(
				comment
					? list.map((item) => (item.id === comment.id ? { ...item, parts } : item))
					: [...list, { ...anchor, id: crypto.randomUUID(), parts, created: Date.now() }],
			);
			cancel();
			return true;
		},
	});

	useEffect(() => {
		const { editor } = prompt;
		if (!editor) return;
		if (comment) {
			const paragraphs: JSONContent[][] = [[]];
			for (const part of comment.parts) {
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
			editor.commands.setContent({ type: "doc", content: paragraphs.map((content) => ({ type: "paragraph", content })) });
		}
		if (!replyTo) editor.commands.focus("end");
	}, [prompt.editor]);

	return (
		<div ref={prompt.zone} className={cn("relative flex flex-col gap-1 rounded-lg transition-colors", prompt.dragging && "bg-primary/5")}>
			{prompt.overlays}
			{prompt.content}
			<div className="flex items-center gap-1">
				{prompt.attachButton}
				<div className="flex-1" />
				{!replyTo && (
					<Button type="button" variant="ghost" size="sm" onClick={cancel}>
						{t("Cancel")}
					</Button>
				)}
				<Button type="button" size="sm" disabled={prompt.empty || prompt.attaching} onClick={prompt.submit}>
					{comment && t("Save")}
					{!comment && replyTo && t("Reply")}
					{!comment && !replyTo && t("Comment")}
				</Button>
			</div>
		</div>
	);
}

export function CommentBar() {
	const count = useComments((state) => state.list.filter((comment) => !comment.resolved).length);
	const active = useComments((state) => state.active);
	const working = useComments((state) => state.working);
	if (!active && count === 0 && !working) return null;
	return (
		<div className="absolute bottom-4 left-1/2 z-10 flex h-9 -translate-x-1/2 transform-gpu items-center gap-1 rounded-full border bg-background pr-1 pl-3 text-sm whitespace-nowrap dark:bg-card">
			<span className="flex items-center gap-2 pr-1 text-muted-foreground">
				{working && <Spinner className="size-3.5" />}
				{working && t("Agent is on your comments")}
				{!working && count === 0 && t("Click an element to comment")}
				{!working && count === 1 && t("1 comment")}
				{!working && count > 1 && t("{count} comments", { count })}
			</span>
			{!working && count > 0 && (
				<Button size="sm" className="rounded-full" onClick={sendComments}>
					{t("Send to agent")}
				</Button>
			)}
			{active && (
				<Button
					variant="ghost"
					size="icon-sm"
					className="rounded-full text-muted-foreground"
					aria-label={t("Exit comment mode")}
					onClick={() => toggleComments(false)}
				>
					<XIcon />
				</Button>
			)}
		</div>
	);
}
