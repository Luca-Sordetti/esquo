import type { Chat, Run, Step } from "@/agent/chat";

const minute = 60_000;
const start = Date.now() - 2 * 60 * minute;

let counter = 0;
const tool = (name: string, text = ""): Step => ({ kind: "tool", id: `tool-${++counter}`, name, text });
const say = (text: string): Step => ({ kind: "text", id: `text-${++counter}`, text });
const run = (label: string, slot: number, from: number, seconds: number, steps: Step[]): Run => ({
	id: `run-${++counter}`,
	label,
	slot,
	steps,
	live: "",
	liveThinking: "",
	running: false,
	started: from,
	ended: from + seconds * 1000,
});

const second = start + 12 * minute;

export const chat: Chat = {
	id: "demo-chat",
	title: "Create a dashboard for a bank",
	created: start,
	updated: second + 70_000,
	provider: "claude",
	model: "claude-opus-5-5",
	effort: "medium",
	agents: { count: 3, explore: 0, focus: "style", mode: "divide" },
	resume: {},
	turns: [
		{
			id: "turn-1",
			parts: [{ type: "text", text: "Create a dashboard for a bank: an overview with balances and spending, a transactions list and a cards screen." }],
			runs: [
				run("Lead", 0, start, 64, [
					tool("get_document"),
					tool("read_skill", "dashboard"),
					tool("edit_document", "4 changes"),
					tool("delegate", "3 agents"),
					say(
						"I set up the tokens, the sidebar and the mobile tab bar. Three agents are now building the Overview, Transactions and Cards screens on top of them.",
					),
				]),
				run("Overview", 1, start + 62_000, 214, [
					tool("read_skill", "design-system"),
					tool("get_icon", "lucide:house, lucide:arrow-left-right, lucide:credit-card, lucide:send"),
					tool("edit_document", "6 changes"),
					say("Balance header done, now the spending chart and recent transactions."),
					tool("edit_document", "5 changes"),
					tool("view_frame"),
					tool("edit_document", "3 changes"),
					tool("view_frame"),
					say(
						"The Overview shows the total balance with its accounts, a monthly spending chart, recent transactions and upcoming payments. On phones the card and the savings goal move under the chart.",
					),
				]),
				run("Transactions", 2, start + 62_000, 168, [
					tool("read_skill", "interactions"),
					tool("get_document", "btn"),
					tool("edit_document", "4 changes"),
					say("List grouped by day is in, adding the detail panel."),
					tool("edit_document", "6 changes"),
					tool("view_frame"),
					say("Transactions has search, filters by type, a list grouped by day and a detail panel with category, note and receipt."),
				]),
				run("Cards", 3, start + 62_000, 181, [
					tool("get_icon", "lucide:snowflake, lucide:eye, lucide:key-round, lucide:nfc"),
					tool("edit_document", "5 changes"),
					tool("edit_document", "4 changes"),
					tool("view_frame"),
					say("Cards shows the physical and virtual cards with freeze, PIN and limit controls, plus the latest card activity."),
				]),
			],
		},
		{
			id: "turn-2",
			parts: [{ type: "text", text: "Add a dark mode" }],
			runs: [
				run("Lead", 0, second, 68, [
					tool("get_document"),
					tool("read_skill", "dark-mode"),
					tool("edit_document", "12 changes"),
					tool("view_frame"),
					say(
						"Every color now comes from a token with a dark value, so all three screens and the components switch together. Use the moon button above a frame to compare both modes.",
					),
				]),
			],
		},
	],
};
