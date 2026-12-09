import { BookmarkPlusIcon, LibraryIcon, MoonIcon, PresentationIcon, SquareDashedIcon, TypeIcon } from "@/components/icons";
import {
	CheckIcon,
	ChevronRightIcon,
	ComponentIcon,
	FileIcon,
	FrameIcon,
	LayoutGridIcon,
	PlusIcon,
	RectangleHorizontalIcon,
	SearchIcon,
	SparklesIcon,
} from "@/components/icons";
import { type ReactElement, useEffect, useMemo, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuSeparator,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
	ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { toast } from "@/components/ui/toast";
import { api, type DesignSystem, errorMessage, type GoogleFont, type Op } from "@/lib/api";
import { DesignSystemPreview } from "@/components/design-system-preview";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { create } from "zustand";
import { pageOf, type Theme, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Truncated } from "@/components/truncated";
import { isRunning, send } from "@/agent/chat";
import { darkTheme, tidyUp } from "@/canvas/actions";
import { canvasCommands } from "@/canvas/canvas";
import { isHidden, isLocked, renameLayer, rootOf, toggleHidden, toggleLocked, useRename } from "@/canvas/commands";
import { cancels, canContain, dragIds, drop, gesture, indicator, isInside, place, type Slot, swallowClick } from "@/canvas/drag";
import { EyeIcon, EyeOffIcon, LockIcon, UnlockIcon } from "lucide-react";
import { t } from "@/lib/i18n";
import { isResponsive } from "@/canvas/geometry";

const ROW = 34;

const rootTypes = [
	{ name: "Web page", kind: "screen", web: true },
	{ name: "App screen", kind: "screen", web: false },
	{ name: "Slides", kind: "slide" },
	{ name: "Frame", kind: "section" },
] as const;
const rootIcons = { screen: FrameIcon, slide: PresentationIcon, section: RectangleHorizontalIcon, component: ComponentIcon };

async function apply(ops: Op[]) {
	const project = useStore.getState().project;
	if (!project) return [];
	const report = await api.applyOps(project.id, ops).catch((error) => ({ applied: [], failed: [{ index: 0, error: errorMessage(error) }] }));
	for (const failed of report.failed) toast.add({ title: t("Could not apply the change"), description: failed.error, type: "error" });
	return report.applied;
}

const useExpanded = create<{ ids: Set<string> }>(() => ({ ids: new Set() }));

function toggleExpanded(id: string) {
	const ids = new Set(useExpanded.getState().ids);
	if (!ids.delete(id)) ids.add(id);
	useExpanded.setState({ ids });
}

function revealAncestors() {
	const { snapshot, selection } = useStore.getState();
	const current = useExpanded.getState().ids;
	const ids = new Set(current);
	for (const id of selection) {
		let top = id;
		let parent = snapshot.nodes.get(id)?.parent;
		while (parent) {
			ids.add(parent);
			top = parent;
			parent = snapshot.nodes.get(parent)?.parent;
		}
		const section = snapshot.nodes.get(top)?.section;
		if (section && snapshot.nodes.has(section)) ids.add(section);
	}
	if (ids.size !== current.size) useExpanded.setState({ ids });
}

function startLayerDrag(event: React.PointerEvent<HTMLElement>, id: string) {
	const start = { x: event.clientX, y: event.clientY };
	let moved = false;
	let ids: string[] = [];
	let slot: Slot | null = null;
	let order: number | null = null;
	let section = "";
	const root = !useStore.getState().snapshot.nodes.get(id)?.parent;
	const line = indicator("line");
	const outline = indicator("box");
	const move = (next: PointerEvent) => {
		if (!moved && Math.hypot(next.clientX - start.x, next.clientY - start.y) <= 3) return;
		if (!moved) ids = root ? [id] : dragIds(id);
		if (!moved) gesture.cancel = () => finish(next, false);
		moved = true;
		const { snapshot } = useStore.getState();
		const row = document.elementFromPoint(next.clientX, next.clientY)?.closest<HTMLElement>("[data-layer]");
		const target = row?.dataset.layer ?? "";
		const node = snapshot.nodes.get(target);
		slot = null;
		order = null;
		place(line, null);
		place(outline, null);
		if (!row || !node || isInside(snapshot, target, new Set(ids))) return;
		const rect = row.getBoundingClientRect();
		const part = (next.clientY - rect.top) / rect.height;
		const indent = rect.left + parseFloat(row.style.paddingLeft);
		const rest = snapshot.roots.filter((other) => other !== id);
		const holds = (owner: string) => rest.some((other) => snapshot.nodes.get(other)?.section === owner);
		if (root && !node.parent && holds(target) && !node.section && !holds(id) && part > 1 / 3 && part < 2 / 3) {
			const inside = rest.filter((other) => snapshot.nodes.get(other)?.section === target);
			order = rest.indexOf(inside.at(-1) ?? target) + 1;
			section = target;
			return place(outline, rect);
		}
		if (root && !node.parent && (part <= 1 / 3 || part >= 2 / 3) && !(node.section && holds(id))) {
			order = rest.indexOf(target) + (part >= 0.5 ? 1 : 0);
			section = node.section && snapshot.nodes.has(node.section) ? node.section : "";
			return place(line, { left: indent, top: (part >= 0.5 ? rect.bottom : rect.top) - 1, width: rect.right - indent, height: 2 });
		}
		if ((!node.parent || (part > 1 / 3 && part < 2 / 3)) && canContain(snapshot, target)) {
			slot = { parent: target, before: null };
			return place(outline, rect);
		}
		if (!node.parent) return;
		const siblings = snapshot.nodes.get(node.parent)?.children ?? [];
		let before: string | null = target;
		if (part >= 0.5) before = siblings.slice(siblings.indexOf(target) + 1).find((sibling) => !ids.includes(sibling)) ?? null;
		slot = { parent: node.parent, before };
		place(line, { left: indent, top: (part >= 0.5 ? rect.bottom : rect.top) - 1, width: rect.right - indent, height: 2 });
	};
	const finish = (next: PointerEvent | KeyboardEvent, commit: boolean) => {
		window.removeEventListener("pointermove", move);
		window.removeEventListener("pointerup", up);
		window.removeEventListener("keydown", key, true);
		gesture.cancel = null;
		line.remove();
		outline.remove();
		if (!moved) return;
		if (commit) swallowClick();
		else window.addEventListener("pointerup", swallowClick, { once: true });
		if (commit && slot) drop(ids, slot, next.altKey);
		const project = useStore.getState().project;
		const current = useStore.getState().snapshot.nodes.get(id)?.section ?? "";
		const ops: Op[] = [];
		if (order !== null && section !== current) ops.push({ op: "update", id, section });
		if (order !== null && (ops.length > 0 || useStore.getState().snapshot.roots.indexOf(id) !== order))
			ops.push({ op: "move", id, parent: null, index: order });
		if (commit && project && ops.length > 0)
			api.applyOps(project.id, ops).catch((error) =>
				toast.add({ title: t("Could not move the layer"), description: errorMessage(error), type: "error" }),
			);
	};
	const up = (next: PointerEvent) => finish(next, true);
	const key = (next: KeyboardEvent) => {
		if (!moved || !cancels(next)) return;
		next.preventDefault();
		next.stopImmediatePropagation();
		finish(next, false);
	};
	window.addEventListener("pointermove", move);
	window.addEventListener("pointerup", up);
	window.addEventListener("keydown", key, true);
}

function Layer({ id, depth }: { id: string; depth: number }) {
	const nodes = useStore((state) => state.snapshot.nodes);
	const node = nodes.get(id);
	const picked = useStore((state) => state.selection.includes(id));
	const pages = useStore((state) => state.snapshot.pages);
	const select = useStore((state) => state.select);
	const revealNode = useStore((state) => state.revealNode);
	const renaming = useRename((state) => state.id === id);
	const expanded = useExpanded((state) => state.ids.has(id));
	const members = useStore((state) => state.snapshot.roots.filter((other) => state.snapshot.nodes.get(other)?.section === id).join(" "));
	if (!node) return null;
	let Icon = node.kind ? rootIcons[node.kind] : SquareDashedIcon;
	if (node.tag === "instance") Icon = ComponentIcon;
	if (!node.kind && node.text && node.children.length === 0) Icon = TypeIcon;
	const component = node.tag === "instance" || node.kind === "component";
	const main = node.tag === "instance" ? nodes.get(node.component ?? "") : undefined;
	const label = node.name || main?.name || node.text?.slice(0, 40) || node.tag;
	const hint = !node.name && !node.text && node.tag !== "instance" ? (node.attrs["aria-label"] as string | undefined) : undefined;
	const root = !node.parent;
	const hidden = isHidden(node);
	const locked = isLocked(node);

	const row = (
		<div
			data-layer={id}
			style={{ paddingLeft: 4 + depth * 16 }}
			onPointerDown={(event) => {
				if (renaming || event.button !== 0 || (event.target as Element).closest("button[aria-label], input")) return;
				startLayerDrag(event, id);
			}}
			onContextMenu={(event) => {
				if (root) return;
				event.preventDefault();
				if (!useStore.getState().selection.includes(id)) select(id);
				canvasCommands.current?.openMenu(event.clientX, event.clientY);
			}}
			className={cn(
				"group/layer flex h-8 w-full items-center gap-1.5 rounded-lg pr-2 text-sm transition-colors duration-150 ease-out hover:bg-muted",
				root && "font-medium",
				picked && "bg-selected font-medium text-selected-foreground hover:bg-selected",
			)}
		>
			<button
				type="button"
				aria-label={expanded ? t("Collapse") : t("Expand")}
				onClick={() => toggleExpanded(id)}
				className={cn(
					"flex size-4 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground",
					picked && "text-selected-foreground",
					node.children.length === 0 && !members && "invisible",
				)}
			>
				<ChevronRightIcon className={cn("size-3 transition-transform duration-150", expanded && "rotate-90")} />
			</button>
			{renaming ? (
				<input
					autoFocus
					defaultValue={node.name ?? ""}
					placeholder={label}
					onFocus={(event) => event.target.select()}
					onBlur={(event) => renameLayer(id, event.target.value)}
					onKeyDown={(event) => {
						event.stopPropagation();
						if (event.key === "Enter") event.currentTarget.blur();
						if (event.key === "Escape") useRename.setState({ id: null });
					}}
					className="h-6 min-w-0 flex-1 rounded-md border border-ring/60 bg-background px-1.5 text-sm text-foreground outline-none"
				/>
			) : (
				<button
					type="button"
					onClick={(event) => {
						if (event.shiftKey || event.metaKey) return select(id, null, true);
						revealNode(id);
					}}
					onDoubleClick={() => useRename.setState({ id })}
					className={cn("flex min-w-0 flex-1 items-center gap-2 text-left", hidden && "opacity-50")}
				>
					<Icon className={cn("size-4 shrink-0 text-muted-foreground", component && "text-violet-500", picked && "text-selected-foreground")} />
					<Truncated text={label} />
					{hint && <span className="truncate text-xs font-normal text-muted-foreground">{hint}</span>}
					{root && node.frame && <span className="ml-auto pl-2 text-xs font-normal text-muted-foreground tabular-nums">{node.frame.width}</span>}
				</button>
			)}
			{!root && !renaming && (
				<div className={cn("ml-auto flex shrink-0 items-center", !hidden && !locked && "invisible group-hover/layer:visible")}>
					<button
						type="button"
						aria-label={hidden ? t("Show") : t("Hide")}
						onClick={() => toggleHidden([id])}
						className={cn(
							"flex size-5 items-center justify-center rounded text-muted-foreground hover:text-foreground",
							!hidden && locked && "invisible group-hover/layer:visible",
							picked && "text-selected-foreground",
						)}
					>
						{hidden ? <EyeOffIcon className="size-3.5" /> : <EyeIcon className="size-3.5" />}
					</button>
					<button
						type="button"
						aria-label={locked ? t("Unlock") : t("Lock")}
						onClick={() => toggleLocked([id])}
						className={cn(
							"flex size-5 items-center justify-center rounded text-muted-foreground hover:text-foreground",
							!locked && hidden && "invisible group-hover/layer:visible",
							picked && "text-selected-foreground",
						)}
					>
						{locked ? <LockIcon className="size-3.5" /> : <UnlockIcon className="size-3.5" />}
					</button>
				</div>
			)}
		</div>
	);

	return (
		<>
			{root ? (
				<ContextMenu>
					<ContextMenuTrigger render={<div />}>{row}</ContextMenuTrigger>
					<ContextMenuContent className="w-48">
						<ContextMenuItem onClick={() => useRename.setState({ id })}>{t("Rename")}</ContextMenuItem>
						{node.kind !== "component" && !members && (
							<ContextMenuSub>
								<ContextMenuSubTrigger>{t("Type")}</ContextMenuSubTrigger>
								<ContextMenuSubContent>
									{rootTypes.map((type) => {
										const active = node.kind === type.kind && (!("web" in type) || type.web === isResponsive(node));
										const frame = node.frame;
										let size: { width: number; height: number } | undefined;
										if ("web" in type && type.web && (frame?.width ?? 0) < 1024) size = { width: 1440, height: 900 };
										if ("web" in type && !type.web && (frame?.width ?? 0) >= 1024) size = { width: 390, height: 844 };
										return (
											<ContextMenuItem
												key={type.name}
												onClick={() => {
													if (active) return;
													apply([{ op: "update", id, kind: type.kind, ...(frame && size ? { frame: { ...frame, ...size } } : {}) }]);
												}}
											>
												{t(type.name)}
												{active && <CheckIcon className="ml-auto size-4" />}
											</ContextMenuItem>
										);
									})}
								</ContextMenuSubContent>
							</ContextMenuSub>
						)}
						{pages.length > 1 && (
							<ContextMenuSub>
								<ContextMenuSubTrigger>{t("Move to page")}</ContextMenuSubTrigger>
								<ContextMenuSubContent>
									{pages.map((page) => (
										<ContextMenuItem key={page.id} onClick={() => apply([{ op: "update", id, page: page.id }]).then(() => revealNode(id))}>
											{page.name}
										</ContextMenuItem>
									))}
								</ContextMenuSubContent>
							</ContextMenuSub>
						)}
						<ContextMenuSeparator />
						<ContextMenuItem variant="destructive" onClick={() => apply([{ op: "delete", id }]).then(() => select(null))}>
							{t("Delete")}
						</ContextMenuItem>
					</ContextMenuContent>
				</ContextMenu>
			) : (
				row
			)}
			{expanded && members && members.split(" ").map((member) => <Layer key={member} id={member} depth={depth + 1} />)}
			{expanded && node.children.map((child) => <Layer key={child} id={child} depth={depth + 1} />)}
		</>
	);
}

export function PagesTab() {
	useEffect(() => {
		revealAncestors();
		return useStore.subscribe((state, previous) => {
			if (state.selection !== previous.selection) revealAncestors();
		});
	}, []);

	const snapshot = useStore((state) => state.snapshot);
	const activePage = useStore((state) => state.page);
	const setPage = useStore((state) => state.setPage);
	const revealNode = useStore((state) => state.revealNode);
	const [renaming, setRenaming] = useState<string | null>(null);
	const page = snapshot.pages.some((item) => item.id === activePage) ? (activePage as string) : snapshot.pages[0].id;
	const { roots, pageCounts, entries, entryOf } = useMemo(() => {
		const counts = new Map<string, number>();
		const list: string[] = [];
		for (const id of snapshot.roots) {
			const owner = pageOf(snapshot, id);
			counts.set(owner, (counts.get(owner) ?? 0) + 1);
			if (owner === page) list.push(id);
		}
		const entryOf = new Map<string, string>();
		for (const id of list) {
			const section = snapshot.nodes.get(id)?.section;
			if (section && snapshot.nodes.has(section)) entryOf.set(id, section);
		}
		const entries = list.filter((id) => !entryOf.has(id));
		return { roots: list, pageCounts: counts, entries, entryOf };
	}, [snapshot, page]);
	const [query, setQuery] = useState("");
	const list = useRef<HTMLDivElement>(null);
	const [range, setRange] = useState({ start: 0, end: 60, top: 0, bottom: 0 });
	const heights = useRef(new Map<string, number>());
	const measure = useRef<ResizeObserver | null>(null);
	const search = query.trim().toLowerCase();
	const matches = search
		? [...snapshot.nodes.values()].filter((node) => node.name?.toLowerCase().includes(search) || node.text?.toLowerCase().includes(search)).slice(0, 100)
		: [];

	const shownRoots = useRef(entries);
	shownRoots.current = entries;
	const shownEntry = useRef(entryOf);
	shownEntry.current = entryOf;

	useEffect(() => {
		let frame = 0;
		const later = (run: () => void) => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => {
				frame = requestAnimationFrame(run);
			});
		};
		const reveal = (attempt: number) => {
			const { selected, snapshot } = useStore.getState();
			const element = list.current;
			const scroller = element?.closest<HTMLElement>(".overflow-y-auto");
			if (!selected || !element || !scroller) return;
			const box = scroller.getBoundingClientRect();
			const row = element.querySelector<HTMLElement>(`[data-layer="${CSS.escape(selected)}"]`);
			if (!row) {
				const root = rootOf(snapshot, selected);
				const index = shownRoots.current.indexOf(shownEntry.current.get(root) ?? root);
				if (index < 0 || attempt > 2) return;
				const before = shownRoots.current.slice(0, index).reduce((total, id) => total + (heights.current.get(id) ?? ROW), 0);
				scroller.scrollTop += element.getBoundingClientRect().top + before - box.top - box.height / 2;
				return later(() => reveal(attempt + 1));
			}
			const rect = row.getBoundingClientRect();
			if (rect.top >= box.top && rect.bottom <= box.bottom) return;
			scroller.scrollTop += rect.top - box.top - (box.height - rect.height) / 2;
		};
		const stop = useStore.subscribe((state, previous) => state.selected !== previous.selected && later(() => reveal(0)));
		return () => {
			stop();
			cancelAnimationFrame(frame);
		};
	}, []);

	useEffect(() => {
		const element = list.current;
		const scroller = element?.closest<HTMLElement>(".overflow-y-auto");
		if (!element || !scroller) return;
		let frame = 0;
		const update = () => {
			frame = 0;
			const offset = scroller.getBoundingClientRect().top - element.getBoundingClientRect().top;
			const margin = ROW * 20;
			const roots = shownRoots.current;
			let top = 0;
			let start = 0;
			while (start < roots.length && top + (heights.current.get(roots[start]) ?? ROW) < offset - margin)
				top += heights.current.get(roots[start++]) ?? ROW;
			let end = start;
			let bottom = top;
			while (end < roots.length && bottom < offset + scroller.clientHeight + margin) bottom += heights.current.get(roots[end++]) ?? ROW;
			let rest = 0;
			for (const id of roots.slice(end)) rest += heights.current.get(id) ?? ROW;
			setRange((current) =>
				current.start === start && current.end === end && current.top === top && current.bottom === rest ? current : { start, end, top, bottom: rest },
			);
		};
		const schedule = () => {
			if (!frame) frame = requestAnimationFrame(update);
		};
		measure.current = new ResizeObserver((entries) => {
			for (const entry of entries) {
				const id = (entry.target as HTMLElement).dataset.root;
				if (id) heights.current.set(id, (entry.target as HTMLElement).offsetHeight + 2);
			}
			schedule();
		});
		for (const root of element.querySelectorAll<HTMLElement>("[data-root]")) measure.current.observe(root);
		update();
		scroller.addEventListener("scroll", schedule, { passive: true });
		const observer = new ResizeObserver(schedule);
		observer.observe(scroller);
		return () => {
			scroller.removeEventListener("scroll", schedule);
			observer.disconnect();
			measure.current?.disconnect();
			measure.current = null;
			cancelAnimationFrame(frame);
		};
	}, []);

	async function addPage() {
		const [created] = await apply([{ op: "add_page", name: t("Page {count}", { count: snapshot.pages.length + 1 }) }]);
		const id = created?.ids[0];
		if (!id) return;
		setPage(id);
		setRenaming(id);
	}

	function rename(id: string, name: string) {
		setRenaming(null);
		const current = snapshot.pages.find((item) => item.id === id)?.name;
		if (name.trim() && name.trim() !== current) apply([{ op: "rename_page", id, name: name.trim() }]);
	}

	return (
		<>
			<label className="flex h-9 shrink-0 items-center gap-2 rounded-full border px-3 text-sm text-muted-foreground transition-colors duration-150 ease-out focus-within:border-ring/50">
				<SearchIcon className="size-4 shrink-0" />
				<span className="sr-only">{t("Search layers")}</span>
				<input
					type="search"
					value={query}
					placeholder={t("Search layers")}
					onChange={(event) => setQuery(event.target.value)}
					onKeyDown={(event) => event.key === "Escape" && setQuery("")}
					className="min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
				/>
			</label>
			{search && (
				<div className="mt-3 flex flex-col gap-0.5">
					{matches.length === 0 && <p className="px-2 text-sm text-muted-foreground">{t("No layers match.")}</p>}
					{matches.map((node) => (
						<button
							key={node.id}
							type="button"
							onClick={() => revealNode(node.id)}
							className="flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-sm transition-colors duration-150 ease-out hover:bg-muted"
						>
							<SquareDashedIcon className="size-4 shrink-0 text-muted-foreground" />
							<Truncated text={node.name || node.text?.slice(0, 40) || node.tag} />
						</button>
					))}
				</div>
			)}
			<div className={cn("mt-4 flex h-8 items-center justify-between pl-2", search && "hidden")}>
				<span className="text-[13px] font-medium text-muted-foreground">{t("Pages")}</span>
				<Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={t("Add page")} onClick={addPage}>
					<PlusIcon />
				</Button>
			</div>
			<div className={cn("flex flex-col gap-0.5", search && "hidden")}>
				{snapshot.pages.map((item) => {
					const count = pageCounts.get(item.id) ?? 0;
					if (renaming === item.id) {
						return (
							<input
								key={item.id}
								autoFocus
								defaultValue={item.name}
								onFocus={(event) => event.target.select()}
								onBlur={(event) => rename(item.id, event.target.value)}
								onKeyDown={(event) => {
									if (event.key === "Enter") event.currentTarget.blur();
									if (event.key === "Escape") setRenaming(null);
								}}
								className="h-8 rounded-lg border border-ring/60 bg-background px-2 text-sm outline-none"
							/>
						);
					}
					return (
						<ContextMenu key={item.id}>
							<ContextMenuTrigger
								render={
									<button
										type="button"
										onClick={() => setPage(item.id)}
										onDoubleClick={() => setRenaming(item.id)}
										className={cn(
											"flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-sm transition-colors duration-150 ease-out hover:bg-muted",
											item.id === page && "bg-muted font-medium",
										)}
									/>
								}
							>
								<FileIcon
									filled={item.id === page}
									className={cn("size-4 shrink-0 text-muted-foreground", item.id === page && "text-foreground")}
								/>
								<Truncated text={item.name} />
								<span className="ml-auto text-[13px] font-normal text-muted-foreground tabular-nums">{count}</span>
							</ContextMenuTrigger>
							<ContextMenuContent className="w-44">
								<ContextMenuItem onClick={() => setRenaming(item.id)}>{t("Rename")}</ContextMenuItem>
								<ContextMenuItem
									disabled={count < 2}
									onClick={() => {
										setPage(item.id);
										tidyUp(snapshot.roots.filter((id) => pageOf(snapshot, id) === item.id));
									}}
								>
									{t("Tidy up frames")}
								</ContextMenuItem>
								<ContextMenuSeparator />
								<ContextMenuItem
									variant="destructive"
									disabled={snapshot.pages.length === 1}
									onClick={() =>
										apply([
											...snapshot.roots.filter((id) => pageOf(snapshot, id) === item.id).map((id): Op => ({ op: "delete", id })),
											{ op: "delete_page", id: item.id },
										])
									}
								>
									{t("Delete page")}
								</ContextMenuItem>
							</ContextMenuContent>
						</ContextMenu>
					);
				})}
			</div>
			<div className={cn("flex flex-col gap-0.5", search && "hidden")}>
				<hr className="my-3" />
				<div className="flex h-8 items-center justify-between gap-2 pl-2">
					<Truncated
						text={t("Frames on {page}", { page: snapshot.pages.find((item) => item.id === page)?.name ?? t("this page") })}
						className="text-[13px] font-medium text-muted-foreground"
					/>
					<Button variant="ghost" size="sm" className="shrink-0 text-muted-foreground" disabled={roots.length < 2} onClick={() => tidyUp(roots)}>
						<LayoutGridIcon />
						{t("Tidy up")}
					</Button>
				</div>
				{roots.length === 0 && <p className="px-2 text-sm text-muted-foreground">{t("No frames on this page yet.")}</p>}
				<div ref={list} className="flex flex-col gap-0.5" style={{ paddingTop: range.top, paddingBottom: range.bottom }}>
					{entries.slice(range.start, range.end).map((id) => (
						<div
							key={id}
							data-root={id}
							ref={(node) => {
								if (!node) return;
								measure.current?.observe(node);
								return () => measure.current?.unobserve(node);
							}}
							className="flex flex-col gap-0.5"
						>
							<Layer id={id} depth={0} />
						</div>
					))}
				</div>
			</div>
		</>
	);
}

