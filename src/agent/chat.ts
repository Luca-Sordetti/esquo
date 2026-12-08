import { Channel } from "@tauri-apps/api/core";
import { create } from "zustand";
import { type AgentEvent, api, type Brief, errorMessage, type Provider } from "@/lib/api";
import { liveChats, newChat, useStore } from "@/lib/store";

export { newChat };

export type Chip =
	| { kind: "file"; path: string; name: string; size: number }
	| { kind: "node"; id: string; name: string }
	| { kind: "reference"; id: string; name: string; image: string | null }
	| { kind: "skill"; name: string };
export type Part = { type: "text"; text: string } | ({ type: "chip" } & Chip);
export type Step = { kind: "thinking" | "tool" | "text" | "error" | "steer"; id: string; text: string; name?: string; at?: number; parts?: Part[] };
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
	sync?: boolean;
};

export const agentColors = [
	{ text: "text-amber-400", bg: "bg-amber-400", css: "var(--color-amber-400)" },
	{ text: "text-sky-400", bg: "bg-sky-400", css: "var(--color-sky-400)" },
	{ text: "text-emerald-400", bg: "bg-emerald-400", css: "var(--color-emerald-400)" },
	{ text: "text-rose-400", bg: "bg-rose-400", css: "var(--color-rose-400)" },
	{ text: "text-violet-400", bg: "bg-violet-400", css: "var(--color-violet-400)" },
];

const focusLabels: Record<AgentOptions["focus"], string> = { layout: "layout and structure", style: "visual style", creative: "creative direction" };

export type Queued = { id: string; parts: Part[] };

export const useQueue = create<Record<string, Queued[]>>(() => ({}));

export function dequeue(chatId: string, id: string) {
	useQueue.setState((state) => ({ [chatId]: (state[chatId] ?? []).filter((item) => item.id !== id) }));
}

