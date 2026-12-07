import { snapshotOf } from "@/lib/store";
import { setTheme } from "@/lib/theme";
import { preview, projectId } from "./project";
import { downloadToEdit } from "./tauri/core";

addEventListener("message", (event: MessageEvent<{ type?: string; theme?: string }>) => {
	if (event.origin !== location.origin || event.data?.type !== "esquo-demo-theme") return;
	if (event.data.theme === "light" || event.data.theme === "dark") setTheme(event.data.theme);
});

const fetchOriginal = window.fetch.bind(window);
window.fetch = (input, init) => {
	const url = input instanceof Request ? input.url : String(input);
	if (!url.includes("/project/preview.json")) return fetchOriginal(input, init);
	return Promise.resolve(Response.json({ ...preview, theme: snapshotOf(projectId)?.theme ?? "" }));
};

const blocked = new Set([
	"Home",
	"Open another project",
	"Project options",
	"Close Acme website",
	"Taste",
	"Skills",
	"Connect agents",
	"Join a shared project",
	"Light theme",
	"Dark theme",
	"Settings (⌘,)",
	"Preview in browser",
	"View on phone",
	"Share",
	"Comment (C)",
]);

for (const type of ["pointerdown", "mousedown", "click"]) {
	document.addEventListener(
		type,
		(event) => {
			const control = (event.target as Element | null)?.closest?.("button, [role=button], [aria-label]");
			const label = control?.getAttribute("aria-label") ?? control?.querySelector(".sr-only")?.textContent;
			if (!label || !blocked.has(label)) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			if (type === "click") downloadToEdit();
		},
		true,
	);
}

addEventListener(
	"keydown",
	(event) => {
		const command = event.metaKey || event.ctrlKey;
		const editing = (event.target as Element | null)?.closest?.("input, textarea, [contenteditable=true]");
		const key = event.key.toLowerCase();
		if (!(command && (key === "," || key === "k")) && !(key === "c" && !command && !editing)) return;
		event.preventDefault();
		event.stopImmediatePropagation();
	},
	true,
);
