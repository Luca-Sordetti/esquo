import { Channel } from "@tauri-apps/api/core";
import { type AgentEvent, api, errorMessage, type Provider } from "@/lib/api";
import { liveChats, newChat, useStore } from "@/lib/store";

export { newChat };

export type Chip =
	| { kind: "file"; path: string; name: string; size: number }
	| { kind: "node"; id: string; name: string }
	| { kind: "reference"; id: string; name: string; image: string | null };
export type Part = { type: "text"; text: string } | ({ type: "chip" } & Chip);
export type Step = { kind: "thinking" | "tool" | "text" | "error"; id: string; text: string; name?: string; at?: number };
export type Run = {
	id: string;
	label: string;
	slot?: number;
	steps: Step[];
	live: string;
	liveThinking: string;
	running: boolean;
	started: number;
	ended?: number;
};
export type Turn = { id: string; parts: Part[]; runs: Run[] };
export type AgentOptions = { count: number; mode: "divide" | "versions"; explore: number; focus: "layout" | "style" | "creative" };
export type Chat = {
	id: string;
	title: string;
	created: number;
	updated: number;
	provider: Provider;
	model: string;
	effort: string;
	agents: AgentOptions;
	resume: Record<string, string>;
	turns: Turn[];
	codebase?: string;
};

export const agentColors = [
	{ text: "text-amber-400", bg: "bg-amber-400", css: "var(--color-amber-400)" },
	{ text: "text-sky-400", bg: "bg-sky-400", css: "var(--color-sky-400)" },
	{ text: "text-emerald-400", bg: "bg-emerald-400", css: "var(--color-emerald-400)" },
	{ text: "text-rose-400", bg: "bg-rose-400", css: "var(--color-rose-400)" },
	{ text: "text-violet-400", bg: "bg-violet-400", css: "var(--color-violet-400)" },
];

const focusLabels: Record<AgentOptions["focus"], string> = { layout: "layout and structure", style: "visual style", creative: "creative direction" };

export function isRunning(chat: Chat) {
	return chat.turns.at(-1)?.runs.some((run) => run.running) ?? false;
}

const saving = new Map<string, number>();

function update(chatId: string, change: (chat: Chat) => Chat) {
	const entry = liveChats.get(chatId);
	if (!entry) return;
	entry.chat = change(entry.chat);
	const { chat } = useStore.getState();
	if (chat.id === chatId) useStore.setState({ chat: { ...chat, turns: entry.chat.turns, resume: entry.chat.resume, updated: entry.chat.updated } });
	clearTimeout(saving.get(chatId));
	saving.set(
		chatId,
		window.setTimeout(() => api.saveChat(entry.projectId, entry.chat).catch(() => undefined), 1000),
	);
}

function patchRun(chatId: string, turnId: string, runId: string, change: (run: Run) => Partial<Run>) {
	update(chatId, (chat) => ({
		...chat,
		turns: chat.turns.map((turn) =>
			turn.id !== turnId ? turn : { ...turn, runs: turn.runs.map((run) => (run.id !== runId ? run : { ...run, ...change(run) })) },
		),
	}));
}

function withThinking(run: Run, step: Step): Step[] {
	const pending: Step[] = run.liveThinking.trim() ? [{ kind: "thinking", id: crypto.randomUUID(), text: run.liveThinking, at: Date.now() }] : [];
	return [...run.steps, ...pending, step];
}

async function runAgent(
	chat: Chat,
	projectId: string,
	turnId: string,
	run: Run,
	slot: number,
	prompt: string,
	attachments: string[],
	selection: string[],
	page: string,
) {
	const key = `${chat.provider}:${slot}`;
	const events = new Channel<AgentEvent>();
	events.onmessage = (event) => {
		switch (event.type) {
			case "started":
				update(chat.id, (current) => ({ ...current, resume: { ...current.resume, [key]: event.providerSession } }));
				break;
			case "delta":
				patchRun(chat.id, turnId, run.id, (current) =>
					event.thinking ? { liveThinking: current.liveThinking + event.text } : { live: current.live + event.text },
				);
				break;
			case "thinking":
				patchRun(chat.id, turnId, run.id, (current) => ({
					liveThinking: "",
					steps: [...current.steps, { kind: "thinking", id: event.id, text: event.text, at: Date.now() }],
				}));
				break;
			case "text":
				patchRun(chat.id, turnId, run.id, (current) => ({
					live: "",
					liveThinking: "",
					steps: withThinking(current, { kind: "text", id: event.id, text: event.text, at: Date.now() }),
				}));
				break;
			case "tool":
				patchRun(chat.id, turnId, run.id, (current) => ({
					liveThinking: "",
					steps: withThinking(current, { kind: "tool", id: event.id, name: event.name, text: event.detail, at: Date.now() }),
				}));
				break;
			case "editing": {
				const node = event.nodes.at(-1);
				const root = event.roots.at(-1);
				if (!node || !root) break;
				useStore.setState((state) => ({
					cursors: { ...state.cursors, [run.id]: { label: run.label, slot, root, node, action: event.reading ? "reading" : "editing" } },
				}));
				break;
			}
		}
	};
	try {
		await api.agentSend(
			{
				sessionId: run.id,
				projectId,
				provider: chat.provider,
				model: chat.model || null,
				effort: chat.effort || null,
				resume: chat.resume[key] ?? null,
				prompt,
				selection,
				attachments,
				learn: null,
				codebase: chat.codebase ?? null,
				page,
			},
			events,
		);
	} catch (error) {
		patchRun(chat.id, turnId, run.id, (current) => ({
			steps: [...current.steps, { kind: "error", id: crypto.randomUUID(), text: errorMessage(error), at: Date.now() }],
		}));
	} finally {
		patchRun(chat.id, turnId, run.id, (current) => ({
			running: false,
			ended: Date.now(),
			live: "",
			liveThinking: "",
			steps: current.live.trim() ? [...current.steps, { kind: "text", id: crypto.randomUUID(), text: current.live }] : current.steps,
		}));
		useStore.setState((state) => ({
			cursors: Object.fromEntries(Object.entries(state.cursors).filter(([id]) => id !== run.id)),
			following: state.following === run.id ? null : state.following,
		}));
	}
}

