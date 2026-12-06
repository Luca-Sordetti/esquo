import type { JSONContent } from "@tiptap/react";
import { memo, useEffect, useState } from "react";
import { create } from "zustand";
import { isRunning, type Part, send } from "@/agent/chat";
import { ChipView } from "@/agent/chip";
import { usePrompt } from "@/agent/prompt";
import { PencilIcon, PlusIcon, Trash2Icon, XIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { pageOf, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export type Comment = { id: string; root: string; node: string; mobile: boolean; dx: number; dy: number; parts: Part[]; created: number };
type Anchor = Pick<Comment, "root" | "node" | "mobile" | "dx" | "dy">;

export const useComments = create<{ project: string; list: Comment[]; active: boolean; draft: Anchor | null; open: string | null; editing: string | null }>(
	() => ({
		project: "",
		list: [],
		active: false,
		draft: null,
		open: null,
		editing: null,
	}),
);

function save(list: Comment[]) {
	useComments.setState({ list });
	api.saveComments(useComments.getState().project, list).catch(() => undefined);
}

export function toggleComments(active = !useComments.getState().active) {
	useComments.setState({ active, draft: null, open: null, editing: null });
}

async function sendComments() {
	const { list } = useComments.getState();
	const { snapshot, chat } = useStore.getState();
	if (list.length === 0 || isRunning(chat)) return;
	const parts: Part[] = [{ type: "text", text: "Address each of these comments on the canvas:" }];
	list.forEach((comment, index) => {
		const node = snapshot.nodes.get(comment.node);
		parts.push({ type: "text", text: `\n${index + 1}. ` });
		if (node) parts.push({ type: "chip", kind: "node", id: comment.node, name: node.name || node.text?.slice(0, 32) || `<${node.tag}>` });
		parts.push({ type: "text", text: comment.mobile ? " (on the mobile layout) " : " " }, ...comment.parts);
	});
	save([]);
	toggleComments(false);
	await send(parts);
}

export const CommentPins = memo(function CommentPins({ page, projectId }: { page: string; projectId: string }) {
	const snapshot = useStore((state) => state.snapshot);
	const list = useComments((state) => state.list);
	const draft = useComments((state) => state.draft);
	const open = useComments((state) => state.open);
	const editing = useComments((state) => state.editing);
	const [points, setPoints] = useState<Record<string, { x: number; y: number }>>({});
	const pins = [...list, ...(draft ? [{ ...draft, id: "draft", parts: [], created: 0 }] : [])].filter(
		(comment) => snapshot.nodes.has(comment.root) && pageOf(snapshot, comment.root) === page,
	);

	useEffect(() => {
		useComments.setState({ project: projectId, list: [], draft: null, open: null });
		api.listComments<Comment & { text?: string }>(projectId)
			.then(
				(saved) =>
					useComments.getState().project === projectId &&
					useComments.setState({
						list: saved.map(({ text, ...comment }) => ({ ...comment, parts: comment.parts ?? [{ type: "text", text: text ?? "" }] })),
					}),
			)
			.catch(() => undefined);
	}, [projectId]);

	useEffect(() => {
		const measure = () => {
			const next: Record<string, { x: number; y: number }> = {};
			for (const comment of pins) {
				const wrapper = document.querySelector<HTMLElement>(comment.mobile ? `[data-mobile="${comment.root}"]` : `[data-frame="${comment.root}"]`);
				if (!wrapper) continue;
				const rect = wrapper.querySelector("iframe")?.contentDocument?.querySelector(`[data-id="${comment.node}"]`)?.getBoundingClientRect();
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
		const expanded = pending || open === comment.id;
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
					aria-label={pending ? "New comment" : `Comment ${list.indexOf(comment as Comment) + 1}`}
					aria-expanded={expanded}
					onClick={() => !pending && useComments.setState({ open: expanded ? null : comment.id, editing: null })}
					className="flex size-7 -translate-y-full items-center justify-center rounded-full rounded-bl-none bg-primary text-xs font-semibold text-primary-foreground shadow-md ring-2 ring-background"
				>
					{pending ? <PlusIcon className="size-3.5" /> : list.indexOf(comment as Comment) + 1}
				</button>
				{expanded && (
					<div className="-mt-7 w-80 rounded-xl border bg-popover p-2 text-sm text-popover-foreground shadow-lg">
						{pending && draft && <CommentEditor anchor={draft} />}
						{!pending && editing === comment.id && <CommentEditor anchor={comment} comment={comment as Comment} />}
						{!pending && editing !== comment.id && (
							<div className="flex items-start gap-1">
								<p
									className="min-w-0 flex-1 px-1 py-0.5 break-words whitespace-pre-wrap select-text"
									onDoubleClick={() => useComments.setState({ editing: comment.id })}
								>
									{comment.parts.map((part, index) =>
										part.type === "text" ? <span key={index}>{part.text}</span> : <ChipView key={index} chip={part} />,
									)}
								</p>
								<Button variant="ghost" size="icon-xs" aria-label="Edit comment" onClick={() => useComments.setState({ editing: comment.id })}>
									<PencilIcon />
								</Button>
								<Button
									variant="ghost"
									size="icon-xs"
									aria-label="Delete comment"
									onClick={() => save(list.filter((item) => item.id !== comment.id))}
								>
									<Trash2Icon />
								</Button>
							</div>
						)}
					</div>
				)}
			</div>
		);
	});
});

function CommentEditor({ anchor, comment }: { anchor: Anchor; comment?: Comment }) {
	const cancel = () => {
		useComments.setState(comment ? { editing: null } : { draft: null });
		return true;
	};
	const prompt = usePrompt({
		placeholder: "Tell the agent what to change, or paste an image…",
		draftKey: null,
		className: "min-h-10 text-sm",
		onEscape: cancel,
		onSubmit: (parts) => {
			const { list } = useComments.getState();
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
		editor.commands.focus("end");
	}, [prompt.editor]);

	return (
		<div ref={prompt.zone} className={cn("relative flex flex-col gap-1 rounded-lg transition-colors", prompt.dragging && "bg-primary/5")}>
			{prompt.overlays}
			{prompt.content}
			<div className="flex items-center gap-1">
				{prompt.attachButton}
				<div className="flex-1" />
				<Button type="button" variant="ghost" size="sm" onClick={cancel}>
					Cancel
				</Button>
				<Button type="button" size="sm" disabled={prompt.empty || prompt.attaching} onClick={prompt.submit}>
					{comment ? "Save" : "Comment"}
				</Button>
			</div>
		</div>
	);
}

export function CommentBar() {
	const list = useComments((state) => state.list);
	const active = useComments((state) => state.active);
	const running = useStore((state) => isRunning(state.chat));
	if (!active && list.length === 0) return null;
	return (
		<div className="absolute bottom-4 left-1/2 z-10 flex h-9 -translate-x-1/2 transform-gpu items-center gap-1 rounded-full border bg-background pr-1 pl-3 text-sm whitespace-nowrap dark:bg-card">
			<span className="pr-1 text-muted-foreground">
				{list.length === 0 ? "Click an element to comment" : list.length === 1 ? "1 comment" : `${list.length} comments`}
			</span>
			{list.length > 0 && (
				<Button size="sm" className="rounded-full" disabled={running} onClick={sendComments}>
					Send to agent
				</Button>
			)}
			{active && (
				<Button
					variant="ghost"
					size="icon-sm"
					className="rounded-full text-muted-foreground"
					aria-label="Exit comment mode"
					onClick={() => toggleComments(false)}
				>
					<XIcon />
				</Button>
			)}
		</div>
	);
}
