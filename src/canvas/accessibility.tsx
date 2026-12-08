import { AccessibilityIcon, RulerIcon } from "lucide-react";
import { create } from "zustand";
import { isRunning, type Part, send } from "@/agent/chat";
import type { Issue } from "@/canvas/audit";
import { consistency } from "@/canvas/consistency";
import { capture, isResponsive } from "@/canvas/frame";
import { XIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { errorMessage } from "@/lib/api";
import { t } from "@/lib/i18n";
import { useStore } from "@/lib/store";

type Kind = "accessibility" | "consistency";

const useAudit = create<{ root: string | null; kind: Kind; issues: Issue[]; checking: boolean }>(() => ({
	root: null,
	kind: "accessibility",
	issues: [],
	checking: false,
}));

const RULES: Record<string, string> = {
	contrast: t("Contrast"),
	alt: t("Alt text"),
	name: t("Name"),
	label: t("Label"),
	h1: t("Headings"),
	heading: t("Headings"),
	target: t("Tap target"),
	overflow: t("Text overflow"),
	token: t("Color token"),
	spacing: t("Spacing"),
	type: t("Type scale"),
	radius: t("Radius"),
	component: t("Component"),
	button: t("Buttons"),
};

const FIX: Record<Kind, string> = {
	accessibility: "Fix these accessibility issues without changing the look more than needed:",
	consistency:
		"Fix these consistency issues without changing the look more than needed (use the design tokens and the spacing and type scales, turn copied blocks into components with make_component):",
};

export function checkConsistency(root: string) {
	useAudit.setState({ root, kind: "consistency", issues: consistency(useStore.getState().snapshot, root), checking: false });
}

export async function checkAccessibility(root: string) {
	const node = useStore.getState().snapshot.nodes.get(root);
	useAudit.setState({ root, kind: "accessibility", issues: [], checking: true });
	try {
		const issues: Issue[] = [];
		for (const mobile of isResponsive(node) ? [false, true] : [false]) {
			const found: Issue[] = JSON.parse(await capture(root, "png", 1, mobile, { audit: true }));
			for (const issue of found) if (!issues.some((seen) => seen.node === issue.node && seen.rule === issue.rule)) issues.push(issue);
		}
		if (useAudit.getState().root === root) useAudit.setState({ issues, checking: false });
	} catch (error) {
		useAudit.setState({ root: null, checking: false });
		toast.add({ title: t("Could not check accessibility"), description: errorMessage(error), type: "error" });
	}
}

async function fix() {
	const { issues, kind } = useAudit.getState();
	const { snapshot, chat } = useStore.getState();
	if (issues.length === 0 || isRunning(chat)) return;
	const parts: Part[] = [{ type: "text", text: FIX[kind] }];
	issues.forEach((issue, index) => {
		const node = snapshot.nodes.get(issue.node);
		parts.push({ type: "text", text: `\n${index + 1}. ` });
		if (node) parts.push({ type: "chip", kind: "node", id: issue.node, name: node.name || node.text?.slice(0, 32) || `<${node.tag}>` });
		parts.push({ type: "text", text: ` ${issue.message}` });
	});
	useAudit.setState({ root: null, issues: [] });
	await send(parts, { solo: true });
}

export function AccessibilityPanel() {
	const root = useAudit((state) => state.root);
	const issues = useAudit((state) => state.issues);
	const checking = useAudit((state) => state.checking);
	const kind = useAudit((state) => state.kind);
	const Icon = kind === "accessibility" ? AccessibilityIcon : RulerIcon;
	const title = kind === "accessibility" ? t("Accessibility") : t("Consistency");
	const check = kind === "accessibility" ? t("Accessibility check") : t("Consistency check");
	const closeLabel = kind === "accessibility" ? t("Close accessibility check") : t("Close consistency check");
	const name = useStore((state) => (root ? state.snapshot.nodes.get(root)?.name : ""));
	const running = useStore((state) => isRunning(state.chat));
	if (!root) return null;
	return (
		<section
			aria-label={check}
			data-scroll
			className="absolute top-4 right-4 z-10 flex transform-gpu max-h-[calc(100%-6rem)] w-80 flex-col rounded-xl border bg-background shadow-lg dark:bg-card"
			onPointerDown={(event) => event.stopPropagation()}
		>
			<header className="flex h-11 shrink-0 items-center gap-2 border-b pr-1.5 pl-3">
				<Icon className="size-4 text-muted-foreground" />
				<h2 className="min-w-0 flex-1 truncate text-sm font-medium">{name || title}</h2>
				<Button variant="ghost" size="icon-sm" aria-label={closeLabel} onClick={() => useAudit.setState({ root: null, issues: [] })}>
					<XIcon />
				</Button>
			</header>
			{checking && (
				<p className="flex h-11 items-center gap-2 px-3 text-sm text-muted-foreground">
					<Spinner />
					{t("Checking…")}
				</p>
			)}
			{!checking && issues.length === 0 && <p className="flex h-11 items-center px-3 text-sm text-muted-foreground">{t("No issues found.")}</p>}
			{!checking && issues.length > 0 && (
				<>
					<ul data-scroll-area className="flex min-h-0 flex-col gap-0.5 overflow-y-auto p-1.5">
						{issues.map((issue) => (
							<li key={`${issue.node}:${issue.rule}`}>
								<button
									type="button"
									className="flex w-full flex-col items-start gap-0.5 rounded-lg px-2 py-1.5 text-left transition-colors duration-150 ease-out hover:bg-muted"
									onClick={() => {
										useStore.getState().revealNode(issue.id);
										if (issue.node !== issue.id) useStore.setState({ part: issue.node });
									}}
								>
									<span className="text-xs font-medium text-muted-foreground">{RULES[issue.rule] ?? issue.rule}</span>
									<span className="text-sm break-words">{issue.message}</span>
								</button>
							</li>
						))}
					</ul>
					<footer className="flex shrink-0 items-center gap-2 border-t p-2 pl-3">
						<span className="flex-1 text-sm text-muted-foreground">
							{issues.length === 1 ? t("1 issue") : t("{count} issues", { count: issues.length })}
						</span>
						<Button variant="ghost" size="sm" onClick={() => (kind === "accessibility" ? checkAccessibility(root) : checkConsistency(root))}>
							{t("Check again")}
						</Button>
						<Button size="sm" disabled={running} onClick={fix}>
							{t("Fix with agent")}
						</Button>
					</footer>
				</>
			)}
		</section>
	);
}