const FONT_FALLBACKS: Record<string, string> = { Serif: "ui-serif, Georgia, serif", Monospace: "ui-monospace, monospace" };
let fontList: Promise<GoogleFont[]> | null = null;

function setFont(name: string, font: GoogleFont, scope = "") {
	const { snapshot } = useStore.getState();
	const tokens: Record<string, string | null> = {
		[`${scope}${name}`]: `'${font.family}', ${FONT_FALLBACKS[font.category] ?? "ui-sans-serif, system-ui, sans-serif"}`,
		[`google:${font.family}`]: font.spec,
	};
	if (scope) return apply([{ op: "set_tokens", tokens }]);
	const previous = snapshot.tokens.find(([token]) => token === name)?.[1] ?? "";
	const others = snapshot.tokens.filter(([token]) => token.startsWith("--font-") && token !== name).map(([, value]) => value);
	for (const [family] of snapshot.fonts) {
		if (family !== font.family && previous.includes(family) && !others.some((value) => value.includes(family))) tokens[`google:${family}`] = null;
	}
	return apply([{ op: "set_tokens", tokens }]);
}

function FontPicker({ trigger, onPick }: { trigger: ReactElement; onPick: (font: GoogleFont) => void }) {
	const [open, setOpen] = useState(false);
	const [fonts, setFonts] = useState<GoogleFont[]>([]);
	const [query, setQuery] = useState("");
	const search = query.trim().toLowerCase();
	const matches = fonts.filter((font) => font.family.toLowerCase().includes(search)).slice(0, 40);

	function load(next: boolean) {
		setOpen(next);
		if (!next || fonts.length > 0) return;
		fontList ??= api.googleFonts();
		fontList.then(setFonts).catch((error) => {
			fontList = null;
			toast.add({ title: t("Could not load Google Fonts"), description: errorMessage(error), type: "error" });
		});
	}

	return (
		<Popover open={open} onOpenChange={load}>
			<PopoverTrigger render={trigger} />
			<PopoverContent align="start" className="w-72 gap-0 p-0">
				<div className="p-2">
					<Input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Search Google Fonts")} className="h-8" />
				</div>
				<div className="flex h-80 flex-col overflow-y-auto px-1 pb-1">
					{fonts.length === 0 && <p className="px-2 py-1.5 text-sm text-muted-foreground">{t("Loading fonts…")}</p>}
					{fonts.length > 0 && matches.length === 0 && (
						<p className="px-2 py-1.5 text-sm text-muted-foreground">{t('No font matches "{query}".', { query: query.trim() })}</p>
					)}
					{matches.map((font) => (
						<button
							key={font.family}
							type="button"
							onClick={() => {
								onPick(font);
								setOpen(false);
							}}
							className="flex h-9 shrink-0 items-center justify-between gap-2 rounded-md px-2 text-left transition-colors duration-150 ease-out hover:bg-muted"
						>
							<link
								rel="stylesheet"
								href={`https://fonts.googleapis.com/css2?family=${encodeURIComponent(font.family).replace(/%20/g, "+")}:${font.spec}&text=${encodeURIComponent(font.family)}&display=swap`}
							/>
							<span className="truncate text-[15px]" style={{ fontFamily: `'${font.family}', sans-serif` }}>
								{font.family}
							</span>
							<span className="shrink-0 text-xs text-muted-foreground">{font.category}</span>
						</button>
					))}
				</div>
			</PopoverContent>
		</Popover>
	);
}

