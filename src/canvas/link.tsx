import { useEffect, useState } from "react";
import { create } from "zustand";
import { listen } from "@tauri-apps/api/event";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { importCodebase, isRunning, newChat, type Part, send } from "@/agent/chat";
import { capture } from "@/canvas/frame";
import { ArrowUpIcon, CheckIcon, FolderCodeIcon, FrameIcon, UnlinkIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { Truncated } from "@/components/truncated";
import { useRetained } from "@/hooks/use-retained";
import { api, errorMessage, type LinkDrift, type LinkStatus } from "@/lib/api";
import { t } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { designPanes } from "@/pages/design";

type Side = "code" | "design" | "conflict" | "new";
type Item = LinkDrift & { fresh?: boolean };
type Direction = "design" | "code" | "skip";

export const useLink = create<{ project: string | null; status: LinkStatus | null; key: string; review: string | null }>(() => ({
	project: null,
	status: null,
	key: "",
	review: null,
}));

function sideOf(drift: Item): Side {
	if (drift.fresh) return "new";
	if (drift.design && drift.files.length > 0) return "conflict";
	return drift.design ? "design" : "code";
}

const sides: Record<Side, { label: string; dot: string; chip: string }> = {
	code: { label: t("Code changed"), dot: "bg-sky-500", chip: "text-sky-600 bg-sky-500/12 dark:text-sky-400" },
	design: { label: t("Design changed"), dot: "bg-amber-500", chip: "text-amber-700 bg-amber-500/14 dark:text-amber-400" },
	conflict: { label: t("Both changed"), dot: "bg-rose-500", chip: "text-rose-600 bg-rose-500/12 dark:text-rose-400" },
	new: { label: t("Not linked"), dot: "bg-muted-foreground", chip: "text-muted-foreground bg-muted" },
};

const fileStates = { modified: "M", added: "A", deleted: "D" } as const;

async function refresh(projectId: string) {
	const status = await api.linkStatus(projectId).catch(() => null);
	const key = JSON.stringify(status);
	if (useStore.getState().project?.id !== projectId) return;
	if (useLink.getState().project === projectId && useLink.getState().key === key) return;
	useLink.setState({ project: projectId, status, key });
}

export async function linkFolder() {
	const { project } = useStore.getState();
	if (!project) return;
	const folder = await openDialog({ directory: true, title: t("Choose the code folder for this design") });
	if (typeof folder !== "string") return;
	try {
		await api.linkCodebase(project.id, folder);
		await refresh(project.id);
		const { status } = useLink.getState();
		const screens = useStore.getState().snapshot.roots.some((id) => useStore.getState().snapshot.nodes.get(id)?.kind === "screen");
		if (status && !status.empty && !screens) return importCodebase(folder);
		useLink.setState({ review: "" });
	} catch (error) {
		toast.add({ title: t("Could not link the folder"), description: errorMessage(error), type: "error" });
	}
}

export function useLinkWatch(projectId: string) {
	useEffect(() => {
		useLink.setState({ project: projectId, status: null, key: "", review: null });
		refresh(projectId);
		let timer = 0;
		const soon = () => {
			clearTimeout(timer);
			timer = window.setTimeout(() => refresh(projectId), 800);
		};
		const interval = window.setInterval(() => document.visibilityState === "visible" && refresh(projectId), 4000);
		const unsubscribe = useStore.subscribe((state, previous) => state.snapshot !== previous.snapshot && soon());
		const unlisten = listen<{ project: string }>("link-changed", (event) => event.payload.project === projectId && soon());
		window.addEventListener("focus", soon);
		return () => {
			clearTimeout(timer);
			clearInterval(interval);
			unsubscribe();
			unlisten.then((stop) => stop());
			window.removeEventListener("focus", soon);
		};
	}, [projectId]);
}

export function LinkBadge({ id }: { id: string }) {
	const side = useLink((state) => {
		const drift = state.status?.drifted.find((item) => item.root === id);
		return drift ? sideOf(drift) : null;
	});
	if (!side) return null;
	return (
		<button
			type="button"
			onClick={() => useLink.setState({ review: id })}
			className={cn(
				"flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[0.65rem] font-medium transition-opacity hover:opacity-80 animate-in fade-in-0",
				sides[side].chip,
			)}
		>
			<span className={cn("size-1.5 rounded-full", sides[side].dot)} />
			{sides[side].label}
		</button>
	);
}

export function SyncPill() {
	const status = useLink((state) => state.status);
	const syncing = useStore((state) => isRunning(state.chat) && !!state.chat.sync);
	if (!status) return null;
	const count = status.drifted.length;
	const fresh = status.unlinked.length;
	let dot = "bg-emerald-500";
	let label = t("In sync");
	if (!status.exists) {
		dot = "bg-rose-500";
		label = t("Folder not found");
	} else if (count > 0) {
		dot = "bg-amber-500";
		label = count === 1 ? t("1 screen out of sync") : t("{count} screens out of sync", { count });
	} else if (fresh > 0) {
		dot = "bg-muted-foreground";
		label = fresh === 1 ? t("1 screen not linked") : t("{count} screens not linked", { count: fresh });
	}
	return (
		<button
			type="button"
			onClick={() => useLink.setState({ review: "" })}
			title={status.path}
			className="absolute bottom-4 left-4 z-10 flex h-9 max-w-[calc(50%-15rem)] transform-gpu items-center gap-2 rounded-full border bg-background pr-1 pl-3 text-sm transition-colors duration-150 ease-out hover:bg-muted dark:bg-card"
		>
			<FolderCodeIcon className="size-4 shrink-0 text-muted-foreground" />
			<span className="truncate font-medium">{status.path.split(/[\\/]/).filter(Boolean).pop() ?? status.path}</span>
			<span key={label} className="flex shrink-0 items-center gap-1.5 pr-2 text-muted-foreground animate-in fade-in-0 duration-200">
				{syncing ? <Spinner className="size-3" /> : <span className={cn("size-2 rounded-full", dot)} />}
				{syncing ? t("Syncing…") : label}
			</span>
			{count + fresh > 0 && status.exists && !syncing && (
				<span className="flex h-7 shrink-0 items-center rounded-full bg-primary px-3 text-xs font-medium text-primary-foreground animate-in fade-in-0 zoom-in-95 duration-200">
					{t("Review")}
				</span>
			)}
		</button>
	);
}

const thumbs = new Map<string, string>();

function Thumb({ root, version }: { root: string; version: string }) {
	const key = `${root}:${version}`;
	const [src, setSrc] = useState(() => thumbs.get(key) ?? null);
	useEffect(() => {
		if (thumbs.has(key)) return setSrc(thumbs.get(key) ?? null);
		let active = true;
		capture(root, "jpeg", 0.25)
			.then((data) => {
				const url = `data:image/jpeg;base64,${data}`;
				thumbs.set(key, url);
				if (active) setSrc(url);
			})
			.catch(() => undefined);
		return () => {
			active = false;
		};
	}, [key, root]);
	if (!src) return <Skeleton className="h-20 w-32 shrink-0 rounded-md" />;
	return <img src={src} alt="" className="h-20 w-32 shrink-0 rounded-md border bg-muted object-cover object-top" />;
}

type Line = { kind: " " | "+" | "-"; text: string; old: number };

function lineDiff(before: string, after: string) {
	const a = before ? before.split("\n") : [];
	const b = after ? after.split("\n") : [];
	let start = 0;
	while (start < a.length && start < b.length && a[start] === b[start]) start++;
	let end = 0;
	while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
	const left = a.slice(start, a.length - end);
	const right = b.slice(start, b.length - end);
	const middle: Line["kind"][] = [];
	if (left.length * right.length > 4_000_000) {
		middle.push(...left.map(() => "-" as const), ...right.map(() => "+" as const));
	} else {
		const table = Array.from({ length: left.length + 1 }, () => new Uint32Array(right.length + 1));
		for (let i = left.length - 1; i >= 0; i--)
			for (let j = right.length - 1; j >= 0; j--)
				table[i][j] = left[i] === right[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
		let i = 0;
		let j = 0;
		while (i < left.length || j < right.length) {
			if (i < left.length && j < right.length && left[i] === right[j]) {
				middle.push(" ");
				i++;
				j++;
			} else if (j < right.length && (i === left.length || table[i][j + 1] > table[i + 1][j])) {
				middle.push("+");
				j++;
			} else {
				middle.push("-");
				i++;
			}
		}
	}
	const kinds: Line["kind"][] = [...a.slice(0, start).map(() => " " as const), ...middle, ...a.slice(a.length - end).map(() => " " as const)];
	const lines: Line[] = [];
	let old = 0;
	let now = 0;
	for (const kind of kinds) {
		if (kind === "+") lines.push({ kind, text: b[now++], old });
		else if (kind === "-") lines.push({ kind, text: a[old], old: ++old });
		else {
			lines.push({ kind, text: a[old], old: ++old });
			now++;
		}
	}
	return lines.filter((_, index) => lines.slice(Math.max(0, index - 2), index + 3).some((near) => near.kind !== " "));
}

function FileDiff({ root, path }: { root: string; path: string }) {
	const project = useStore((state) => state.project);
	const [lines, setLines] = useState<Line[] | null>(null);
	const [missing, setMissing] = useState(false);
	useEffect(() => {
		if (!project) return;
		api.linkDiff(project.id, root, path)
			.then((diff) => {
				if (!diff.saved) return setMissing(true);
				setLines(lineDiff(diff.before ?? "", diff.after ?? ""));
			})
			.catch(() => setMissing(true));
	}, [project, root, path]);
	if (missing) return <p className="text-xs text-muted-foreground">{t("No earlier version of this file was saved. Changes show after the next sync.")}</p>;
	if (!lines) return <Skeleton className="h-24 w-full rounded-md" />;
	return (
		<div className="max-h-64 overflow-auto rounded-md border bg-muted/40 py-1 font-mono text-[0.7rem] leading-5">
			{lines.map((line, index) => (
				<div
					key={index}
					className={cn(
						"flex min-w-max gap-3 px-2 whitespace-pre",
						line.kind === "+" && "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
						line.kind === "-" && "bg-rose-500/12 text-rose-700 dark:text-rose-300",
						index > 0 && line.old - lines[index - 1].old > 1 && "mt-1 border-t border-dashed pt-1",
					)}
				>
					<span className="w-8 shrink-0 text-right text-muted-foreground/70 select-none">{line.kind === "+" ? "" : line.old}</span>
					<span className="w-3 shrink-0 select-none">{line.kind}</span>
					<span className="select-text">{line.text}</span>
				</div>
			))}
		</div>
	);
}

function Flow({ direction }: { direction: Direction }) {
	if (direction === "skip") return <span>{t("Skip")}</span>;
	const from = direction === "design" ? <FolderCodeIcon /> : <FrameIcon />;
	const to = direction === "design" ? <FrameIcon /> : <FolderCodeIcon />;
	return (
		<span className="flex items-center gap-1">
			{from}
			<ArrowUpIcon className="size-3 rotate-90 opacity-60" />
			{to}
			<span className="ml-0.5">{direction === "design" ? t("Update design") : t("Update code")}</span>
		</span>
	);
}

function Row({
	drift,
	name,
	direction,
	onChange,
	onReveal,
	highlighted,
	empty,
}: {
	highlighted: boolean;
	drift: Item;
	empty: boolean;
	name: string;
	direction: Direction | undefined;
	onChange: (direction: Direction) => void;
	onReveal: (ids?: string[]) => void;
}) {
	const side = sideOf(drift);
	const [open, setOpen] = useState<string | null>(null);
	const changes = drift.nodes;
	const touched = changes ? [...changes.changed, ...changes.added] : [];
	const summary = changes
		? [
				changes.changed.length > 0 && t("{count} changed", { count: changes.changed.length }),
				changes.added.length > 0 && t("{count} added", { count: changes.added.length }),
				changes.removed > 0 && t("{count} removed", { count: changes.removed }),
			]
				.filter(Boolean)
				.join(" · ")
		: "";
	return (
		<li
			data-sync-row={drift.root}
			className={cn(
				"flex gap-3 rounded-xl border p-3 transition-colors",
				highlighted && "border-primary/40 bg-primary/4",
				side === "conflict" && !direction && "border-rose-500/50 bg-rose-500/4",
				direction === "skip" && "opacity-60",
			)}
		>
			<button
				type="button"
				onClick={() => onReveal()}
				className="shrink-0 rounded-md transition-opacity hover:opacity-80"
				aria-label={t("Show {name} on the canvas", { name })}
			>
				<Thumb root={drift.root} version={JSON.stringify(drift)} />
			</button>
			<div className="flex min-w-0 flex-1 flex-col gap-2">
				<div className="flex items-center gap-2">
					<button type="button" onClick={() => onReveal()} className="min-w-0 truncate text-sm font-medium hover:text-primary">
						{name}
					</button>
					<span className={cn("flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[0.65rem] font-medium", sides[side].chip)}>
						<span className={cn("size-1.5 rounded-full", sides[side].dot)} />
						{sides[side].label}
					</span>
				</div>
				<div className="flex flex-wrap gap-1">
					{drift.design && touched.length === 0 && (
						<span className="rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
							{summary ? t("Layers: {summary}", { summary }) : t("Edited on the canvas")}
						</span>
					)}
					{drift.design && touched.length > 0 && (
						<button
							type="button"
							onClick={() => onReveal(touched)}
							className="rounded-md bg-amber-500/12 px-1.5 py-0.5 text-xs text-amber-700 transition-colors hover:bg-amber-500/20 dark:text-amber-400"
						>
							{t("Layers: {summary}", { summary })} · {t("Show on canvas")}
						</button>
					)}
					{drift.files.map((file) => (
						<button
							type="button"
							key={file.path}
							onClick={() => setOpen((current) => (current === file.path ? null : file.path))}
							aria-expanded={open === file.path}
							className={cn(
								"flex max-w-full items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.7rem] text-muted-foreground transition-colors hover:text-foreground",
								open === file.path && "bg-selected text-selected-foreground hover:text-selected-foreground",
							)}
						>
							<span className="font-sans font-semibold text-sky-600 dark:text-sky-400">{fileStates[file.state]}</span>
							<Truncated text={file.path} />
						</button>
					))}
				</div>
				{open && <FileDiff root={drift.root} path={open} />}
				{side === "new" && (
					<p className="text-xs text-muted-foreground">
						{direction === "design" && t("The agent finds this screen's files and updates the design from them.")}
						{direction === "code" && empty && t("The agent writes the code for this screen.")}
						{direction === "code" && !empty && t("The agent finds this screen's files, or creates them, and makes the code match.")}
						{direction === "skip" && t("Left out of the link for now.")}
					</p>
				)}
				{side === "conflict" && !direction && (
					<p className="text-xs text-rose-600 dark:text-rose-400">{t("Changed on both sides: pick the side that wins.")}</p>
				)}
				<div className="flex w-fit items-center gap-0.5 rounded-lg border p-0.5" role="radiogroup" aria-label={t("Sync direction")}>
					{(empty && drift.fresh ? (["code", "skip"] as const) : (["design", "code", "skip"] as const)).map((option) => (
						<button
							key={option}
							type="button"
							role="radio"
							aria-checked={direction === option}
							onClick={() => onChange(option)}
							className={cn(
								"flex h-7 items-center rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground [&_svg]:size-3.5",
								direction === option && "bg-selected text-selected-foreground hover:text-selected-foreground",
							)}
						>
							<Flow direction={option} />
						</button>
					))}
				</div>
			</div>
		</li>
	);
}

export function SyncDialog() {
	const review = useLink((state) => state.review);
	const status = useLink((state) => state.status);
	const shown = useRetained(review !== null ? status : null);
	const project = useStore((state) => state.project);
	const nodes = useStore((state) => state.snapshot.nodes);
	const [directions, setDirections] = useState<Record<string, Direction>>({});
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		if (review === null) return;
		setDirections({});
		if (!review) return;
		requestAnimationFrame(() => document.querySelector(`[data-sync-row="${CSS.escape(review)}"]`)?.scrollIntoView({ block: "nearest" }));
	}, [review]);

	const close = () => useLink.setState({ review: null });
	const drifted: Item[] = [
		...(shown?.drifted ?? []),
		...(shown?.unlinked ?? []).map((root) => ({ root, design: false, files: [], sources: [], fresh: true })),
	];
	const chosen = (drift: Item): Direction | undefined => {
		const side = sideOf(drift);
		if (directions[drift.root]) return directions[drift.root];
		if (side === "conflict") return undefined;
		return side === "code" ? "design" : "code";
	};
	const plan = drifted.map((drift) => ({ drift, direction: chosen(drift) }));
	const pending = plan.filter((item) => !item.direction).length;
	const active = plan.filter((item) => item.direction === "design" || item.direction === "code");
	const skipped = plan.filter((item) => item.direction === "skip");
	const nameOf = (root: string) => nodes.get(root)?.name || root;

	async function sync() {
		if (!project || !shown || pending > 0) return;
		setBusy(true);
		try {
			const linked = skipped.filter((item) => !item.drift.fresh);
			if (linked.length > 0)
				await api.linkMark(
					project.id,
					linked.map((item) => item.drift.root),
				);
			if (active.length > 0) {
				const intro = shown.empty ? " The codebase folder is empty, so this starts the project from the design." : "";
				const parts: Part[] = [{ type: "text", text: `Read the sync-codebase skill, then sync these screens with the linked codebase.${intro}` }];
				for (const { drift, direction } of active) {
					if (drift.fresh) {
						parts.push({ type: "text", text: "\n- " }, { type: "chip", kind: "node", id: drift.root, name: nameOf(drift.root) });
						parts.push({
							type: "text",
							text:
								direction === "design"
									? " → not linked yet, code to design: find its source files and update the screen from them"
									: " → not linked yet, design to code: find its source files or create them, and make the code match the screen",
						});
						continue;
					}
					const files = direction === "design" ? drift.files.map((file) => `${file.path} (${file.state})`) : drift.sources;
					parts.push({ type: "text", text: "\n- " }, { type: "chip", kind: "node", id: drift.root, name: nameOf(drift.root) });
					parts.push({
						type: "text",
						text:
							direction === "design"
								? ` → code to design: update the screen from ${files.join(", ")}`
								: ` → design to code: write the canvas changes into ${files.join(", ")}`,
					});
					if (sideOf(drift) === "conflict") parts.push({ type: "text", text: " (both sides changed; this side wins)" });
				}
				useStore.setState((state) => ({ chat: { ...newChat(state.chat), codebase: shown.path, sync: true } }));
				designPanes.current?.setChat(true);
				send(parts, { solo: true });
			}
			close();
			refresh(project.id);
		} catch (error) {
			toast.add({ title: t("Could not sync"), description: errorMessage(error), type: "error" });
		} finally {
			setBusy(false);
		}
	}

	async function relink() {
		if (!project) return;
		const folder = await openDialog({ directory: true, title: t("Choose the linked codebase folder") });
		if (typeof folder !== "string") return;
		await api
			.linkCodebase(project.id, folder)
			.catch((error) => toast.add({ title: t("Could not link the folder"), description: errorMessage(error), type: "error" }));
		refresh(project.id);
	}

	async function unlink() {
		if (!project) return;
		await api.linkCodebase(project.id, null).catch(() => undefined);
		close();
		useLink.setState({ status: null, key: "null" });
	}

	let action = t("Sync {count} screens", { count: active.length });
	if (active.length === 1) action = t("Sync 1 screen");
	if (active.length === 0) action = t("Mark as in sync");

	return (
		<Dialog open={review !== null} onOpenChange={(open) => !open && close()}>
			<DialogContent className="flex h-[min(40rem,85vh)] flex-col gap-4 sm:max-w-2xl">
				<DialogHeader>
					<DialogTitle>{t("Design and code")}</DialogTitle>
					<DialogDescription className="flex min-w-0 items-center gap-1.5">
						<FolderCodeIcon className="size-4 shrink-0" />
						<Truncated text={shown?.path ?? ""} className="font-mono text-xs" />
						<span className="shrink-0">·</span>
						<span className="shrink-0">
							{shown?.linked === 1 ? t("1 screen linked") : t("{count} screens linked", { count: shown?.linked ?? 0 })}
						</span>
					</DialogDescription>
				</DialogHeader>
				<div className="-mx-4 min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4">
					{shown && !shown.exists && (
						<div className="flex h-full flex-col items-center justify-center gap-3 text-center">
							<FolderCodeIcon className="size-8 text-muted-foreground" />
							<p className="max-w-sm text-sm text-muted-foreground">
								{t("The linked folder moved or was deleted. Choose where it is now to keep the links.")}
							</p>
							<Button onClick={relink}>{t("Choose folder…")}</Button>
						</div>
					)}
					{shown?.exists && drifted.length === 0 && (
						<div className="flex h-full flex-col items-center justify-center gap-3 text-center">
							<span className="flex size-10 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
								<CheckIcon className="size-5" />
							</span>
							<p className="text-sm font-medium">{t("Design and code are in sync")}</p>
							<p className="max-w-sm text-sm text-muted-foreground">
								{t("Edit a linked screen or change its source files, and it shows up here to sync in either direction.")}
							</p>
						</div>
					)}
					{drifted.length > 0 && (
						<ul className="flex flex-col gap-2 pb-1">
							{plan.map(({ drift, direction }) => (
								<Row
									key={drift.root}
									highlighted={review === drift.root}
									drift={drift}
									empty={shown?.empty ?? false}
									name={nameOf(drift.root)}
									direction={direction}
									onChange={(next) => setDirections((current) => ({ ...current, [drift.root]: next }))}
									onReveal={(ids) => {
										close();
										useStore.getState().revealNode(drift.root);
										if (ids) useStore.getState().selectMany(ids.filter((id) => nodes.has(id)));
									}}
								/>
							))}
						</ul>
					)}
				</div>
				<DialogFooter className="items-center sm:justify-between">
					<div className="flex items-center gap-1">
						<Button variant="ghost" className="text-muted-foreground" onClick={unlink}>
							<UnlinkIcon />
							{t("Unlink")}
						</Button>
						{shown?.exists && !shown.empty && (
							<Button
								variant="ghost"
								className="text-muted-foreground"
								onClick={() => {
									close();
									designPanes.current?.setChat(true);
									importCodebase(shown.path, true);
								}}
							>
								<FolderCodeIcon />
								{t("Import missing pages")}
							</Button>
						)}
					</div>
					{drifted.length > 0 && (
						<div className="flex items-center gap-2">
							{pending > 0 && (
								<span className="text-xs text-muted-foreground">
									{pending === 1 ? t("1 conflict to resolve") : t("{count} conflicts to resolve", { count: pending })}
								</span>
							)}
							<Button disabled={busy || pending > 0} onClick={sync}>
								{busy && <Spinner />}
								{action}
							</Button>
						</div>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
