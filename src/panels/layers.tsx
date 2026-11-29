import {
	BookmarkPlusIcon,
	ChevronRightIcon,
	LibraryIcon,
	ComponentIcon,
	FileIcon,
	FrameIcon,
	PlusIcon,
	RectangleHorizontalIcon,
	SparklesIcon,
	SquareDashedIcon,
	TypeIcon,
} from "lucide-react";
import { useState } from "react";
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
import { SidebarContent, SidebarHeader } from "@/components/ui/sidebar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { api, type DesignSystem, errorMessage, type Op } from "@/lib/api";
import { DesignSystemPreview } from "@/components/design-system-preview";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { pageOf, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Truncated } from "@/components/truncated";
import { isRunning, send } from "@/agent/chat";
import { tidyUp } from "@/canvas/actions";

const rootIcons = { screen: FrameIcon, section: RectangleHorizontalIcon, component: ComponentIcon };

async function apply(ops: Op[]) {
	const project = useStore.getState().project;
	if (!project) return [];
	const report = await api.applyOps(project.id, ops).catch((error) => ({ applied: [], failed: [{ index: 0, error: errorMessage(error) }] }));
	for (const failed of report.failed) toast.add({ title: "Could not apply the change", description: failed.error, type: "error" });
	return report.applied;
}

function Layer({ id, depth }: { id: string; depth: number }) {
	const nodes = useStore((state) => state.snapshot.nodes);
	const node = nodes.get(id);
	const selected = useStore((state) => state.selected);
	const picked = useStore((state) => state.selection.includes(id));
	const pages = useStore((state) => state.snapshot.pages);
	const select = useStore((state) => state.select);
	const revealNode = useStore((state) => state.revealNode);
	const [open, setOpen] = useState<boolean | null>(null);
	if (!node) return null;
	let Icon = node.kind ? rootIcons[node.kind] : SquareDashedIcon;
	if (node.tag === "instance") Icon = ComponentIcon;
	if (!node.kind && node.text && node.children.length === 0) Icon = TypeIcon;
	const label = node.name || (node.tag === "instance" ? `instance of ${node.component}` : node.text?.slice(0, 40) || node.tag);
	let ancestor = selected === id ? null : selected;
	while (ancestor && ancestor !== id) ancestor = nodes.get(ancestor)?.parent || null;
	const expanded = open ?? ancestor === id;
	const root = depth === 0;

	const row = (
		<div
			style={{ paddingLeft: 4 + depth * 12 }}
			className={cn(
				"group/layer flex h-7 w-full items-center gap-1 rounded-md pr-2 text-[0.8rem] text-sidebar-foreground/80 hover:bg-sidebar-accent",
				picked && "bg-sidebar-accent text-sidebar-accent-foreground",
				root && "font-medium text-sidebar-foreground",
			)}
		>
			<button
				type="button"
				aria-label={expanded ? "Collapse" : "Expand"}
				onClick={() => setOpen(!expanded)}
				className={cn("flex size-4 shrink-0 items-center justify-center text-muted-foreground", node.children.length === 0 && "invisible")}
			>
				<ChevronRightIcon className={cn("size-3 transition-transform duration-150", expanded && "rotate-90")} />
			</button>
			<button
				type="button"
				onClick={(event) => {
					if (event.shiftKey || event.metaKey) return select(id, null, true);
					if (root) return revealNode(id);
					select(id);
				}}
				className="flex min-w-0 flex-1 items-center gap-2 text-left"
			>
				<Icon className="size-3.5 shrink-0 text-muted-foreground" />
				<Truncated text={label} />
			</button>
		</div>
	);

	return (
		<>
			{root ? (
				<ContextMenu>
					<ContextMenuTrigger render={<div />}>{row}</ContextMenuTrigger>
					<ContextMenuContent className="w-48">
						{pages.length > 1 && (
							<>
								<ContextMenuSub>
									<ContextMenuSubTrigger>Move to page</ContextMenuSubTrigger>
									<ContextMenuSubContent>
										{pages.map((page) => (
											<ContextMenuItem
												key={page.id}
												onClick={() => apply([{ op: "update", id, page: page.id }]).then(() => revealNode(id))}
											>
												{page.name}
											</ContextMenuItem>
										))}
									</ContextMenuSubContent>
								</ContextMenuSub>
								<ContextMenuSeparator />
							</>
						)}
						<ContextMenuItem variant="destructive" onClick={() => apply([{ op: "delete", id }]).then(() => select(null))}>
							Delete
						</ContextMenuItem>
					</ContextMenuContent>
				</ContextMenu>
			) : (
				row
			)}
			{expanded && node.children.map((child) => <Layer key={child} id={child} depth={depth + 1} />)}
		</>
	);
}

