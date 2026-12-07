import { ArrowRightIcon } from "lucide-react";
import { CircleIcon, LoaderIcon } from "@/components/icons";
import { CheckIcon } from "@/components/icons";
import { memo, useState } from "react";
import ReactMarkdown, { type Components, defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { isRunning, send } from "@/agent/chat";
import { ChipView } from "@/agent/chip";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

type Swatch = { name?: string; hex: string; role?: string };
type PlanStep = { title: string; status?: "done" | "active" | "todo" };

const blocks = ["choices", "palette", "plan"];

function Choices({ items }: { items: string[] }) {
	const running = useStore((state) => isRunning(state.chat));
	const [custom, setCustom] = useState("");
	return (
		<div className="my-2 flex flex-col gap-1.5">
			{items.map((item) => (
				<button
					key={item}
					type="button"
					disabled={running}
					onClick={() => send([{ type: "text", text: item }])}
					className="group/choice flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-left text-sm transition-colors hover:border-foreground/20 hover:bg-muted disabled:pointer-events-none disabled:opacity-50"
				>
					<span className="flex-1">{item}</span>
					<ArrowRightIcon className="size-3.5 text-muted-foreground transition-transform group-hover/choice:translate-x-0.5" />
				</button>
			))}
			<form
				className="flex items-center gap-2 rounded-lg border bg-card py-1 pr-1 pl-3"
				onSubmit={(event) => {
					event.preventDefault();
					if (!custom.trim()) return;
					send([{ type: "text", text: custom.trim() }]);
					setCustom("");
				}}
			>
				<input
					value={custom}
					onChange={(event) => setCustom(event.target.value)}
					disabled={running}
					placeholder={t("Something else…")}
					aria-label={t("Your own answer")}
					className="min-w-0 flex-1 bg-transparent py-1 text-sm outline-none placeholder:text-muted-foreground disabled:opacity-50"
				/>
				<Button type="submit" variant="ghost" size="icon-xs" aria-label={t("Send answer")} disabled={running || !custom.trim()}>
					<ArrowRightIcon />
				</Button>
			</form>
		</div>
	);
}

function Palette({ swatches }: { swatches: Swatch[] }) {
	return (
		<div className="my-2 grid grid-cols-2 gap-1.5">
			{swatches.map((swatch) => (
				<button
					key={`${swatch.hex}-${swatch.name}`}
					type="button"
					onClick={() =>
						navigator.clipboard.writeText(swatch.hex).then(() => toast.add({ title: t("Copied {value}", { value: swatch.hex }), type: "success" }))
					}
					className="flex items-center gap-2 rounded-lg border bg-card p-1.5 text-left transition-colors hover:bg-muted"
				>
					<span className="size-8 shrink-0 rounded-md ring-1 ring-foreground/10" style={{ background: swatch.hex }} />
					<span className="min-w-0">
						<span className="block truncate text-xs font-medium">{swatch.name ?? swatch.role ?? swatch.hex}</span>
						<span className="block font-mono text-[0.7rem] text-muted-foreground uppercase">{swatch.hex}</span>
					</span>
				</button>
			))}
		</div>
	);
}

function Plan({ steps }: { steps: PlanStep[] }) {
	return (
		<ol className="my-2 flex flex-col gap-0.5 rounded-lg border bg-card p-1.5">
			{steps.map((step) => (
				<li key={step.title} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-sm">
					{step.status === "done" && <CheckIcon className="size-3.5 shrink-0 text-success" />}
					{step.status === "active" && <LoaderIcon className="size-3.5 shrink-0 animate-spin text-foreground" />}
					{(step.status === undefined || step.status === "todo") && <CircleIcon className="size-3.5 shrink-0 text-muted-foreground" />}
					<span className={cn(step.status === "done" && "text-muted-foreground line-through decoration-muted-foreground/40")}>{step.title}</span>
				</li>
			))}
		</ol>
	);
}

function LayerLink({ id, children }: { id: string; children: React.ReactNode }) {
	const exists = useStore((state) => state.snapshot.nodes.has(id));
	if (!exists) return <>{children}</>;
	return <ChipView chip={{ kind: "node", id, name: typeof children === "string" ? children : id }} />;
}

const plugins = [remarkGfm];

const urlTransform = (url: string) => (url.startsWith("layer:") ? url : defaultUrlTransform(url));

const components: Components = {
	a: ({ href, children }) => {
		if (href?.startsWith("layer:")) return <LayerLink id={href.slice(6)}>{children}</LayerLink>;
		return <a href={href}>{children}</a>;
	},
	pre: ({ children }) => <>{children}</>,
	code: ({ className, children }) => {
		const language = /language-(\w+)/.exec(className ?? "")?.[1];
		const source = String(children).replace(/\n$/, "");
		if (!language && !source.includes("\n")) return <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">{children}</code>;
		if (language && blocks.includes(language)) {
			let data: unknown = null;
			try {
				data = JSON.parse(source);
			} catch {
				return <div className="my-2 h-16 animate-pulse rounded-lg bg-muted" />;
			}
			if (!Array.isArray(data)) return null;
			switch (language) {
				case "choices":
					return <Choices items={data.map(String)} />;
				case "palette":
					return <Palette swatches={data as Swatch[]} />;
				default:
					return <Plan steps={data as PlanStep[]} />;
			}
		}
		return (
			<pre className="my-2 overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs">
				<code>{source}</code>
			</pre>
		);
	},
};

export const Markdown = memo(function Markdown({ text }: { text: string }) {
	return (
		<div className="text-[15px] leading-relaxed select-text [&_a]:text-primary [&_a]:underline [&_h1]:mt-3 [&_h1]:mb-1.5 [&_h1]:text-base [&_h1]:font-semibold [&_h2]:mt-3 [&_h2]:mb-1.5 [&_h2]:font-semibold [&_h3]:mt-2 [&_h3]:mb-1 [&_h3]:font-medium [&_li]:my-0.5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_strong]:font-medium [&_table]:my-2 [&_table]:w-full [&_table]:text-xs [&_td]:border-t [&_td]:py-1.5 [&_td]:pr-2 [&_th]:pb-1.5 [&_th]:pr-2 [&_th]:text-left [&_th]:font-medium [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
			<ReactMarkdown remarkPlugins={plugins} components={components} urlTransform={urlTransform}>
				{text}
			</ReactMarkdown>
		</div>
	);
});