function promptText(parts: Part[]) {
	return parts
		.map((part) => {
			if (part.type === "text") return part.text;
			if (part.kind === "file") return `[attached file: ${part.name}]`;
			if (part.kind === "reference") return `[saved reference ${part.id} "${part.name}": look at it with view_reference and follow it as asked]`;
			if (part.kind === "skill") return `[use the ${part.name} skill: read it with read_skill first and follow it]`;
			return `[selected layer: ${part.name} (${part.id})]`;
		})
		.join("")
		.trim();
}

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
	onDelegate?: (agents: Brief[]) => void,
) {
	const key = `${chat.provider}:${slot}`;
	const events = new Channel<AgentEvent>();
	let pending = { live: "", thinking: "" };
	let frame = 0;
	const flush = () => {
		cancelAnimationFrame(frame);
		frame = 0;
		if (!pending.live && !pending.thinking) return;
		const { live, thinking } = pending;
		pending = { live: "", thinking: "" };
		patchRun(chat.id, turnId, run.id, (current) => ({ live: current.live + live, liveThinking: current.liveThinking + thinking }));
	};
	events.onmessage = (event) => {
		if (event.type === "delta") {
			if (event.thinking) pending.thinking += event.text;
			else pending.live += event.text;
			if (!frame) frame = requestAnimationFrame(flush);
			return;
		}
		flush();
		switch (event.type) {
			case "started":
				update(chat.id, (current) => ({ ...current, resume: { ...current.resume, [key]: event.providerSession } }));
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
			case "delegate":
				onDelegate?.(event.agents);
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
				sync: chat.sync ?? false,
				page,
				lead: onDelegate ? chat.agents.count : null,
			},
			events,
		);
	} catch (error) {
		patchRun(chat.id, turnId, run.id, (current) => ({
			steps: [...current.steps, { kind: "error", id: crypto.randomUUID(), text: errorMessage(error), at: Date.now() }],
		}));
	} finally {
		flush();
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

export async function send(parts: Part[], { target, solo = false }: { target?: Chat; solo?: boolean } = {}) {
	const { project, models, snapshot, page: activePage, ...state } = useStore.getState();
	const chat = target ?? state.chat;
	if (!project || isRunning(chat)) return;
	const prompt = promptText(parts);
	if (!prompt) return;
	const page = snapshot.pages.find((item) => item.id === activePage) ?? snapshot.pages[0];
	const context = snapshot.pages.length > 1 ? `\n\n[The user is viewing page "${page.name}" (${page.id}); put new roots on it unless asked otherwise.]` : "";
	const attachments = parts.flatMap((part) => (part.type === "chip" && part.kind === "file" ? [part.path] : []));
	const selection = parts.flatMap((part) => (part.type === "chip" && part.kind === "node" ? [part.id] : []));
	const { mode, focus } = chat.agents;
	const count = solo ? 1 : chat.agents.count;
	const explore = solo ? 0 : chat.agents.explore;
	const modelLabel = models?.[chat.provider].find((model) => model.id === chat.model)?.label ?? chat.provider;
	const newRun = (label: string, slot: number): Run => ({
		id: crypto.randomUUID(),
		label,
		slot,
		steps: [],
		live: "",
		liveThinking: "",
		running: true,
		started: Date.now(),
	});
	const leading = count > 1;
	const runs = [newRun(leading ? "Lead" : modelLabel, 0)];
	const turn: Turn = { id: crypto.randomUUID(), parts, runs };
	const next: Chat = {
		...chat,
		title:
			chat.turns.length === 0 && !target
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
	if (!target || useStore.getState().chat.id === next.id) useStore.setState({ chat: next });
	await Promise.all([api.saveChat(project.id, next), api.createCheckpoint(project.id, turn.id, prompt)]).catch(() => undefined);
	const base =
		selection.length > 0
			? " Start it with a `duplicate` of the selected root and edit that copy, keeping everything the request does not ask to change."
			: "";
	const variations =
		explore > 1
			? `\n\nExplore ${explore} variations one after another, each as separate roots named "Variation N", varying only the ${focusLabels[focus]} and keeping the rest of the design as it is. Finish one before starting the next.${base}`
			: "";
	if (!leading) {
		await runAgent(next, project.id, turn.id, runs[0], 0, prompt + context + variations, attachments, selection, page.id);
	} else {
		const split =
			mode === "divide"
				? "Split the work into distinct screens or sections with no overlap, and give each agent the root names it owns."
				: `Each agent builds one complete version whose roots are named "Version N"; give every version a clearly different direction (layout, type scale, palette, imagery, tone) so no two look alike.${selection.length > 0 ? " Each one starts from a duplicate of the selected root." : ""}`;
		const lead = `\n\nYou lead ${count} agents that will build this in parallel on the same canvas. Do the shared groundwork once: read the canvas, the skills and references that matter, search the web when useful, and decide the direction. Do not build screens yourself; you may set shared design tokens or add pages first. Then call delegate once with up to ${count} briefs. ${split} Each brief is self-contained: the request, the facts and copy you found, the references and style decisions to follow, image ideas, and what to leave to the others. Then end your turn with one short sentence.`;
		const workers: Promise<void>[] = [];
		const delegate = (agents: Brief[]) => {
			const spawned = agents.slice(0, count).map((agent, index) => newRun(agent.name.trim().slice(0, 28) || `Agent ${index + 1}`, index + 1));
			update(next.id, (current) => ({
				...current,
				turns: current.turns.map((item) => (item.id !== turn.id ? item : { ...item, runs: [...item.runs, ...spawned] })),
			}));
			spawned.forEach((run, index) => {
				const brief = `\n\nYou are "${run.label}", agent ${index + 1} of ${spawned.length} building in parallel on the same canvas. A lead agent already gathered the context and split the work: follow its brief, build only your share, never edit another agent's roots, and do not repeat its research unless you need a detail it left out.${mode === "versions" ? base : ""}${variations}\n\n<brief>\n${agents[index].brief}\n</brief>`;
				workers.push(runAgent(next, project.id, turn.id, run, run.slot ?? index + 1, prompt + context + brief, attachments, selection, page.id));
			});
		};
		await runAgent(next, project.id, turn.id, runs[0], 0, prompt + context + lead, attachments, selection, page.id, delegate);
		await Promise.all(workers);
	}
	update(next.id, (current) => ({ ...current, updated: Date.now() }));
	clearTimeout(saving.get(next.id));
	const current = useStore.getState().chat;
	await api
		.saveChat(project.id, current.id === next.id ? { ...current, turns: entry.chat.turns, resume: entry.chat.resume } : entry.chat)
		.catch(() => undefined);
	if (liveChats.get(next.id) === entry) liveChats.delete(next.id);
	else api.saveChat(project.id, liveChats.get(next.id)?.chat ?? entry.chat).catch(() => undefined);
}

export async function steer(item: Queued) {
	const { chat } = useStore.getState();
	const turn = chat.turns.at(-1);
	const runs = turn?.runs.filter((run) => run.running) ?? [];
	if (!turn || runs.length === 0) return;
	const text = `[The user sent this while you were working. Take it into account now and keep going.]\n${promptText(item.parts)}`;
	await Promise.all(runs.map((run) => api.agentSteer(run.id, text)));
	dequeue(chat.id, item.id);
	patchRun(chat.id, turn.id, runs[0].id, (current) => ({
		steps: [...current.steps, { kind: "steer", id: crypto.randomUUID(), text: promptText(item.parts), parts: item.parts, at: Date.now() }],
	}));
}

export function stop() {
	for (const run of useStore.getState().chat.turns.at(-1)?.runs ?? []) {
		if (run.running) api.agentCancel(run.id);
	}
}

export async function importCodebase(folder: string, missing = false) {
	const { chat, project } = useStore.getState();
	if (!project || isRunning(chat)) return;
	await api.linkCodebase(project.id, folder);
	const name = folder.split("/").filter(Boolean).pop() ?? folder;
	useStore.setState((state) => ({ chat: { ...newChat(state.chat), codebase: folder } }));
	await send(
		[
			{
				type: "text",
				text: missing
					? `Import the pages of the ${name} codebase that are not on the canvas yet, with their shared components, and call link_screen for every screen that matches a route, including the ones already on the canvas. Read the import-codebase skill first, then build every missing screen in this single turn.`
					: `Import the design of the ${name} codebase: reproduce every page faithfully as screens, organised in pages by area, with its shared components. Read the import-codebase skill first, then build every planned screen in this single turn.`,
			},
		],
		{ solo: true },
	);
}
