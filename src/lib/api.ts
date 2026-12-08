import { Channel, invoke } from "@tauri-apps/api/core";
import type { BrandKit } from "@/canvas/brand";

export type RootKind = "screen" | "slide" | "section" | "component";
export type Frame = { x: number; y: number; width: number; height: number };
export type Provider = "claude" | "codex" | "opencode" | "agy";

export type ShareState = { url: string; live: boolean };

export type CollabState = { invite: string; link: string; status: "connecting" | "online" | "offline" | "removed"; owner: boolean };

export type LinkFile = { path: string; state: "modified" | "added" | "deleted" };
export type LinkDrift = {
	root: string;
	design: boolean;
	files: LinkFile[];
	sources: string[];
	nodes?: { changed: string[]; added: string[]; removed: number } | null;
};
export type LinkDiff = { before: string | null; after: string | null; saved: boolean };
export type LinkStatus = { path: string; exists: boolean; empty: boolean; linked: number; drifted: LinkDrift[]; unlinked: string[] };

export type ProjectMeta = { id: string; name: string; created: number; updated: number; icon: string | null; path: string };

export type SkillHit = { id: string; source: string; skillId: string; name: string; installs: number };

export type EditReport = { applied: { index: number; ids: string[] }[]; failed: { index: number; error: string }[] };

export type Skill = { name: string; description: string; builtin: boolean; customized: boolean; enabled: boolean; guides: string[] };

export type MemoryScope = "global" | "project";
export type MemoryKind = "preference" | "avoid" | "reference";
export type Memory = {
	id: string;
	scope: MemoryScope;
	name: string;
	description: string;
	kind: MemoryKind;
	status: "active" | "pending";
	source: string;
	created: number;
	body: string;
};

export type Reference = { id: string; files: string[]; scope: MemoryScope; project: string | null; note: string; created: number };
export type Verdict = "like" | "dislike" | "edit";
export type Signal = { id: string; project: string; node: string; verdict: Verdict; reason: string; html: string; created: number; distilled: boolean };

export type Settings = {
	provider: Provider;
	claudeModel: string | null;
	codexModel: string | null;
	claudeEffort: string | null;
	codexEffort: string | null;
	opencodeModel: string | null;
	agyModel: string | null;
	disabledSkills: string[];
	imageProvider: "codex" | "openAi";
	name: string;
	providers: Partial<Record<Provider, ProviderConfig>>;
	language: string | null;
	mcpServers: unknown[];
	mcpEnabled: string[];
};

export type McpServer = { name: string; sources: ("claude" | "codex" | "opencode" | "custom")[]; target: string; enabled: boolean };

export type ProviderConfig = { enabled?: boolean | null; added?: boolean; path?: string | null };

export type ProviderStatus = { id: Provider; path: string | null; version: string | null; signedIn: boolean | null; status: string };

export type Learn = { kind: "distill"; signals: string[] };

export type TurnRequest = {
	sessionId: string;
	projectId: string;
	provider: Provider;
	model: string | null;
	resume: string | null;
	prompt: string;
	selection: string[];
	attachments: string[];
	effort: string | null;
	learn: Learn | null;
	codebase?: string | null;
	page?: string | null;
	lead?: number | null;
	sync?: boolean;
};

export type AgentEvent =
	| { type: "started"; providerSession: string }
	| { type: "text"; id: string; text: string }
	| { type: "thinking"; id: string; text: string }
	| { type: "delta"; thinking: boolean; text: string }
	| { type: "tool"; id: string; name: string; detail: string }
	| { type: "editing"; roots: string[]; nodes: string[]; reading: boolean }
	| { type: "delegate"; agents: Brief[] };

export type Brief = { name: string; brief: string };

export type ModelOption = { id: string; label: string; group?: string; efforts: string[]; defaultEffort: string };

export type Attached = { path: string; size: number };
export type ImageAction = "remove-background" | "variations" | "extend";

export type ChatSummary = { id: string; title: string; updated: number };

export type DesignSystem = {
	id: string;
	name: string;
	project: string;
	created: number;
	tokens: Record<string, string>;
	components: { name: string; width: number; node: unknown }[];
	builtin?: boolean;
};

export type NodeInput = {
	id?: string;
	tag: string;
	class?: string;
	text?: string;
	attrs?: Record<string, unknown>;
	style?: Record<string, string>;
	children?: NodeInput[];
	component?: string;
	overrides?: Record<string, unknown>;
	props?: Record<string, unknown>;
};

