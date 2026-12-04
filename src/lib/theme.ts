import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark" | "system";

const media = window.matchMedia("(prefers-color-scheme: dark)");
const listeners = new Set<() => void>();

function stored(): Theme {
	try {
		const value = localStorage.getItem("theme");
		if (value === "light" || value === "dark") return value;
	} catch {
		return "system";
	}
	return "system";
}

let theme = stored();

function paint() {
	const dark = theme === "dark" || (theme === "system" && media.matches);
	document.documentElement.classList.toggle("dark", dark);
	document.documentElement.style.background = dark ? "#0d0d0f" : "#ffffff";
}

paint();
media.addEventListener("change", paint);

export function setTheme(next: Theme) {
	theme = next;
	try {
		localStorage.setItem("theme", next);
	} catch {}
	paint();
	for (const listener of listeners) listener();
}

export function useTheme() {
	return useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		() => theme,
	);
}
