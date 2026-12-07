import { Component, type ReactNode } from "react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useStore } from "@/lib/store";
import { t } from "@/lib/i18n";

function describe(error: unknown) {
	const detail = error instanceof Error ? (error.stack ?? `${error.name}: ${error.message}`) : String(error);
	const { project, tabs, page } = useStore.getState();
	const context = `project=${project ? `${project.id} "${project.name}" ${project.path}` : "home"} tabs=${tabs.length} page=${page ?? "-"} ua=${navigator.userAgent}`;
	return { detail, context };
}

export function reportError(source: string, error: unknown, componentStack?: string) {
	const { detail, context } = describe(error);
	api.logError([`${source}: ${detail}`, componentStack?.trim(), context].filter(Boolean).join("\n")).catch(() => {});
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown; failed: boolean }> {
	state = { error: null as unknown, failed: false };

	static getDerivedStateFromError(error: unknown) {
		return { error, failed: true };
	}

	render() {
		if (!this.state.failed) return this.props.children;
		const { error } = this.state;
		const message = error instanceof Error ? error.message : String(error);
		return (
			<div className="flex h-screen flex-col items-center justify-center gap-4 bg-background p-6 text-center text-foreground">
				<div className="flex flex-col gap-1">
					<h1 className="text-base font-medium">{t("Something went wrong")}</h1>
					<p className="max-w-sm text-sm text-muted-foreground">
						{t("The error was saved to crash.log in the app data folder. Your projects are saved.")}
					</p>
				</div>
				<pre className="max-h-40 max-w-xl overflow-auto rounded-md bg-muted px-3 py-2 text-left font-mono text-xs whitespace-pre-wrap text-muted-foreground select-text">
					{message}
				</pre>
				<div className="flex gap-2">
					<Button variant="outline" onClick={() => api.revealCrashLog().catch(() => {})}>
						{t("Open crash log")}
					</Button>
					<Button
						variant="outline"
						onClick={() => {
							const { detail, context } = describe(error);
							writeText(`${detail}\n${context}`).catch(() => {});
						}}
					>
						{t("Copy error")}
					</Button>
					<Button onClick={() => location.reload()}>{t("Reload")}</Button>
				</div>
			</div>
		);
	}
}