export function calculate(input: string) {
	const units = new Set(input.match(/[a-z%]+/gi) ?? []);
	const [unit = ""] = units;
	if (units.size > 1 || !/^[\d.\s+\-*/()a-z%]+$/i.test(input) || !/[\d)]\s*[a-z%]*\s*[+\-*/]/i.test(input)) return input;
	if (unit && !/^(px|rem|em|%|ms|s|deg|vh|vw)$/.test(unit)) return input;
	const tokens = input.replace(/[a-z%]+/gi, "").match(/\d*\.?\d+|[+\-*/()]/g) ?? [];
	let index = 0;
	const factor = (): number => {
		const token = tokens[index++];
		if (token === "-") return -factor();
		if (token !== "(") return Number(token);
		const value = sum();
		return tokens[index++] === ")" ? value : Number.NaN;
	};
	const product = (): number => {
		let value = factor();
		while (tokens[index] === "*" || tokens[index] === "/") value = tokens[index++] === "*" ? value * factor() : value / factor();
		return value;
	};
	const sum = (): number => {
		let value = product();
		while (tokens[index] === "+" || tokens[index] === "-") value = tokens[index++] === "+" ? value + product() : value - product();
		return value;
	};
	const result = sum();
	if (index !== tokens.length || !Number.isFinite(result)) return input;
	return `${Math.round(result * 1000) / 1000}${unit}`;
}

