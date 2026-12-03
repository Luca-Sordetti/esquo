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
		const opened = listen<ProjectMeta>("open-project", (event) => useStore.getState().openProject(event.payload));
		return () => {
			window.removeEventListener("keydown", listener);
			opened.then((stop) => stop());
		};
	}, []);

	if (!ready) return <div data-tauri-drag-region className="h-svh bg-sidebar" />;

	return (
		<>
			{project ? <DesignPage key={project.id} project={project} /> : <HomePage />}
			<SettingsDialog />
			<ImagePreview />
		</>
	);
}
