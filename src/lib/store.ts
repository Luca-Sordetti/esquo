import { Channel } from "@tauri-apps/api/core";
import * as Y from "yjs";
import { create } from "zustand";
import type { Chat } from "@/agent/chat";
import { toast } from "@/components/ui/toast";
import { api, editHooks, errorMessage, type Frame, type ModelOption, type ProjectMeta, type Provider, type RootKind, type Settings } from "@/lib/api";
import { t } from "@/lib/i18n";

export type Override = { text?: string; class?: string; attrs?: Record<string, unknown>; hidden?: boolean };

export type PropDef =
	| { type: "variant"; options: string[]; default: string }
	| { type: "text"; node: string; default?: string }
	| { type: "boolean"; node?: string; default: boolean };

export function resolveProps(component: string, definition: Record<string, PropDef>, values: Record<string, unknown>, overrides: Record<string, Override>) {
	const out: Record<string, Override> = {};
	const merge = (node: string, patch: Override) => {
		const current = out[node];
		out[node] = { ...current, ...patch, attrs: { ...current?.attrs, ...patch.attrs } };
	};
	const root: Record<string, string> = {};
	for (const [name, prop] of Object.entries(definition)) {
		const value = values[name] ?? prop.default;
		if (prop.type === "variant" && typeof value === "string") root[`data-${name}`] = value;
		if (prop.type === "text" && typeof value === "string") merge(prop.node, { text: value });
		if (prop.type === "boolean" && typeof value === "boolean") {
			root[`data-${name}`] = String(value);
			if (prop.node && !value) merge(prop.node, { hidden: true });
		}
	}
	if (Object.keys(root).length > 0) merge(component, { attrs: root });
	for (const [node, patch] of Object.entries(overrides)) merge(node, patch);
	return out;
}

export type DocNode = {
	id: string;
	tag: string;
	class: string;
	text?: string;
	attrs: Record<string, unknown>;
	style: Record<string, string>;
	children: string[];
	parent: string;
	component?: string;
	overrides?: Record<string, Override>;
	props?: Record<string, unknown>;
	kind?: RootKind;
	name?: string;
	frame?: Frame;
	page?: string;
	mode?: "dark";
	theme?: string;
	section?: string;
};

export type Page = { id: string; name: string };

export type Theme = { id: string; name: string; tokens: Record<string, string>; dark: Record<string, string> };

export type Snapshot = {
	roots: string[];
	nodes: Map<string, DocNode>;
	pages: Page[];
	tokens: [string, string][];
	darkTokens: Record<string, string>;
	themes: Theme[];
	fonts: [string, string][];
	theme: string;
};

export function themeClass(snapshot: Snapshot, root: DocNode | undefined) {
	return root?.theme && snapshot.themes.some((item) => item.id === root.theme) ? `theme-${root.theme}` : "";
}

export function pageOf(snapshot: Snapshot, root: string) {
	const page = snapshot.nodes.get(root)?.page;
	return snapshot.pages.some((item) => item.id === page) ? (page as string) : snapshot.pages[0].id;
}

export type SettingsTab = "general" | "providers" | "servers" | "images" | "skills" | "learn" | "connect";

export type SignalDraft = { nodeId: string; verdict: "like" | "dislike" };

type State = {
	dataDir: string;
	projects: ProjectMeta[];
	project: ProjectMeta | null;
	tabs: ProjectMeta[];
	closedTabs: string[];
	snapshot: Snapshot;
	selected: string | null;
	selection: string[];
	moving: { base: Record<string, { x: number; y: number }>; dx: number; dy: number } | null;
	ghost: { x: number; y: number; width: number; height: number }[] | null;
	part: string | null;
	page: string | null;
	reveal: { id: string; node?: string; at: number } | null;
	chat: Chat;
	cursors: Record<string, { label: string; slot: number; root: string; node: string; action: "editing" | "reading" }>;
	assetVersions: Record<string, number>;
	following: string | null;
	models: Record<Provider, ModelOption[]> | null;
	signalDraft: SignalDraft | null;
	tasteVersion: number;
	settings: Settings | null;
	settingsOpen: boolean;
	settingsTab: SettingsTab;
	select: (id: string | null, part?: string | null, additive?: boolean) => void;
	selectMany: (ids: string[]) => void;
	setPage: (page: string) => void;
	revealNode: (id: string) => void;
	setSignalDraft: (draft: SignalDraft | null) => void;
	openSettings: (tab?: SettingsTab) => void;
	refreshProjects: () => Promise<void>;
	openProject: (project: ProjectMeta) => Promise<void>;
	closeProject: () => void;
	closeTab: (id: string) => void;
	reopenTab: () => Promise<void>;
};