function TokenRow({ name, value, dark, scope = "", overridden = false }: { name: string; value: string; dark?: string; scope?: string; overridden?: boolean }) {
	const color = name.startsWith("--color-");
	const font = /^--font-(?!weight)/.test(name);
	const hex = /^#[0-9a-f]{6}$/i.test(value);
	const set = (next: string | null) => next !== value && apply([{ op: "set_tokens", tokens: { [`${scope}${name}`]: next } }]);
	const setDark = (next: string | null) => next !== dark && apply([{ op: "set_tokens", tokens: { [`${scope}dark:${name}`]: next } }]);
	const darkHex = /^#[0-9a-f]{6}$/i.test(dark ?? value);

	return (
		<ContextMenu>
			<ContextMenuTrigger render={<div className="flex h-8 items-center gap-2 rounded-lg px-2 transition-colors duration-150 ease-out hover:bg-muted" />}>
				{font && (
					<FontPicker
						onPick={(picked) => setFont(name, picked, scope)}
						trigger={
							<button
								type="button"
								aria-label={t("Change {token}", { token: name })}
								className="grid size-5 shrink-0 place-items-center rounded-md text-xs ring-1 ring-foreground/15 hover:bg-background"
								style={{ fontFamily: value }}
							>
								Aa
							</button>
						}
					/>
				)}
				{color && (
					<label className="relative size-5 shrink-0 cursor-pointer rounded-md ring-1 ring-foreground/15" style={{ background: value }}>
						{hex && (
							<input
								type="color"
								aria-label={t("Change {token}", { token: name })}
								defaultValue={value}
								onChange={(event) => set(event.target.value)}
								className="absolute inset-0 size-full cursor-pointer opacity-0"
							/>
						)}
					</label>
				)}
				{color && (
					<label
						title={dark ? t("Dark mode: {value}", { value: dark }) : t("Set a dark mode value")}
						className={cn(
							"relative size-5 shrink-0 cursor-pointer rounded-md",
							dark ? "ring-1 ring-foreground/15" : "border border-dashed border-muted-foreground/50",
						)}
						style={{ background: dark }}
					>
						{!dark && <MoonIcon className="absolute inset-0.5 size-3.5 text-muted-foreground" />}
						{darkHex && (
							<input
								type="color"
								aria-label={t("Change the dark mode value of {token}", { token: name })}
								defaultValue={dark ?? value}
								onChange={(event) => setDark(event.target.value)}
								className="absolute inset-0 size-full cursor-pointer opacity-0"
							/>
						)}
					</label>
				)}
				<Truncated
					text={name.replace(/^--(color|font|radius|shadow)-/, "")}
					className={cn("w-24 shrink-0 text-[13px]", scope && !overridden && "text-muted-foreground")}
				/>
				<input
					key={value}
					defaultValue={value}
					aria-label={name}
					onBlur={(event) => {
						const next = calculate(event.target.value.trim());
						event.target.value = next || value;
						if (next) set(next);
					}}
					onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
					className="min-w-0 flex-1 bg-transparent font-mono text-xs text-muted-foreground outline-none focus:text-foreground"
				/>
			</ContextMenuTrigger>
			<ContextMenuContent className="w-48">
				{dark && <ContextMenuItem onClick={() => setDark(null)}>{t("Remove dark value")}</ContextMenuItem>}
				{scope && overridden && <ContextMenuItem onClick={() => set(null)}>{t("Reset to default")}</ContextMenuItem>}
				{!scope && (
					<ContextMenuItem
						variant="destructive"
						onClick={() => apply([{ op: "set_tokens", tokens: dark ? { [name]: null, [`dark:${name}`]: null } : { [name]: null } }])}
					>
						{t("Delete token")}
					</ContextMenuItem>
				)}
			</ContextMenuContent>
		</ContextMenu>
	);
}

