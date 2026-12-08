import { setTheme } from "@/lib/theme";
import { downloadToEdit } from "./tauri/core";

addEventListener("message", (event: MessageEvent<{ type?: string; theme?: string }>) => {
	if (event.origin !== location.origin || event.data?.type !== "esquo-demo-theme") return;
	if (event.data.theme === "light" || event.data.theme === "dark") setTheme(event.data.theme);
});

const ready = () => {
	if (document.documentElement.hasAttribute("data-ready")) return;
	document.documentElement.setAttribute("data-ready", "");
	parent.postMessage({ type: "esquo-demo-ready" }, location.origin);
};
const canvas = new MutationObserver(() => {
	if (!document.querySelector("[data-frame]")) return;
	canvas.disconnect();
	setTimeout(ready, 300);
});
canvas.observe(document, { childList: true, subtree: true });
setTimeout(ready, 8000);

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
		const origin = event.composedPath()[0];
		const editing = origin instanceof Element && Boolean(origin.closest("input, textarea, [contenteditable]"));
		const key = event.key.toLowerCase();
		if (!(command && (key === "," || key === "k")) && !(key === "c" && !command && !editing)) return;
		event.preventDefault();
		event.stopImmediatePropagation();
	},
	true,
);
