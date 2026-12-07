import * as Y from "yjs";
import { toast } from "@/components/ui/toast";
import type { ModelOption, ProjectMeta, Provider, ProviderStatus, Settings } from "@/lib/api";
import { chat, chatSummary, createDocument, projectId, projectPath, started } from "../project";

export class Channel<T> {
	onmessage: (message: T) => void = () => {};
}

export const convertFileSrc = (path: string) => (path.startsWith(projectPath) ? `${import.meta.env.BASE_URL}project${path.slice(projectPath.length)}` : path);

const project: ProjectMeta = {
	id: projectId,
	name: "Acme website",
	created: Math.floor(started / 1000) - 86400 * 3,
	updated: Math.floor(started / 1000) + 49,
	icon: null,
	path: projectPath,
};

const settings: Settings = {
	provider: "claude",
	claudeModel: "claude-opus-5-5",
	codexModel: null,
	claudeEffort: "medium",
	codexEffort: null,
	opencodeModel: null,
	agyModel: null,
	disabledSkills: [],
	imageProvider: "codex",
	name: "",
	providers: { claude: { enabled: true, added: true } },
};

const efforts = ["low", "medium", "high"];
const models: Record<Provider, ModelOption[]> = {
	claude: [
		{ id: "claude-opus-5-5", label: "Opus 5.5", efforts, defaultEffort: "medium" },
		{ id: "claude-sonnet-5-5", label: "Sonnet 5.5", efforts, defaultEffort: "medium" },
	],
	codex: [{ id: "gpt-5.5", label: "GPT-5.5", efforts, defaultEffort: "medium" }],
	opencode: [],
	agy: [],
};

const providers: ProviderStatus[] = [
	{ id: "claude", path: "/usr/local/bin/claude", version: "2.4.0", signedIn: true, status: "ready" },
	{ id: "codex", path: "/usr/local/bin/codex", version: "0.80.0", signedIn: true, status: "ready" },
];

const document = createDocument();

let notified = 0;
export const downloadToEdit = () => {
	if (Date.now() - notified < 4000) return;
	notified = Date.now();
	toast.add({ title: "This is a live preview", description: "Download Esquo to edit designs and run agents." });
};

const handlers: Record<string, (args: Record<string, unknown>) => unknown> = {
	list_projects: () => [project],
	pending_open: () => project,
	data_dir: () => "/Demo/Esquo",
	default_location: () => "/Demo",
	executable: () => "/Applications/Esquo.app/Contents/MacOS/esquo",
	get_settings: () => settings,
	agent_models: () => models,
	provider_status: () => providers,
	open_project: () => Y.encodeStateAsUpdate(document).buffer,
	list_chats: () => [chatSummary],
	load_chat: () => structuredClone(chat),
	voice_available: () => false,
	undo: () => false,
	log_error: ({ message }) => console.error(message),
	apply_ops: () => {
		downloadToEdit();
		return { applied: [], failed: [] };
	},
	agent_send: downloadToEdit,
	paste_frames: () => [],
	restore_checkpoint: () => [],
};

export async function invoke<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
	const handler = handlers[command];
	if (handler) return handler(args) as T;
	if (command.startsWith("list_") || command.endsWith("_versions") || command === "google_fonts" || command === "search_icons") return [] as T;
	return null as T;
}