function ThemeRow({ theme, active, frames, onPick }: { theme: Theme; active: boolean; frames: number; onPick: () => void }) {
	const [renaming, setRenaming] = useState(false);
	const roots = useStore((state) => [...new Set(state.selection.map((id) => rootOf(state.snapshot, id)))].join(" "));

	const remove = () => {
		const { snapshot } = useStore.getState();
		const names = [
			`theme:${theme.id}`,
			...Object.keys(theme.tokens).map((name) => `theme:${theme.id}:${name}`),
			...Object.keys(theme.dark).map((name) => `theme:${theme.id}:dark:${name}`),
		];
		const users = snapshot.roots.filter((id) => snapshot.nodes.get(id)?.theme === theme.id);
		apply([
			...users.map((id): Op => ({ op: "update", id, theme: "default" })),
			{ op: "set_tokens", tokens: Object.fromEntries(names.map((name) => [name, null])) },
		]);
	};

	return (
		<ContextMenu>
			<ContextMenuTrigger
				render={
					<div
						role="button"
						tabIndex={0}
						aria-pressed={active}
						onClick={onPick}
						onDoubleClick={() => theme.id && setRenaming(true)}
						onKeyDown={(event) => event.key === "Enter" && !renaming && onPick()}
						className={cn(
							"flex h-8 items-center gap-2 rounded-lg px-2 text-sm transition-colors duration-150 ease-out hover:bg-muted",
							active && "bg-muted",
						)}
					/>
				}
			>
				<CheckIcon className={cn("size-3.5 shrink-0", !active && "invisible")} />
				{renaming && (
					<input
						autoFocus
						defaultValue={theme.name}
						aria-label={t("Theme name")}
						onClick={(event) => event.stopPropagation()}
						onBlur={(event) => {
							setRenaming(false);
							const name = event.target.value.trim();
							if (name && name !== theme.name) apply([{ op: "set_tokens", tokens: { [`theme:${theme.id}`]: name } }]);
						}}
						onKeyDown={(event) => {
							if (event.key === "Enter") event.currentTarget.blur();
							if (event.key !== "Escape") return;
							event.currentTarget.value = theme.name;
							event.currentTarget.blur();
						}}
						className="min-w-0 flex-1 bg-transparent outline-none"
					/>
				)}
				{!renaming && <Truncated text={theme.name} className="min-w-0 flex-1" />}
				{frames > 0 && (
					<span className="shrink-0 text-xs text-muted-foreground tabular-nums">
						{frames === 1 ? t("1 frame") : t("{count} frames", { count: frames })}
					</span>
				)}
			</ContextMenuTrigger>
			<ContextMenuContent className="w-52">
				<ContextMenuItem
					disabled={!roots}
					onClick={() => apply(roots.split(" ").map((id): Op => ({ op: "update", id, theme: theme.id || "default" })))}
				>
					{t("Use on selected frames")}
				</ContextMenuItem>
				{theme.id && <ContextMenuItem onClick={() => setRenaming(true)}>{t("Rename")}</ContextMenuItem>}
				{theme.id && <ContextMenuSeparator />}
				{theme.id && (
					<ContextMenuItem variant="destructive" onClick={remove}>
						{t("Delete theme")}
					</ContextMenuItem>
				)}
			</ContextMenuContent>
		</ContextMenu>
	);
}

