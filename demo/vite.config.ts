import { fileURLToPath, URL } from "node:url";
import process from "node:process";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const shim = (name: string) => fileURLToPath(new URL(`./tauri/${name}.ts`, import.meta.url));

export default defineConfig({
	root: fileURLToPath(new URL(".", import.meta.url)),
	base: process.env.DEMO_BASE ?? "./",
	plugins: [react(), tailwindcss()],
	resolve: {
		alias: {
			"@/index.css": fileURLToPath(new URL("./app.css", import.meta.url)),
			"@tauri-apps/api/core": shim("core"),
			"@tauri-apps/api/event": shim("event"),
			"@tauri-apps/api/webview": shim("webview"),
			"@tauri-apps/api/window": shim("window"),
			"@tauri-apps/plugin-clipboard-manager": shim("clipboard"),
			"@tauri-apps/plugin-deep-link": shim("deep-link"),
			"@tauri-apps/plugin-dialog": shim("dialog"),
			"@tauri-apps/plugin-process": shim("process"),
			"@tauri-apps/plugin-updater": shim("updater"),
			"@": fileURLToPath(new URL("../src", import.meta.url)),
		},
	},
	build: {
		outDir: process.env.DEMO_OUT_DIR ?? fileURLToPath(new URL("../dist-demo", import.meta.url)),
		emptyOutDir: true,
	},
});
