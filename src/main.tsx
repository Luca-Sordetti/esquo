import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "@/App";
import "@/index.css";
import "@/lib/theme";
import { Toaster } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { api } from "@/lib/api";
import { useStore } from "@/lib/store";
import { gesture } from "@/canvas/drag";
import { copyFrames, deleteSelection, pasteClipboard } from "@/canvas/actions";
import { copyElements } from "@/canvas/commands";
import { ErrorBoundary, reportError } from "@/components/error-boundary";

addEventListener("error", (event) => reportError("error", event.error ?? event.message));
addEventListener("unhandledrejection", (event) => reportError("unhandled rejection", event.reason));

document.addEventListener("contextmenu", (event) => {
	if (event.target instanceof Element && event.target.closest("input, textarea, [contenteditable=true]")) return;
	event.preventDefault();
});

document.addEventListener("focusout", () =>
	queueMicrotask(() => {
		const anchor = document.getSelection()?.anchorNode;
		const editable = (anchor instanceof Element ? anchor : anchor?.parentElement)?.closest("[contenteditable=true]");
		if (editable && !editable.contains(document.activeElement)) document.getSelection()?.removeAllRanges();
	}),
);

function deepActive() {
	let active = document.activeElement;
	while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
	return active;
}

listen<boolean>("menu-undo", ({ payload: redo }) => {
	if (gesture.cancel) return gesture.cancel();
	const active = deepActive();
	const frame = active instanceof HTMLIFrameElement ? active.contentDocument : null;
	const focused = frame?.activeElement ?? active;
	if (focused?.closest("input, textarea, select, [contenteditable=true], [contenteditable=plaintext-only]")) {
		(frame ?? document).execCommand(redo ? "redo" : "undo");
		return;
	}
	const { project } = useStore.getState();
	if (project) api.undo(project.id, redo);
});

function closeCurrent() {
	const { project, closeTab } = useStore.getState();
	if (project) return closeTab(project.id);
	getCurrentWindow().close();
}

listen("menu-close", closeCurrent);

if (!navigator.userAgent.includes("Mac"))
	window.addEventListener("keydown", (event) => {
		if (!event.ctrlKey || event.altKey || event.shiftKey || event.key.toLowerCase() !== "w") return;
		event.preventDefault();
		closeCurrent();
	});

listen<"cut" | "copy" | "paste">("menu-edit", async ({ payload: action }) => {
	const active = deepActive();
	const frame = active instanceof HTMLIFrameElement ? active.contentDocument : null;
	const focused = frame?.activeElement ?? active;
	const selection = (frame ?? document).getSelection();
	const text =
		focused?.closest("input, textarea, select, [contenteditable=true], [contenteditable=plaintext-only], [role=dialog], [role=menu]") ||
		document.querySelector("[role=dialog]:not([aria-hidden=true])") ||
		(selection && !selection.isCollapsed);
	if (!text && useStore.getState().project) {
		if (action === "paste") return pasteClipboard(null);
		if (copyFrames() || copyElements()) {
			if (action === "cut") await deleteSelection();
			return;
		}
	}
	await api.nativeEdit(action);
});

createRoot(document.getElementById("root") as HTMLElement, {
	onCaughtError: (error, info) => reportError("render", error, info.componentStack),
	onUncaughtError: (error, info) => reportError("render", error, info.componentStack),
}).render(
	<StrictMode>
		<TooltipProvider>
			<Toaster>
				<ErrorBoundary>
					<App />
				</ErrorBoundary>
			</Toaster>
		</TooltipProvider>
	</StrictMode>,
);