const defaultPages: Page[] = [{ id: "page", name: "Page 1" }];

export async function loadChat(projectId: string, chatId: string) {
	const chat = liveChats.get(chatId)?.chat;
	if (chat) return chat;
	const saved = await api.loadChat<Chat>(projectId, chatId);
	return {
		...saved,
		turns: saved.turns.map((turn) => ({
			...turn,
			runs: turn.runs.map((run) => (run.running ? { ...run, running: false, ended: run.ended ?? saved.updated } : run)),
		})),
	};
}

export const liveChats = new Map<string, { projectId: string; chat: Chat }>();

const empty: Snapshot = { roots: [], nodes: new Map(), pages: defaultPages, tokens: [], darkTokens: {}, themes: [], fonts: [], theme: "" };

let modelRequest = 0;
let nextModelCheck = 0;

export async function refreshModels(force = false) {
	if (!force && Date.now() < nextModelCheck) return;
	const request = ++modelRequest;
	nextModelCheck = Date.now() + 5 * 60_000;
	try {
		const models = await api.agentModels();
		if (request === modelRequest) useStore.setState({ models });
	} catch (error) {
		if (request !== modelRequest) return;
		nextModelCheck = 0;
		toast.add({ title: t("Could not check the providers"), description: errorMessage(error), type: "error" });
	}
}

export function savedChoice(settings: Settings | null, provider: Provider) {
	switch (provider) {
		case "claude":
			return { model: settings?.claudeModel, effort: settings?.claudeEffort ?? "" };
		case "codex":
			return { model: settings?.codexModel, effort: settings?.codexEffort ?? "" };
		case "opencode":
			return { model: settings?.opencodeModel, effort: "" };
		case "agy":
			return { model: settings?.agyModel, effort: "" };
	}
}

export function newChat(previous?: Chat): Chat {
	const { settings, models } = useStore.getState();
	const preferred = settings?.provider ?? previous?.provider ?? "claude";
	const provider = [preferred, ...(Object.keys(models ?? {}) as Provider[])].find((item) => models?.[item]?.length) ?? preferred;
	const list = models?.[provider] ?? [];
	const saved = savedChoice(settings, provider);
	const model = list.find((item) => item.id === saved.model) ?? list[0];
	const effort = model?.efforts.includes(saved.effort) ? saved.effort : model?.defaultEffort;
	return {
		id: crypto.randomUUID(),
		title: t("New chat"),
		created: Date.now(),
		updated: Date.now(),
		provider,
		model: model?.id ?? saved.model ?? previous?.model ?? "",
		effort: effort ?? saved.effort,
		agents: previous?.agents ?? { count: 1, mode: "divide", explore: 0, focus: "style" },
		resume: {},
		turns: [],
	};
}

let current: Y.Doc | null = null;
const docs = new Map<string, Y.Doc>();
const loading = new Map<string, Promise<Y.Doc>>();

export function loadDoc(projectId: string) {
	const pending = loading.get(projectId);
	if (pending) return pending;
	const existing = docs.get(projectId);
	if (existing) return Promise.resolve(existing);
	const loaded = subscribe(projectId).finally(() => loading.delete(projectId));
	loading.set(projectId, loaded);
	return loaded;
}

