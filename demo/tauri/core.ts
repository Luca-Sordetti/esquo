import * as Y from "yjs";
import { views } from "@/canvas/canvas";
import { toast } from "@/components/ui/toast";
import type { ModelOption, ProjectMeta, Provider, ProviderStatus, Settings } from "@/lib/api";

type ChatSummary = { id: string; title: string; updated: number };

const projectPath = "/Demo/Acme website.esquo";
const projectUrl = `${import.meta.env.BASE_URL}project`;
const manifest: Promise<{ id: string; name: string; chats: ChatSummary[] }> = fetch(`${projectUrl}/project.json`).then((response) => response.json());

export class Channel<T> {
	onmessage: (message: T) => void = () => {};
}

export const convertFileSrc = (path: string) => (path.startsWith(projectPath) ? `${projectUrl}${path.slice(projectPath.length)}` : path);

const now = Math.floor(Date.now() / 1000);
const project: Promise<ProjectMeta> = manifest.then(({ id, name }) => ({
	id,
	name,
	created: now - 86400 * 3,
	updated: now - 7200,
	icon: null,
	path: projectPath,
}));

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

const doc = new Y.Doc();

let notified = 0;
export const downloadToEdit = () => {
	if (Date.now() - notified < 4000) return;
	notified = Date.now();
	toast.add({ title: "This is a live preview", description: "Download Esquo to edit designs and run agents." });
};

const handlers: Record<string, (args: Record<string, unknown>) => unknown> = {
	list_projects: () => project.then((meta) => [meta]),
	pending_open: () => project,
	data_dir: () => "/Demo/Esquo",
	default_location: () => "/Demo",
	executable: () => "/Applications/Esquo.app/Contents/MacOS/esquo",
	get_settings: () => settings,
	agent_models: () => models,
	provider_status: () => providers,
	open_project: async ({ id, updates }) => {
		const state = await fetch(`${projectUrl}/state.bin`).then((response) => response.arrayBuffer());
		Y.applyUpdate(doc, new Uint8Array(state));
		doc.on("update", (update: Uint8Array) => (updates as Channel<ArrayBuffer>).onmessage(update.slice().buffer));
		const nodes = doc.getMap<Y.Map<unknown>>("nodes");
		const [first] = [...doc.getMap<{ order: number }>("pages").entries()].sort(([, a], [, b]) => a.order - b.order);
		const frames = doc
			.getArray<string>("root")
			.toArray()
			.filter((root) => !first || (nodes.get(root)?.get("page") ?? first[0]) === first[0])
			.flatMap((root) => (nodes.get(root)?.get("frame") as { x: number; y: number } | undefined) ?? []);
		const start = frames.sort((a, b) => a.y - b.y || a.x - b.x)[0];
		const zoom = 0.33;
		if (start) views.set(id as string, { zoom, x: 80 - start.x * zoom, y: 80 - start.y * zoom });
		return state;
	},
	list_chats: () => manifest.then(({ chats }) => chats),
	load_chat: ({ id }) => fetch(`${projectUrl}/chats/${id}.json`).then((response) => response.json()),
	voice_available: () => false,
	undo: () => false,
	log_error: ({ message }) => console.error(message),
	apply_ops: ({ ops }) => {
		const changes = ops as { op: string; id: string; mode?: string }[];
		const nodes = doc.getMap<Y.Map<unknown>>("nodes");
		if (!changes.every((change) => change.op === "update" && change.mode && Object.keys(change).length === 3 && nodes.has(change.id))) {
			downloadToEdit();
			return { applied: [], failed: [] };
		}
		doc.transact(() =>
			changes.forEach((change) => {
				const node = nodes.get(change.id);
				if (change.mode === "dark") node?.set("mode", "dark");
				else node?.delete("mode");
			}),
		);
		return { applied: changes.map((change, index) => ({ index, ids: [change.id] })), failed: [] };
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