export function TokensTab() {
	const snapshot = useStore((state) => state.snapshot);
	const [editing, setEditing] = useState("");
	const current = snapshot.themes.find((theme) => theme.id === editing);
	const scope = current ? `theme:${current.id}:` : "";
	const frameCount = (id: string) =>
		snapshot.roots.filter((root) => {
			const theme = snapshot.nodes.get(root)?.theme;
			if (snapshot.nodes.get(root)?.kind === "component") return false;
			return snapshot.themes.some((item) => item.id === theme) ? theme === id : id === "";
		}).length;
	const addTheme = () => {
		const taken = new Set(snapshot.themes.map((theme) => theme.id));
		let index = snapshot.themes.length + 2;
		while (taken.has(`theme-${index}`)) index++;
		const id = `theme-${index}`;
		apply([{ op: "set_tokens", tokens: { [`theme:${id}`]: t("Theme {number}", { number: index }) } }]).then(() => setEditing(id));
	};
	const running = useStore((state) => isRunning(state.chat));
	const components = [
		...snapshot.roots.filter((id) => snapshot.nodes.get(id)?.kind === "component"),
		...[...snapshot.nodes.values()].filter((node) => node.kind === "component" && node.parent).map((node) => node.id),
	];
	const groups = [
		{ title: "Colors", label: t("Colors"), tokens: snapshot.tokens.filter(([name]) => name.startsWith("--color-")) },
		{ title: "Typography", label: t("Typography"), tokens: snapshot.tokens.filter(([name]) => /^--(font|text|tracking|leading)/.test(name)) },
		{ title: "Shape", label: t("Shape"), tokens: snapshot.tokens.filter(([name]) => !/^--(color|font|text|tracking|leading)/.test(name)) },
	].filter((group) => group.tokens.length > 0 || group.title === "Typography");
	const newFont = ["--font-sans", "--font-display", "--font-mono"].find((name) => !snapshot.tokens.some(([token]) => token === name));
	const project = useStore((state) => state.project);
	const [library, setLibrary] = useState<DesignSystem[]>([]);
	const hasDark = Object.keys(snapshot.darkTokens).some((name) => name.startsWith("--color-"));

	async function saveSystem() {
		if (!project) return;
		try {
			const system = await api.saveDesignSystem(project.id, project.name);
			toast.add({
				title: t('Saved "{name}"', { name: system.name }),
				description: t("Use it in any project from this tab or from Home."),
				type: "success",
			});
		} catch (error) {
			toast.add({ title: t("Could not save the design system"), description: errorMessage(error), type: "error" });
		}
	}

	async function applySystem(system: DesignSystem) {
		if (!project) return;
		const report = await api.applyDesignSystem(project.id, system.id).catch((error) => {
			toast.add({ title: t("Could not use the design system"), description: errorMessage(error), type: "error" });
			return null;
		});
		if (!report) return;
		const skipped = report.failed.length;
		let description = t("Tokens and components were added.");
		if (skipped === 1) description = t("1 component was already in this project.");
		else if (skipped > 1) description = t("{count} components were already in this project.", { count: skipped });
		toast.add({
			title: t("Using {name}", { name: system.name }),
			description,
			type: "success",
		});
	}

	const generate = () =>
		send(
			[
				{
					type: "text",
					text:
						snapshot.tokens.length > 0
							? "Update the design system: read the design-system skill, add tokens and components that are missing from the frames, and rewrite any frame that still uses raw values."
							: "Create the design system of this project: read the design-system skill and follow its method for generating a design system from existing frames.",
				},
			],
			{ solo: true },
		);

	return (
		<>
			<div className="flex h-9 items-center justify-between">
				<span className="text-[15px] font-medium">{project?.name ? t("{name} theme", { name: project.name }) : t("Theme")}</span>
				<Button variant="ghost" size="sm" disabled={running} onClick={generate}>
					<SparklesIcon />
					{snapshot.tokens.length > 0 ? t("Update") : t("Generate")}
				</Button>
			</div>
			<div className="mt-2 flex gap-2 pb-2">
				<DropdownMenu
					onOpenChange={(open) =>
						open && api.listDesignSystems().then((systems) => setLibrary(systems.filter((system) => system.project !== project?.id)))
					}
				>
					<DropdownMenuTrigger render={<Button variant="outline" className="h-9 flex-1 rounded-full" />}>
						<LibraryIcon />
						{t("Use saved")}
					</DropdownMenuTrigger>
					<DropdownMenuContent align="start" className="w-64">
						<DropdownMenuGroup>
							<DropdownMenuLabel>{t("Saved design systems")}</DropdownMenuLabel>
							{library.length === 0 && (
								<p className="px-2 py-1.5 text-sm text-muted-foreground">{t("Save a project's design system to reuse it here.")}</p>
							)}
							{library.map((system) => (
								<DropdownMenuItem key={system.id} onClick={() => applySystem(system)} className="flex-col items-stretch gap-1.5">
									<DesignSystemPreview system={system} className="h-16 rounded-md p-2.5 [&_span.text-3xl]:text-xl" />
									<span className="truncate text-sm">{system.name}</span>
								</DropdownMenuItem>
							))}
						</DropdownMenuGroup>
					</DropdownMenuContent>
				</DropdownMenu>
				<Button
					variant="outline"
					className="h-9 flex-1 rounded-full"
					disabled={snapshot.tokens.length === 0 && components.length === 0}
					onClick={saveSystem}
				>
					<BookmarkPlusIcon />
					{t("Save")}
				</Button>
			</div>
			{snapshot.tokens.length > 0 && (
				<div className="flex flex-col">
					<div className="flex items-center justify-between pt-3 pb-1">
						<span className="px-1 text-[13px] font-medium text-muted-foreground">{t("Themes")}</span>
						<Button variant="ghost" size="icon-xs" className="text-muted-foreground" aria-label={t("Add theme")} onClick={addTheme}>
							<PlusIcon />
						</Button>
					</div>
					{[{ id: "", name: t("Default"), tokens: {}, dark: {} }, ...snapshot.themes].map((theme) => (
						<ThemeRow
							key={theme.id}
							theme={theme}
							active={(current?.id ?? "") === theme.id}
							frames={frameCount(theme.id)}
							onPick={() => setEditing(theme.id)}
						/>
					))}
				</div>
			)}
			{snapshot.tokens.length === 0 && (
				<p className="px-1 pb-2 text-sm text-muted-foreground">
					{t("No design tokens yet. Generate them from your frames so every screen follows one theme you can change in one place.")}
				</p>
			)}
			{groups.map((group) => (
				<div key={group.title} className="flex flex-col">
					<div className="flex items-center justify-between pt-3 pb-1">
						<span className="px-1 text-[13px] font-medium text-muted-foreground">{group.label}</span>
						{group.title === "Colors" && (
							<Button variant="ghost" size="sm" className="h-7 text-muted-foreground" disabled={running} onClick={() => darkTheme(hasDark)}>
								<MoonIcon />
								{hasDark ? t("Update dark theme") : t("Dark theme")}
							</Button>
						)}
						{group.title === "Typography" && newFont && (
							<FontPicker
								onPick={(font) => setFont(newFont, font)}
								trigger={
									<Button variant="ghost" size="sm" className="h-7 text-muted-foreground">
										<PlusIcon />
										{t("Add font")}
									</Button>
								}
							/>
						)}
					</div>
					{group.tokens.map(([name, value]) => (
						<TokenRow
							key={`${scope}${name}`}
							name={name}
							scope={scope}
							overridden={Boolean(current && name in current.tokens)}
							value={current?.tokens[name] ?? value}
							dark={current?.dark[name] ?? snapshot.darkTokens[name]}
						/>
					))}
				</div>
			))}
		</>
	);
}