async function subscribe(projectId: string) {
	const created = new Y.Doc();
	docs.set(projectId, created);
	let frame = 0;
	created.on("update", () => {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(() => {
			if (current !== created) return;
			const snapshot = read(created);
			const { selection, selected } = useStore.getState();
			const kept = selection.filter((id) => snapshot.nodes.has(id));
			if (kept.length === selection.length) return useStore.setState({ snapshot });
			const primary = selected && snapshot.nodes.has(selected) ? selected : (kept.at(-1) ?? null);
			useStore.setState({ snapshot, selection: kept, selected: primary, part: primary === selected ? useStore.getState().part : null });
		});
	});
	const updates = new Channel<ArrayBuffer>();
	updates.onmessage = (update) => docs.get(projectId) === created && Y.applyUpdate(created, new Uint8Array(update));
	Y.applyUpdate(created, new Uint8Array(await api.openProject(projectId, updates)));
	return created;
}

export function snapshotOf(projectId: string) {
	const doc = docs.get(projectId);
	return doc ? read(doc) : null;
}
const parked = new Map<string, { page: string | null; chat: string }>();

function read(doc: Y.Doc): Snapshot {
	const nodes = new Map<string, DocNode>();
	doc.getMap<Y.Map<unknown>>("nodes").forEach((node, id) => {
		const children = node.get("children") as Y.Array<string> | undefined;
		nodes.set(id, {
			id,
			tag: (node.get("tag") as string) ?? "div",
			class: (node.get("class") as string) ?? "",
			text: node.get("text") as string | undefined,
			attrs: (node.get("attrs") as Record<string, unknown>) ?? {},
			style: (node.get("style") as Record<string, string>) ?? {},
			children: children?.toArray() ?? [],
			parent: (node.get("parent") as string) ?? "",
			component: node.get("component") as string | undefined,
			overrides: node.get("overrides") as Record<string, Override> | undefined,
			props: node.get("props") as Record<string, unknown> | undefined,
			kind: node.get("kind") as RootKind | undefined,
			name: node.get("name") as string | undefined,
			frame: node.get("frame") as Frame | undefined,
			page: node.get("page") as string | undefined,
			mode: node.get("mode") === "dark" ? "dark" : undefined,
			theme: node.get("theme") as string | undefined,
			section: node.get("section") as string | undefined,
		});
	});
	const pages = [...doc.getMap<{ name: string; order: number }>("pages").entries()]
		.sort(([, a], [, b]) => a.order - b.order)
		.map(([id, page]) => ({ id, name: page.name }));
	const entries = [...doc.getMap<string>("tokens").entries()].sort(([a], [b]) => a.localeCompare(b));
	const tokens = entries.filter(([name]) => !name.startsWith("dark:") && !name.startsWith("google:") && !name.startsWith("theme:"));
	const themes = entries.flatMap(([name, label]): Theme[] => {
		const id = name.startsWith("theme:") ? name.slice(6) : "";
		if (!id || id.includes(":")) return [];
		const scoped = entries.flatMap(([key, value]): [string, string][] => (key.startsWith(`theme:${id}:`) ? [[key.slice(id.length + 7), value]] : []));
		return [
			{
				id,
				name: label,
				tokens: Object.fromEntries(scoped.filter(([key]) => !key.startsWith("dark:"))),
				dark: Object.fromEntries(scoped.flatMap(([key, value]) => (key.startsWith("dark:") ? [[key.slice(5), value]] : []))),
			},
		];
	});
	const fonts = entries.flatMap(([name, spec]): [string, string][] => (name.startsWith("google:") ? [[name.slice(7), spec]] : []));
	const imports =
		fonts.length > 0
			? `@import url("https://fonts.googleapis.com/css2?${fonts.map(([family, spec]) => `family=${family.replaceAll(" ", "+")}:${spec}`).join("&")}&display=swap"); @import "tailwindcss"; `
			: "";
	const darkTokens = Object.fromEntries(entries.flatMap(([name, value]) => (name.startsWith("dark:") ? [[name.slice(5), value]] : [])));
	const declare = (list: [string, string][]) => list.map(([name, value]) => `${name}: ${value};`).join(" ");
	const dark = Object.entries(darkTokens);
	const named = themes
		.map((item) => {
			const base = Object.entries(item.tokens);
			const shade = Object.entries(item.dark);
			return `${base.length > 0 ? ` .theme-${item.id} { ${declare(base)} }` : ""}${shade.length > 0 ? ` .theme-${item.id}.dark { ${declare(shade)} }` : ""}`;
		})
		.join("");
	const theme = `${imports}@custom-variant dark (&:where(.dark, .dark *)); @theme { ${declare(tokens)} }${dark.length > 0 ? ` .dark { ${declare(dark)} }` : ""}${named}`;
	return { roots: doc.getArray<string>("root").toArray(), nodes, pages: pages.length > 0 ? pages : defaultPages, tokens, darkTokens, themes, fonts, theme };
}