function PagesTab() {
	const snapshot = useStore((state) => state.snapshot);
	const activePage = useStore((state) => state.page);
	const setPage = useStore((state) => state.setPage);
	const [renaming, setRenaming] = useState<string | null>(null);
	const page = snapshot.pages.some((item) => item.id === activePage) ? (activePage as string) : snapshot.pages[0].id;
	const roots = snapshot.roots.filter((id) => pageOf(snapshot, id) === page);

	async function addPage() {
		const [created] = await apply([{ op: "add_page", name: `Page ${snapshot.pages.length + 1}` }]);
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
			<div className="flex h-7 items-center justify-between px-2">
				<span className="text-xs font-medium text-muted-foreground">Pages</span>
				<Button variant="ghost" size="icon-xs" aria-label="Add page" onClick={addPage}>
					<PlusIcon />
				</Button>
			</div>
			<div className="flex flex-col gap-0.5">
				{snapshot.pages.map((item) => {
					const count = snapshot.roots.filter((id) => pageOf(snapshot, id) === item.id).length;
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
								className="h-7 rounded-md border border-ring/60 bg-background px-2 text-[0.8rem] outline-none"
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
											"flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[0.8rem] text-sidebar-foreground/80 hover:bg-sidebar-accent",
											item.id === page && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
										)}
									/>
								}
							>
								<FileIcon className="size-3.5 shrink-0 text-muted-foreground" />
								<Truncated text={item.name} />
								<span className="ml-auto text-xs text-muted-foreground tabular-nums">{count}</span>
							</ContextMenuTrigger>
							<ContextMenuContent className="w-44">
								<ContextMenuItem onClick={() => setRenaming(item.id)}>Rename</ContextMenuItem>
								<ContextMenuItem
									disabled={count < 2}
									onClick={() => {
										setPage(item.id);
										tidyUp(snapshot.roots.filter((id) => pageOf(snapshot, id) === item.id));
									}}
								>
									Tidy up frames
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
									Delete page
								</ContextMenuItem>
							</ContextMenuContent>
						</ContextMenu>
					);
				})}
			</div>
			<div className="mx-2 my-2 border-t" />
			{roots.length === 0 && <p className="px-2 text-sm text-muted-foreground">No frames on this page yet.</p>}
			{roots.map((id) => (
				<Layer key={id} id={id} depth={0} />
			))}
		</>
	);
}

function TokenRow({ name, value }: { name: string; value: string }) {
	const color = name.startsWith("--color-");
	const hex = /^#[0-9a-f]{6}$/i.test(value);
	const set = (next: string | null) => next !== value && apply([{ op: "set_tokens", tokens: { [name]: next } }]);

	return (
		<ContextMenu>
			<ContextMenuTrigger render={<div className="flex h-7 items-center gap-2 rounded-md px-2 hover:bg-sidebar-accent" />}>
				{color && (
					<label className="relative size-4 shrink-0 cursor-pointer rounded-sm ring-1 ring-foreground/15" style={{ background: value }}>
						{hex && (
							<input
								type="color"
								aria-label={`Change ${name}`}
								defaultValue={value}
								onChange={(event) => set(event.target.value)}
								className="absolute inset-0 size-full cursor-pointer opacity-0"
							/>
						)}
					</label>
				)}
				<Truncated text={name.replace(/^--(color|font|radius|shadow)-/, "")} className="w-24 shrink-0 text-[0.8rem]" />
				<input
					key={value}
					defaultValue={value}
					aria-label={name}
					onBlur={(event) => event.target.value.trim() && set(event.target.value.trim())}
					onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
					className="min-w-0 flex-1 bg-transparent font-mono text-xs text-muted-foreground outline-none focus:text-foreground"
				/>
			</ContextMenuTrigger>
			<ContextMenuContent className="w-44">
				<ContextMenuItem variant="destructive" onClick={() => set(null)}>
					Delete token
				</ContextMenuItem>
			</ContextMenuContent>
		</ContextMenu>
	);
}

