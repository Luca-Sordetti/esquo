import { listen } from "@tauri-apps/api/event";
import { relaunch } from "@tauri-apps/plugin-process";
import { check } from "@tauri-apps/plugin-updater";
import { useEffect } from "react";
import { toast } from "@/components/ui/toast";
import { api, errorMessage, type ProjectMeta } from "@/lib/api";
import { useStore } from "@/lib/store";
import { DesignPage } from "@/pages/design";
import { HomePage } from "@/pages/home";
import { SettingsDialog } from "@/settings/settings-dialog";
import { ImagePreview } from "@/agent/chip";
import { capture } from "@/canvas/frame";

let boot: Promise<unknown> | null = null;

export default function App() {
	const project = useStore((state) => state.project);
	const ready = useStore((state) => state.dataDir !== "");

	useEffect(() => {
		boot ??= Promise.all([
			api.dataDir().then((dataDir) => useStore.setState({ dataDir })),
			api.getSettings().then((settings) => useStore.setState({ settings })),
			api.agentModels().then((models) => useStore.setState({ models })),
			useStore.getState().refreshProjects(),
		])
			.then(async () => {
				const pending = await api.pendingOpen();
				if (pending) useStore.getState().openProject(pending);
			})
			.catch((error) => toast.add({ title: "Could not load your projects", description: errorMessage(error), type: "error" }));

		if (import.meta.env.PROD)
			check()
				.then(async (update) => {
					if (!update) return;
					await update.downloadAndInstall();
					toast.add({
						title: `Version ${update.version} is ready`,
						description: "Restart to finish updating.",
						timeout: 0,
						actionProps: { children: "Restart", onClick: () => relaunch() },
					});
				})
				.catch(() => {});

		const listener = (event: KeyboardEvent) => {
			if (!(event.metaKey || event.ctrlKey) || event.key !== ",") return;
			event.preventDefault();
			useStore.getState().openSettings();
		};
		window.addEventListener("keydown", listener);
		const captured = listen<{ request: string; project: string; root: string; mobile: boolean; mode: "image" | "measure"; scale: number }>(
			"capture",
			async ({ payload }) => {
				try {
					const state = useStore.getState();
					if (!state.tabs.some((tab) => tab.id === payload.project)) {
						const meta = (await api.listProjects()).find((item) => item.id === payload.project);
						if (!meta) throw new Error("Unknown project");
						await state.openProject(meta);
					}
					const result = await capture(payload.root, "png", payload.scale, payload.mobile, {
						measure: payload.mode === "measure",
						project: payload.project,
					});
					await api.captureDone(payload.request, result, null);
				} catch (error) {
					await api.captureDone(payload.request, null, errorMessage(error));
				}
			},
		);
		const opened = listen<ProjectMeta>("open-project", (event) => useStore.getState().openProject(event.payload));
		const assetReady = listen<{ project: string; path: string; error: string | null }>("asset-ready", ({ payload }) => {
			if (payload.error) {
				toast.add({ title: "An image could not be generated", description: payload.error, type: "error" });
				return;
			}
			useStore.setState((state) => ({ assetVersions: { ...state.assetVersions, [payload.path]: Date.now() } }));
		});
		return () => {
			window.removeEventListener("keydown", listener);
			opened.then((stop) => stop());
			captured.then((stop) => stop());
			assetReady.then((stop) => stop());
		};
	}, []);

	if (!ready) return <div data-tauri-drag-region className="h-svh bg-background" />;

	return (
		<>
			{project ? <DesignPage key={project.id} project={project} /> : <HomePage />}
			<SettingsDialog />
			<ImagePreview />
		</>
	);
}