export const useStore = create<State>((set, get) => ({
	dataDir: "",
	projects: [],
	project: null,
	tabs: [],
	closedTabs: [],
	snapshot: empty,
	selected: null,
	selection: [],
	moving: null,
	ghost: null,
	part: null,
	page: null,
	reveal: null,
	chat: {
		id: "",
		title: t("New chat"),
		created: 0,
		updated: 0,
		provider: "claude",
		model: "",
		effort: "",
		agents: { count: 1, mode: "divide", explore: 0, focus: "style" },
		resume: {},
		turns: [],
	},
	cursors: {},
	assetVersions: {},
	following: null,
	models: null,
	signalDraft: null,
	tasteVersion: 0,
	settings: null,
	settingsOpen: false,
	settingsTab: "general",
	select: (selected, part, additive) => {
		if (!additive || !selected) return set({ selected, selection: selected ? [selected] : [], part: part ?? null });
		const current = get().selection;
		const selection = current.includes(selected) ? current.filter((id) => id !== selected) : [...current, selected];
		set({ selection, selected: selection.at(-1) ?? null, part: null });
	},
	selectMany: (ids) => set({ selection: ids, selected: ids.at(-1) ?? null, part: null }),
	setPage: (page) => set({ page, selected: null, selection: [], part: null }),
	revealNode: (id) => {
		const { snapshot } = get();
		let root = id;
		while (snapshot.nodes.get(root)?.parent) root = snapshot.nodes.get(root)?.parent ?? "";
		if (!snapshot.nodes.has(root)) return;
		set({
			page: pageOf(snapshot, root),
			selected: id,
			selection: [id],
			part: null,
			reveal: { id: root, node: id === root ? undefined : id, at: Date.now() },
		});
	},
	setSignalDraft: (signalDraft) => set({ signalDraft }),
	openSettings: (tab) => set((state) => ({ settingsOpen: true, settingsTab: tab ?? state.settingsTab })),
	refreshProjects: async () => {
		const projects = await api.listProjects();
		set((state) => ({ projects, tabs: state.tabs.map((tab) => projects.find((item) => item.id === tab.id) ?? tab) }));
	},
	closeProject: () => {
		const { project, page, chat } = get();
		if (project) parked.set(project.id, { page, chat: chat.id });
		current = null;
		set({ project: null, snapshot: empty, selected: null, selection: [], part: null, page: null, reveal: null, cursors: {}, following: null });
		get().refreshProjects();
	},
	closeTab: (id) => {
		docs.get(id)?.destroy();
		docs.delete(id);
		parked.delete(id);
		set((state) => ({ tabs: state.tabs.filter((tab) => tab.id !== id), closedTabs: [...state.closedTabs.filter((tab) => tab !== id), id] }));
		if (get().project?.id !== id) return;
		current = null;
		set({ project: null, snapshot: empty, selected: null, selection: [], part: null, page: null, reveal: null, cursors: {}, following: null });
		get().refreshProjects();
	},
	reopenTab: async () => {
		const { closedTabs, tabs } = get();
		const id = closedTabs.findLast((tab) => !tabs.some((item) => item.id === tab));
		set({ closedTabs: closedTabs.filter((tab) => tab !== id) });
		if (!id) return;
		await get().refreshProjects();
		const project = get().projects.find((item) => item.id === id);
		if (project) await get().openProject(project);
	},
	openProject: async (project) => {
		const previous = get();
		if (previous.project?.id === project.id) return;
		if (previous.project) parked.set(previous.project.id, { page: previous.page, chat: previous.chat.id });
		const doc = await loadDoc(project.id);
		current = doc;
		const tab = parked.get(project.id);
		const live = tab ? liveChats.get(tab.chat)?.chat : [...liveChats.values()].find((entry) => entry.projectId === project.id)?.chat;
		const chats = live || tab ? [] : await api.listChats(project.id).catch(() => []);
		const id = tab?.chat ?? chats[0]?.id;
		const chat = live ?? (id ? await loadChat(project.id, id).catch(() => newChat()) : newChat());
		set((state) => ({
			project,
			tabs: state.tabs.some((item) => item.id === project.id)
				? state.tabs.map((item) => (item.id === project.id ? project : item))
				: [...state.tabs, project],
			snapshot: read(doc),
			selected: null,
			selection: [],
			part: null,
			page: tab?.page ?? null,
			reveal: null,
			cursors: {},
			following: null,
			chat,
		}));
	},
}));