export async function send(parts: Part[]) {
	const { project, chat, models, snapshot, page: activePage } = useStore.getState();
	if (!project || isRunning(chat)) return;
	const prompt = parts
		.map((part) => {
			if (part.type === "text") return part.text;
			if (part.kind === "file") return `[attached file: ${part.name}]`;
			if (part.kind === "reference") return `[saved reference ${part.id} "${part.name}": look at it with view_reference and follow it as asked]`;
			return `[selected layer: ${part.name} (${part.id})]`;
		})
		.join("")
		.trim();
	if (!prompt) return;
	const page = snapshot.pages.find((item) => item.id === activePage) ?? snapshot.pages[0];
	const context = snapshot.pages.length > 1 ? `\n\n[The user is viewing page "${page.name}" (${page.id}); put new roots on it unless asked otherwise.]` : "";
	const attachments = parts.flatMap((part) => (part.type === "chip" && part.kind === "file" ? [part.path] : []));
	const selection = parts.flatMap((part) => (part.type === "chip" && part.kind === "node" ? [part.id] : []));
	const { count, mode, explore, focus } = chat.agents;
	const modelLabel = models?.[chat.provider].find((model) => model.id === chat.model)?.label ?? chat.provider;
	const runs: Run[] = Array.from({ length: count }, (_, index) => ({
		id: crypto.randomUUID(),
		label: count > 1 ? `Agent ${index + 1}` : modelLabel,
		slot: index,
		steps: [],
		live: "",
		liveThinking: "",
		running: true,
		started: Date.now(),
	}));
	const turn: Turn = { id: crypto.randomUUID(), parts, runs };
	const next: Chat = {
		...chat,
		title:
			chat.turns.length === 0
				? parts
						.map((part) => (part.type === "text" ? part.text : part.name))
						.join(" ")
						.replace(/\s+/g, " ")
						.trim()
						.slice(0, 60)
				: chat.title,
		updated: Date.now(),
		turns: [...chat.turns, turn],
	};
	const entry = { projectId: project.id, chat: next };
	liveChats.set(next.id, entry);
	useStore.setState({ chat: next });
	await api.saveChat(project.id, next).catch(() => undefined);
	await Promise.all(
		runs.map((run, index) => {
			let extra = "";
			if (count > 1 && mode === "divide") {
				extra += `\n\nYou are agent ${index + 1} of ${count}, working on the same canvas at the same time as the others. List the screens or sections this request needs, take only items ${index + 1}, ${index + 1 + count}, ${index + 1 + 2 * count}… of that list, and leave the rest to the other agents.`;
			}
			const base =
				selection.length > 0
					? " Start it with a `duplicate` of the selected root and edit that copy, keeping everything the request does not ask to change."
					: "";
			if (count > 1 && mode === "versions") {
				extra += `\n\nYou are agent ${index + 1} of ${count}, each building a separate version in parallel. Build your own complete version as new roots whose names start with "Version ${index + 1}", and never edit another version.${base}`;
			}
			if (explore > 1) {
				extra += `\n\nExplore ${explore} variations one after another, each as separate roots named "Variation N", varying only the ${focusLabels[focus]} and keeping the rest of the design as it is. Finish one before starting the next.${base}`;
			}
			return runAgent(next, project.id, turn.id, run, index, prompt + context + extra, attachments, selection, page.id);
		}),
	);
	update(next.id, (current) => ({ ...current, updated: Date.now() }));
	clearTimeout(saving.get(next.id));
	const current = useStore.getState().chat;
	await api
		.saveChat(project.id, current.id === next.id ? { ...current, turns: entry.chat.turns, resume: entry.chat.resume } : entry.chat)
		.catch(() => undefined);
	liveChats.delete(next.id);
}

export function stop() {
	for (const run of useStore.getState().chat.turns.at(-1)?.runs ?? []) {
		if (run.running) api.agentCancel(run.id);
	}
}

export async function importCodebase(folder: string) {
	if (isRunning(useStore.getState().chat)) return;
	const name = folder.split("/").filter(Boolean).pop() ?? folder;
	useStore.setState((state) => ({ chat: { ...newChat(state.chat), codebase: folder } }));
	await send([
		{
			type: "text",
			text: `Import the design of the ${name} codebase: reproduce every page faithfully as screens, organised in pages by area, with its shared components. Read the import-codebase skill first, then build every planned screen in this single turn.`,
		},
	]);
}