export type Op =
	| {
			op: "update";
			id: string;
			class?: string;
			text?: string;
			name?: string;
			frame?: Frame;
			attrs?: Record<string, unknown>;
			overrides?: Record<string, unknown>;
			props?: Record<string, unknown>;
			page?: string;
			kind?: Exclude<RootKind, "component">;
			mode?: "light" | "dark";
			theme?: string;
			section?: string;
	  }
	| { op: "group"; ids: string[]; id?: string; name?: string }
	| { op: "add_root"; kind: RootKind; name: string; frame?: Frame; page?: string; node: NodeInput }
	| { op: "insert"; parent: string; index?: number; node: NodeInput }
	| { op: "move"; id: string; parent: string | null; index?: number }
	| { op: "delete"; id: string }
	| { op: "make_component"; id: string; name: string; replace?: string[] }
	| { op: "add_page"; name: string }
	| { op: "rename_page"; id: string; name: string }
	| { op: "delete_page"; id: string }
	| { op: "set_tokens"; tokens: Record<string, string | null> };

export type GoogleFont = { family: string; category: string; spec: string };

export type Bounds = { x: number; y: number; width: number; height: number };

export type Checkpoint = { id: string; label: string; created: number };

export const editHooks: { edit?: (projectId: string) => void; undo?: (projectId: string, redo: boolean) => (() => void) | undefined } = {};

