import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "@/App";
import "@/index.css";
import "@/lib/theme";
import { Toaster } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";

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

createRoot(document.getElementById("root") as HTMLElement).render(
	<StrictMode>
		<TooltipProvider>
			<Toaster>
				<App />
			</Toaster>
		</TooltipProvider>
	</StrictMode>,
);