function DesignSystemTab() {
	const snapshot = useStore((state) => state.snapshot);
	const selected = useStore((state) => state.selected);
	const revealNode = useStore((state) => state.revealNode);
	const running = useStore((state) => isRunning(state.chat));
	const components = snapshot.roots.filter((id) => snapshot.nodes.get(id)?.kind === "component");
	const uses = new Map<string, number>();
	for (const node of snapshot.nodes.values()) {
		if (node.component) uses.set(node.component, (uses.get(node.component) ?? 0) + 1);
	}
	const groups = [
		{ title: "Colors", tokens: snapshot.tokens.filter(([name]) => name.startsWith("--color-")) },
		{ title: "Typography", tokens: snapshot.tokens.filter(([name]) => /^--(font|text|tracking|leading)/.test(name)) },
		{ title: "Shape", tokens: snapshot.tokens.filter(([name]) => !/^--(color|font|text|tracking|leading)/.test(name)) },
	].filter((group) => group.tokens.length > 0);
	const project = useStore((state) => state.project);
	const [library, setLibrary] = useState<DesignSystem[]>([]);

	async function saveSystem() {
		if (!project) return;
		try {
			const system = await api.saveDesignSystem(project.id, project.name);
			toast.add({ title: `Saved "${system.name}"`, description: "Use it in any project from this tab or from Home.", type: "success" });
		} catch (error) {
			toast.add({ title: "Could not save the design system", description: errorMessage(error), type: "error" });
		}
	}

	async function applySystem(system: DesignSystem) {
		if (!project) return;
		const report = await api.applyDesignSystem(project.id, system.id).catch((error) => {
			toast.add({ title: "Could not use the design system", description: errorMessage(error), type: "error" });
			return null;
		});
		if (!report) return;
		const skipped = report.failed.length;
		toast.add({
			title: `Using ${system.name}`,
			description:
				skipped > 0 ? `${skipped} component${skipped === 1 ? " was" : "s were"} already in this project.` : "Tokens and components were added.",
			type: "success",
		});
	}

	const generate = () =>
		send([
			{
				type: "text",
				text:
					snapshot.tokens.length > 0
						? "Update the design system: read the design-system skill, add tokens and components that are missing from the frames, and rewrite any frame that still uses raw values."
						: "Create the design system of this project: read the design-system skill and follow its method for generating a design system from existing frames.",
			},
		]);

	return (
		<>
			<div className="flex h-7 items-center justify-between px-2">
				<span className="text-xs font-medium text-muted-foreground">Theme</span>
				<Button variant="ghost" size="xs" className="text-muted-foreground" disabled={running} onClick={generate}>
					<SparklesIcon />
					{snapshot.tokens.length > 0 ? "Update" : "Generate"}
				</Button>
			</div>
			<div className="flex gap-1 px-2 pb-1">
				<DropdownMenu
					onOpenChange={(open) =>
						open && api.listDesignSystems().then((systems) => setLibrary(systems.filter((system) => system.project !== project?.id)))
					}
				>
					<DropdownMenuTrigger render={<Button variant="outline" size="xs" className="flex-1" />}>
						<LibraryIcon />
						Use saved
					</DropdownMenuTrigger>
					<DropdownMenuContent align="start" className="w-64">
						<DropdownMenuGroup>
							<DropdownMenuLabel>Saved design systems</DropdownMenuLabel>
							{library.length === 0 && (
								<p className="px-2 py-1.5 text-sm text-muted-foreground">Save a project's design system to reuse it here.</p>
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
				<Button variant="outline" size="xs" className="flex-1" disabled={snapshot.tokens.length === 0 && components.length === 0} onClick={saveSystem}>
					<BookmarkPlusIcon />
					Save to library
				</Button>
			</div>
			{groups.length === 0 && (
				<p className="px-2 pb-2 text-sm text-muted-foreground">
					No design tokens yet. Generate them from your frames so every screen follows one theme you can change in one place.
				</p>
			)}
			{groups.map((group) => (
				<div key={group.title} className="flex flex-col">
					<span className="px-2 pt-2 pb-1 text-xs text-muted-foreground">{group.title}</span>
					{group.tokens.map(([name, value]) => (
						<TokenRow key={name} name={name} value={value} />
					))}
				</div>
			))}
			<div className="mx-2 my-2 border-t" />
			<span className="px-2 pb-1 text-xs font-medium text-muted-foreground">Components</span>
			{components.length === 0 && <p className="px-2 text-sm text-muted-foreground">No components yet.</p>}
			{components.map((id) => {
				const node = snapshot.nodes.get(id);
				const count = uses.get(id) ?? 0;
				return (
					<button
						key={id}
						type="button"
						onClick={() => revealNode(id)}
						className={cn(
							"flex h-11 w-full shrink-0 items-center gap-2.5 rounded-md px-2 text-left hover:bg-sidebar-accent",
							selected === id && "bg-sidebar-accent text-sidebar-accent-foreground",
						)}
					>
						<ComponentIcon className="size-4 shrink-0 text-violet-400" />
						<span className="flex min-w-0 flex-col">
							<Truncated text={node?.name || id} className="text-[0.8rem]" />
							<span className="truncate text-xs text-muted-foreground">
								{count === 1 ? "1 instance" : `${count} instances`} · {snapshot.pages.find((page) => page.id === pageOf(snapshot, id))?.name}
							</span>
						</span>
					</button>
				);
			})}
		</>
	);
}

export function LayersPanel() {
	return (
		<Tabs defaultValue="pages" className="min-h-0 flex-1 gap-0">
			<SidebarHeader className="p-3">
				<TabsList className="w-full">
					<TabsTrigger value="pages">Pages</TabsTrigger>
					<TabsTrigger value="system">Design system</TabsTrigger>
				</TabsList>
			</SidebarHeader>
			<SidebarContent className="gap-0.5 px-2 pb-3">
				<TabsContent value="pages" className="flex flex-col gap-0.5 animate-in fade-in-0 duration-200">
					<PagesTab />
				</TabsContent>
				<TabsContent value="system" className="flex flex-col gap-0.5 animate-in fade-in-0 duration-200">
					<DesignSystemTab />
				</TabsContent>
			</SidebarContent>
		</Tabs>
	);
}