export const api = {
	listProjects: () => invoke<ProjectMeta[]>("list_projects"),
	defaultLocation: () => invoke<string>("default_location"),
	createProject: (name: string, location: string) => invoke<ProjectMeta>("create_project", { name, location }),
	importProject: (path: string) => invoke<ProjectMeta>("import_project", { path }),
	importFigma: (projectId: string, path: string) => invoke<{ pages: number; frames: number; failed: string[] }>("import_figma", { projectId, path }),
	browserOpen: (projectId: string, page: string | null, url: string, bounds: Bounds) => invoke<void>("browser_open", { projectId, page, url, bounds }),
	browserBounds: (bounds: Bounds) => invoke<void>("browser_bounds", { bounds }),
	browserNavigate: (action: "go" | "back" | "forward" | "reload", url?: string) => invoke<void>("browser_navigate", { action, url }),
	browserClose: () => invoke<void>("browser_close"),
	browserImport: () => invoke<string>("browser_import"),
	pendingOpen: () => invoke<ProjectMeta | null>("pending_open"),
	reportHeight: (projectId: string, id: string, height: number) => invoke<void>("report_height", { projectId, id, height }),
	writeExport: (path: string, data: string) => invoke<void>("write_export", { path, data }),
	captureDone: (request: string, data: string | null, error: string | null) => invoke<void>("capture_done", { request, data, error }),
	moveProject: (id: string, location: string) => invoke<ProjectMeta>("move_project", { id, location }),
	agentModels: () => invoke<Record<Provider, ModelOption[]>>("agent_models"),
	listDesignSystems: () => invoke<DesignSystem[]>("list_design_systems"),
	saveDesignSystem: (projectId: string, name: string) => invoke<DesignSystem>("save_design_system", { projectId, name }),
	applyDesignSystem: (projectId: string, id: string) => invoke<EditReport>("apply_design_system", { projectId, id }),
	deleteDesignSystem: (id: string) => invoke<void>("delete_design_system", { id }),
	previewDesignSystem: (id: string) => invoke<string>("preview_design_system", { id }),
	listChats: (projectId: string) => invoke<ChatSummary[]>("list_chats", { projectId }),
	loadChat: <T>(projectId: string, id: string) => invoke<T>("load_chat", { projectId, id }),
	saveChat: (projectId: string, chat: unknown) => invoke<void>("save_chat", { projectId, chat }),
	deleteChat: (projectId: string, id: string) => invoke<void>("delete_chat", { projectId, id }),
	gitBranches: (path: string) => invoke<{ current: string; branches: string[] } | null>("git_branches", { path }),
	gitSwitch: (path: string, branch: string) => invoke<void>("git_switch", { path, branch }),
	revealProject: (id: string) => invoke<void>("reveal_project", { id }),
	openPreview: (projectId: string, root: string) => invoke<string>("open_preview", { projectId, root }),
	publishShare: (projectId: string) => invoke<string>("publish_share", { projectId }),
	unpublishShare: (projectId: string) => invoke<void>("unpublish_share", { projectId }),
	shareState: (projectId: string) => invoke<ShareState | null>("share_state", { projectId }),
	setShareLive: (projectId: string, live: boolean) => invoke<void>("set_share_live", { projectId, live }),
	collabState: (projectId: string) => invoke<CollabState | null>("collab_state", { projectId }),
	startCollab: (projectId: string) => invoke<CollabState | null>("start_collab", { projectId }),
	joinCollab: (invite: string, location: string) => invoke<ProjectMeta>("join_collab", { invite, location }),
	leaveCollab: (projectId: string) => invoke<void>("leave_collab", { projectId }),
	collabPresence: (projectId: string, state: unknown) => invoke<void>("collab_presence", { projectId, state }),
	openProject: (id: string, updates: Channel<ArrayBuffer>) => invoke<ArrayBuffer>("open_project", { id, updates }),
	dataDir: () => invoke<string>("data_dir"),
	executable: () => invoke<string>("executable"),
	connectAgent: (provider: Provider) => invoke<void>("connect_agent", { provider }),
	renameProject: (id: string, name: string) => invoke<ProjectMeta>("rename_project", { id, name }),
	setProjectIcon: (id: string, path: string | null) => invoke<ProjectMeta>("set_project_icon", { id, path }),
	deleteProject: (id: string) => invoke<void>("delete_project", { id }),
	attachPath: (projectId: string, path: string) => invoke<Attached>("attach_path", { projectId, path }),
	imageData: (projectId: string, src: string) => invoke<string>("image_data", { projectId, src }),
	attachFile: async (projectId: string, file: File) => {
		const named = /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase();
		const extension = named ?? ({ "video/quicktime": "mov", "image/jpeg": "jpg" }[file.type] || file.type.split("/")[1]);
		return invoke<Attached>("attach_bytes", new Uint8Array(await file.arrayBuffer()), { headers: { project: projectId, extension } });
	},
	pasteAsset: async (projectId: string, data: Blob, extension: string, name = "", folder = "store") =>
		invoke<string>("paste_asset", new Uint8Array(await data.arrayBuffer()), { headers: { project: projectId, extension, name, folder } }),
	editImage: (projectId: string, source: string, action: ImageAction, aspect: string) =>
		invoke<string[]>("edit_image", { projectId, source, action, aspect }),
	vectorizeImage: (projectId: string, source: string) => invoke<string>("vectorize_image", { projectId, source }),
	nativeEdit: (action: "cut" | "copy" | "paste") => invoke<void>("native_edit", { action }),
	setAppIcon: (dark: boolean) => invoke<void>("set_app_icon", { dark }),
	logError: (message: string) => invoke<void>("log_error", { message }),
	revealCrashLog: () => invoke<void>("reveal_crash_log"),
	voiceAvailable: () => invoke<boolean>("voice_available"),
	voiceStart: () => invoke<void>("voice_start"),
	voiceStop: () => invoke<void>("voice_stop"),
	brandExtract: (url: string) => invoke<Omit<BrandKit, "accent">>("brand_extract", { url }),
	searchIcons: (query: string, set?: string) => invoke<string[]>("search_icons", { query, set }),
	iconSvg: (name: string) => invoke<string>("icon_svg", { name }),
	googleFonts: () => invoke<GoogleFont[]>("google_fonts"),
	phonePreview: (projectId: string, root: string) => invoke<{ url: string; qr: string }>("phone_preview", { projectId, root }),
	qrCode: (text: string) => invoke<string>("qr_code", { text }),
	previewUrl: (projectId: string, root: string, checkpoint: string | null) => invoke<string>("preview_url", { projectId, root, checkpoint }),
	searchSkills: (query: string) => invoke<SkillHit[]>("search_skills", { query }),
	installSkill: (source: string, skill: string) => invoke<string>("install_skill", { source, skill }),
	applyOps: (projectId: string, ops: Op[]) => {
		editHooks.edit?.(projectId);
		return invoke<EditReport>("apply_ops", { projectId, ops });
	},
	pasteFrames: (sourceId: string, ids: string[], projectId: string, page: string, at: [number, number] | null) =>
		invoke<string[]>("paste_frames", { sourceId, ids, projectId, page, at }),
	undo: async (projectId: string, redo: boolean) => {
		const restore = editHooks.undo?.(projectId, redo);
		const done = await invoke<boolean>("undo", { projectId, redo });
		if (done) restore?.();
		return done;
	},
	exportCode: (projectId: string, root: string, format: "react" | "vue" | "html", folder: string | null) =>
		invoke<{ dir: string | null; files: { path: string; content: string }[] }>("export_code", { projectId, root, format, folder }),
	linkStatus: (projectId: string) => invoke<LinkStatus | null>("link_status", { projectId }),
	linkCodebase: (projectId: string, path: string | null) => invoke<void>("link_codebase", { projectId, path }),
	linkMark: (projectId: string, roots: string[]) => invoke<void>("link_mark", { projectId, roots }),
	linkDiff: (projectId: string, root: string, path: string) => invoke<LinkDiff>("link_diff", { projectId, root, path }),
	listComments: <T>(projectId: string) => invoke<T[]>("list_comments", { projectId }),
	saveComments: (projectId: string, comments: unknown[]) => invoke<void>("save_comments", { projectId, comments }),
	createCheckpoint: (projectId: string, id: string, label: string) => invoke<void>("create_checkpoint", { projectId, id, label }),
	listCheckpoints: (projectId: string) => invoke<Checkpoint[]>("list_checkpoints", { projectId }),
	frameVersions: (projectId: string, root: string) => invoke<Checkpoint[]>("frame_versions", { projectId, root }),
	restoreCheckpoint: (projectId: string, id: string, root: string | null) => invoke<string[]>("restore_checkpoint", { projectId, id, root }),
	agentSend: (request: TurnRequest, events: Channel<AgentEvent>) => invoke<void>("agent_send", { request, events }),
	agentCancel: (sessionId: string) => invoke<void>("agent_cancel", { sessionId }),
	agentSteer: (sessionId: string, text: string) => invoke<void>("agent_steer", { sessionId, text }),
	providerStatus: () => invoke<ProviderStatus[]>("provider_status"),
	listSkills: () => invoke<Skill[]>("list_skills"),
	skillSource: (name: string) => invoke<string>("skill_source", { name }),
	saveSkill: (name: string, content: string) => invoke<void>("save_skill", { name, content }),
	removeSkill: (name: string) => invoke<void>("remove_skill", { name }),
	setSkillEnabled: (name: string, enabled: boolean) => invoke<void>("set_skill_enabled", { name, enabled }),
	listMemories: (projectId: string | null) => invoke<Memory[]>("list_memories", { projectId }),
	saveMemory: (projectId: string | null, memory: Memory) => invoke<Memory>("save_memory", { projectId, memory }),
	removeMemory: (projectId: string | null, scope: MemoryScope, id: string) => invoke<void>("remove_memory", { projectId, scope, id }),
	listReferences: () => invoke<Reference[]>("list_references"),
	allowPreview: (paths: string[]) => invoke<void>("allow_preview", { paths }),
	addReferenceFiles: (files: string[], note: string, scope: MemoryScope, projectId: string | null) =>
		invoke<Reference>("add_reference_files", { files, note, scope, projectId }),
	addReferenceNode: (projectId: string, nodeId: string, note: string) => invoke<Reference>("add_reference_node", { projectId, nodeId, note }),
	removeReference: (id: string) => invoke<void>("remove_reference", { id }),
	addSignal: (projectId: string, nodeId: string, verdict: Verdict, reason: string) => invoke<void>("add_signal", { projectId, nodeId, verdict, reason }),
	listSignals: () => invoke<Signal[]>("list_signals"),
	getSettings: () => invoke<Settings>("get_settings"),
	saveSettings: (next: Settings) => invoke<void>("save_settings", { next }),
	listMcpServers: () => invoke<McpServer[]>("list_mcp_servers"),
	addMcpServer: (name: string, target: string, values: string) => invoke<Settings>("add_mcp_server", { name, target, values }),
	removeMcpServer: (name: string) => invoke<Settings>("remove_mcp_server", { name }),
	setSecret: (name: string, value: string) => invoke<void>("set_secret", { name, value }),
	hasSecret: (name: string) => invoke<boolean>("has_secret", { name }),
};

export function errorMessage(error: unknown) {
	return error instanceof Error ? error.message : String(error);
}