export function ComponentsTab() {
	const snapshot = useStore((state) => state.snapshot);
	const selected = useStore((state) => state.selected);
	const revealNode = useStore((state) => state.revealNode);
	const components = [
		...snapshot.roots.filter((id) => snapshot.nodes.get(id)?.kind === "component"),
		...[...snapshot.nodes.values()].filter((node) => node.kind === "component" && node.parent).map((node) => node.id),
	];
	const uses = new Map<string, number>();
	for (const node of snapshot.nodes.values()) {
		if (node.component) uses.set(node.component, (uses.get(node.component) ?? 0) + 1);
	}

	return (
		<>
			{components.length === 0 && <p className="px-1 text-sm text-muted-foreground">{t("No components yet.")}</p>}
			{components.map((id) => {
				const node = snapshot.nodes.get(id);
				const count = uses.get(id) ?? 0;
				return (
					<button
						key={id}
						type="button"
						onClick={() => revealNode(id)}
						className={cn(
							"flex h-11 w-full shrink-0 items-center gap-2.5 rounded-lg px-2 text-left transition-colors duration-150 ease-out hover:bg-muted",
							selected === id && "bg-selected text-selected-foreground hover:bg-selected",
						)}
					>
						<ComponentIcon className="size-4 shrink-0 text-violet-500" />
						<span className="flex min-w-0 flex-col">
							<Truncated text={node?.name || id} className="text-sm" />
							<span className="truncate text-xs text-muted-foreground">
								{count === 1 ? t("1 instance") : t("{count} instances", { count })} ·{" "}
								{snapshot.pages.find((page) => page.id === pageOf(snapshot, rootOf(snapshot, id)))?.name}
							</span>
						</span>
					</button>
				);
			})}
		</>
	);
}
