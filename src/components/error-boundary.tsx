import { Component, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useStore } from "@/lib/store";

export function reportError(source: string, error: unknown, componentStack?: string) {
	const { project, tabs, page } = useStore.getState();
	const detail = error instanceof Error ? (error.stack ?? `${error.name}: ${error.message}`) : String(error);
	const context = `project=${project?.id ?? "home"} tabs=${tabs.length} page=${page ?? "-"} ua=${navigator.userAgent}`;
	api.logError([`${source}: ${detail}`, componentStack?.trim(), context].filter(Boolean).join("\n")).catch(() => {});
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
	state = { failed: false };

	static getDerivedStateFromError() {
		return { failed: true };
	}

	render() {
		if (!this.state.failed) return this.props.children;
		return (
			<div className="flex h-screen flex-col items-center justify-center gap-4 bg-background p-6 text-center text-foreground">
				<div className="flex flex-col gap-1">
					<h1 className="text-base font-medium">Something went wrong</h1>
					<p className="max-w-sm text-sm text-muted-foreground">The error was saved to crash.log in the app data folder. Your projects are saved.</p>
				</div>
				<Button onClick={() => location.reload()}>Reload</Button>
			</div>
		);
	}
}