type Session = { tabs: string[]; active: string | null; parked: Record<string, { page: string | null; chat: string }> };
let sessionReady = false;

export async function restoreSession(open: ProjectMeta | null) {
	let saved: Session | null = null;
	try {
		saved = JSON.parse(localStorage.getItem("session") ?? "null");
	} catch {
		saved = null;
	}
	sessionReady = true;
	const { projects } = useStore.getState();
	const tabs = (saved?.tabs ?? []).flatMap((id) => projects.find((item) => item.id === id) ?? []);
	for (const tab of tabs) {
		const entry = saved?.parked[tab.id];
		if (entry) parked.set(tab.id, entry);
	}
	if (tabs.length > 0) useStore.setState({ tabs });
	const target = open ?? tabs.find((tab) => tab.id === saved?.active);
	if (target) await useStore.getState().openProject(target);
}

useStore.subscribe((state, previous) => {
	if (!sessionReady) return;
	if (state.tabs === previous.tabs && state.project === previous.project && state.page === previous.page && state.chat.id === previous.chat.id) return;
	const entries: Session["parked"] = {};
	for (const tab of state.tabs) {
		const entry = state.project?.id === tab.id ? { page: state.page, chat: state.chat.id } : parked.get(tab.id);
		if (entry) entries[tab.id] = entry;
	}
	const session: Session = { tabs: state.tabs.map((tab) => tab.id), active: state.project?.id ?? null, parked: entries };
	localStorage.setItem("session", JSON.stringify(session));
});

type Picked = { selection: string[]; selected: string | null; part: string | null };
const selections = new Map<string, { undo: Picked[]; redo: Picked[] }>();

function selectionHistory(projectId: string) {
	let history = selections.get(projectId);
	if (!history) {
		history = { undo: [], redo: [] };
		selections.set(projectId, history);
	}
	return history;
}

function picked(): Picked {
	const { selection, selected, part } = useStore.getState();
	return { selection, selected, part };
}

editHooks.edit = (projectId) => {
	const history = selectionHistory(projectId);
	history.undo.push(picked());
	if (history.undo.length > 200) history.undo.shift();
	history.redo = [];
};

editHooks.undo = (projectId, redo) => {
	const history = selectionHistory(projectId);
	const target = (redo ? history.redo : history.undo).pop();
	if (!target) return undefined;
	(redo ? history.undo : history.redo).push(picked());
	return () =>
		requestAnimationFrame(() =>
			requestAnimationFrame(() => {
				const { snapshot, project } = useStore.getState();
				if (project?.id !== projectId) return;
				const selection = target.selection.filter((id) => snapshot.nodes.has(id));
				const selected = target.selected && snapshot.nodes.has(target.selected) ? target.selected : (selection.at(-1) ?? null);
				useStore.setState({ selection, selected, part: selected === target.selected ? target.part : null });
			}),
		);
};
