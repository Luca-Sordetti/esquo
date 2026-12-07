import { Extension } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import { UndoRedo } from "@tiptap/extensions";
import { type Editor, EditorContent, type JSONContent, useEditor } from "@tiptap/react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open as openFile } from "@tauri-apps/plugin-dialog";
import { BookmarkIcon, BookOpenIcon, PlusIcon } from "@/components/icons";
import { useEffect, useRef, useState } from "react";
import type { Chip, Part } from "@/agent/chat";
import { ChipNode } from "@/agent/chip";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { type Attached, api, errorMessage, type Reference, type Skill } from "@/lib/api";
import { useRetained } from "@/hooks/use-retained";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

const zones = new Set<HTMLElement>();

export const mainPrompt: { editor: Editor | null } = { editor: null };

function inside(element: HTMLElement, x: number, y: number) {
	const rect = element.getBoundingClientRect();
	return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

export function usePrompt({
	placeholder,
	draftKey,
	onSubmit,
	onEscape,
	dropAnywhere = false,
	attachTo,
	menuBelow = false,
	className,
}: {
	placeholder: string;
	draftKey: string | null;
	onSubmit: (parts: Part[]) => boolean;
	onEscape?: () => boolean;
	dropAnywhere?: boolean;
	attachTo?: string;
	menuBelow?: boolean;
	className: string;
}) {
	const zone = useRef<HTMLDivElement>(null);
	const [attaching, setAttaching] = useState(false);
	const [dragging, setDragging] = useState(false);
	const [empty, setEmpty] = useState(true);
	const submit = useRef(() => undefined as void);
	const onSubmitRef = useRef(onSubmit);
	onSubmitRef.current = onSubmit;
	const escape = useRef(onEscape);
	escape.current = onEscape;
	const draft = useRef(draftKey);
	draft.current = draftKey;
	const target = useRef(attachTo);
	target.current = attachTo;
	const dataDir = useStore((state) => state.dataDir);
	const projectId = useStore((state) => state.project?.id);
	const [mention, setMention] = useState<{ from: number; to: number; query: string; trigger: string } | null>(null);
	const [references, setReferences] = useState<Reference[]>([]);
	const [skills, setSkills] = useState<Skill[]>([]);
	const [highlight, setHighlight] = useState(0);
	const [previewing, setPreviewing] = useState<Reference | null>(null);
	const shownPreview = useRetained(previewing);
	const picker = useRef<{ move: (step: number) => boolean; pick: () => boolean; close: () => boolean }>({
		move: () => false,
		pick: () => false,
		close: () => false,
	});

	const upload = useRef(attach);
	upload.current = attach;
	const [options] = useState<Parameters<typeof useEditor>[0]>(() => ({
		extensions: [
			Document,
			Paragraph,
			Text,
			ChipNode,
			UndoRedo,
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
						Escape: () => picker.current.close() || (escape.current?.() ?? false),
						"Shift-Enter": ({ editor }) => editor.commands.splitBlock(),
					};
				},
			}),
		],
		editorProps: {
			attributes: {
				spellcheck: "false",
				"aria-placeholder": placeholder,
				autocorrect: "off",
				autocapitalize: "off",
				class: cn("overflow-x-hidden overflow-y-auto px-1 py-1 leading-relaxed break-words outline-none select-text [scrollbar-width:none]", className),
			},
			handlePaste: (_view, event) => {
				const project = target.current ?? useStore.getState().project?.id;
				const files = [...(event.clipboardData?.files ?? [])].filter((file) => file.type.startsWith("image/") || file.type.startsWith("video/"));
				if (files.length === 0 || !project) return false;
				upload.current(files.map(async (file) => ({ ...(await api.attachFile(project, file)), name: file.name || "Pasted image.png" })));
				return true;
			},
		},
		onUpdate: ({ editor }) => {
			setEmpty(editor.isEmpty);
			if (!draft.current) return;
			try {
				if (editor.isEmpty) localStorage.removeItem(draft.current);
				else localStorage.setItem(draft.current, JSON.stringify(editor.getJSON()));
			} catch {
				return;
			}
		},
		onTransaction: ({ editor }) => {
			setEmpty(editor.isEmpty);
			const { from, empty: collapsed } = editor.state.selection;
			const before = collapsed ? editor.state.doc.textBetween(Math.max(0, from - 40), from, "\n", "￼") : "";
			const match = /(?:^|\s)([@/])([\w-]*)$/.exec(before);
			setMention((current) => {
				if (!match) return null;
				if (current?.query !== match[2].toLowerCase() || current.trigger !== match[1]) setHighlight(0);
				return { from: from - match[2].length - 1, to: from, query: match[2].toLowerCase(), trigger: match[1] };
			});
		},
	}));
	const editor = useEditor(options);

	useEffect(() => {
		if (!editor || !dropAnywhere) return;
		mainPrompt.editor = editor;
		return () => {
			if (mainPrompt.editor === editor) mainPrompt.editor = null;
		};
	}, [editor, dropAnywhere]);

	useEffect(() => {
		if (!editor || !draftKey) return;
		let saved: JSONContent | null = null;
		try {
			saved = JSON.parse(localStorage.getItem(draftKey) ?? "null");
		} catch {
			saved = null;
		}
		editor.commands.setContent(saved ?? "", { emitUpdate: false });
		setEmpty(editor.isEmpty);
	}, [editor, draftKey]);

	const trigger = mention?.trigger;
	useEffect(() => {
		if (trigger === "/") {
			api.listSkills()
				.then((items) => setSkills(items.filter((item) => item.enabled)))
				.catch(() => setSkills([]));
			return;
		}
		if (!trigger) return;
		api.listReferences()
			.then((items) => setReferences(items.filter((item) => item.scope === "global" || item.project === projectId)))
			.catch(() => setReferences([]));
	}, [trigger, projectId]);

	const matches =
		mention?.trigger === "@"
			? references.filter((item) => (item.note || t("Reference")).toLowerCase().includes(mention.query) || item.id.startsWith(mention.query)).slice(0, 6)
			: [];
	const skillMatches = mention?.trigger === "/" ? skills.filter((item) => item.name.toLowerCase().includes(mention.query)).slice(0, 8) : [];
	const count = mention?.trigger === "/" ? skillMatches.length : matches.length;
	const menuOpen = mention?.trigger === "@" || skillMatches.length > 0;

	function insertReference(reference: Reference) {
		const image = reference.files.find((file) => !file.endsWith(".html"));
		insertChip({
			kind: "reference",
			id: reference.id,
			name: reference.note.trim().slice(0, 40) || "Reference",
			image: image ? `${dataDir}/taste/references/${image}` : null,
		});
	}

	function insertChip(chip: Chip) {
		if (!editor || !mention) return;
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
			if (count === 0) return false;
			setHighlight((index) => (index + step + count) % count);
			return true;
		},
		pick: () => {
			const skill = skillMatches[highlight];
			if (skill) insertChip({ kind: "skill", name: skill.name });
			const reference = matches[highlight];
			if (reference) insertReference(reference);
			return Boolean(skill ?? reference);
		},
		close: () => {
			if (!menuOpen) return false;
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
			toast.add({ title: t("Could not attach the file"), description: errorMessage(error), type: "error" });
		} finally {
			setAttaching(false);
		}
	}

	const attachPaths = useRef<(paths: string[]) => void>(() => undefined);
	attachPaths.current = (paths) => {
		const project = target.current ?? useStore.getState().project?.id;
		if (!project) return;
		attach(paths.map(async (path) => ({ ...(await api.attachPath(project, path)), name: path.split("/").pop() ?? "file" })));
	};

	submit.current = () => {
		if (!editor) return;
		const parts: Part[] = [];
		editor.state.doc.forEach((paragraph, _offset, index) => {
			if (index > 0) parts.push({ type: "text", text: "\n" });
			paragraph.forEach((child) => {
				if (child.isText) parts.push({ type: "text", text: child.text ?? "" });
				if (child.type.name === "chip") parts.push({ type: "chip", ...(child.attrs.chip as Chip) });
			});
		});
		if (!parts.some((part) => part.type === "chip" || part.text.trim())) return;
		if (!onSubmitRef.current(parts)) return;
		editor.commands.clearContent(true);
	};
	useEffect(() => {
		const element = zone.current;
		if (!element) return;
		zones.add(element);
		const owns = (position: { x: number; y: number }) => {
			const x = position.x / window.devicePixelRatio;
			const y = position.y / window.devicePixelRatio;
			if (inside(element, x, y)) return true;
			return dropAnywhere && ![...zones].some((other) => other !== element && inside(other, x, y));
		};
		const unlisten = getCurrentWebview().onDragDropEvent(({ payload }) => {
			if (payload.type === "leave") return setDragging(false);
			const mine = owns(payload.position);
			setDragging(payload.type !== "drop" && mine);
			if (payload.type === "drop" && mine) attachPaths.current(payload.paths);
		});
		return () => {
			zones.delete(element);
			unlisten.then((stopListening) => stopListening());
		};
	}, [dropAnywhere]);

	const attachButton = (
		<Button
			variant="ghost"
			size="icon"
			aria-label={t("Attach files")}
			className="rounded-full"
			disabled={attaching}
			onClick={async () => {
				const paths = await openFile({ multiple: true });
				if (paths) attachPaths.current(paths);
			}}
		>
			{attaching ? <Spinner /> : <PlusIcon className="size-4.5" />}
		</Button>
	);

	const overlays = (
		<>
			{mention && menuOpen && (
				<div
					className={cn(
						"absolute right-3 left-3 z-10 flex flex-col gap-0.5 rounded-xl border bg-popover p-1 shadow-lg animate-in fade-in-0 duration-150",
						menuBelow ? "top-full mt-2 slide-in-from-top-1" : "bottom-full mb-2 slide-in-from-bottom-1",
					)}
				>
					{mention.trigger === "/" && (
						<>
							<div className="px-2 pt-1 pb-0.5 text-xs text-muted-foreground">{t("Skills")}</div>
							{skillMatches.map((skill, index) => (
								<button
									key={skill.name}
									type="button"
									onMouseDown={(event) => {
										event.preventDefault();
										if (event.button === 0) insertChip({ kind: "skill", name: skill.name });
									}}
									onMouseEnter={() => setHighlight(index)}
									className={cn("flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left", index === highlight && "bg-muted")}
								>
									<BookOpenIcon className="size-3.5 shrink-0 text-muted-foreground" />
									<span className="shrink-0 text-sm">/{skill.name}</span>
									<span className="min-w-0 truncate text-xs text-muted-foreground">{skill.description}</span>
								</button>
							))}
						</>
					)}
					{mention.trigger === "@" && (
						<div className="flex justify-between px-2 pt-1 pb-0.5 text-xs text-muted-foreground">
							<span>{t("References")}</span>
							<span>{t("Right-click to preview")}</span>
						</div>
					)}
					{mention.trigger === "@" && matches.length === 0 && (
						<p className="px-2 pb-1.5 text-sm text-muted-foreground">
							{references.length === 0 ? t("No references yet. Add some in Settings › Learn design.") : t("No matching reference.")}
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
									<span className="truncate text-sm">{reference.note || t("Reference")}</span>
									<span className="text-xs text-muted-foreground">
										{reference.files.length === 1 ? t("1 screen") : t("{count} screens", { count: reference.files.length })}
										{reference.scope === "project" && ` · ${t("this project")}`}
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
							<DialogTitle className="truncate pr-8 text-sm">{shownPreview.note || t("Reference")}</DialogTitle>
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
									{t("Use reference")}
								</Button>
							</DialogFooter>
						</>
					)}
				</DialogContent>
			</Dialog>
		</>
	);

	return {
		editor,
		zone,
		empty,
		attaching,
		dragging,
		attachButton,
		overlays,
		content: (
			<div className="relative isolate">
				{empty && (
					<div
						aria-hidden
						className={cn("pointer-events-none absolute inset-0 overflow-hidden px-1 py-1 leading-relaxed text-muted-foreground", className)}
					>
						{placeholder}
					</div>
				)}
				<EditorContent editor={editor} className="relative" />
			</div>
		),
		submit: () => submit.current(),
	};
}
