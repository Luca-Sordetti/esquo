import { convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrent, onOpenUrl } from "@tauri-apps/plugin-deep-link";
import { relaunch } from "@tauri-apps/plugin-process";
import { check } from "@tauri-apps/plugin-updater";
import { useEffect } from "react";
import { toast } from "@/components/ui/toast";
import { api, errorMessage, type ProjectMeta } from "@/lib/api";
import { loadDoc, useStore } from "@/lib/store";
import { DesignPage } from "@/pages/design";
import { HomePage } from "@/pages/home";
import { SettingsDialog } from "@/settings/settings-dialog";
import { CommandPalette } from "@/components/command-palette";
import { ImagePreview } from "@/agent/chip";
import { capture, renderHtml } from "@/canvas/frame";
import { listenCollab, openJoinLinks } from "@/canvas/collab";
import { t } from "@/lib/i18n";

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
				openJoinLinks(await getCurrent());
			})
			.catch((error) => toast.add({ title: t("Could not load your projects"), description: errorMessage(error), type: "error" }));

		if (import.meta.env.PROD)
			check()
				.then(async (update) => {
					if (!update) return;
					await update.downloadAndInstall();
					toast.add({
						title: t("Version {version} is ready", { version: update.version }),
						description: t("Restart to finish updating."),
						timeout: 0,
						actionProps: { children: t("Restart"), onClick: () => relaunch() },
					});
				})
				.catch(() => {});

		const listener = (event: KeyboardEvent) => {
			if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
			if (event.shiftKey && event.key.toLowerCase() === "t") {
				event.preventDefault();
				useStore.getState().reopenTab();
				return;
			}
			if (event.key !== ",") return;
			event.preventDefault();
			useStore.getState().openSettings();
		};
		window.addEventListener("keydown", listener);
		const captured = listen<{ request: string; project: string; root: string; mobile: boolean; mode: "image" | "measure" | "audit"; scale: number }>(
			"capture",
			async ({ payload }) => {
				try {
					await loadDoc(payload.project);
					const result = await capture(payload.root, "png", payload.scale, payload.mobile, {
						measure: payload.mode === "measure",
						audit: payload.mode === "audit",
						consistency: payload.mode === "audit",
						project: payload.project,
					});
					await api.captureDone(payload.request, result, null);
				} catch (error) {
					await api.captureDone(payload.request, null, errorMessage(error));
				}
			},
		);
		const videoFrames = listen<{ request: string; path: string }>("video-frames", async ({ payload }) => {
			const video = document.createElement("video");
			try {
				video.crossOrigin = "anonymous";
				video.muted = true;
				video.preload = "auto";
				video.src = convertFileSrc(payload.path);
				await new Promise((resolve, reject) => {
					video.onloadeddata = resolve;
					video.onerror = () => reject(new Error("This video format cannot be read"));
				});
				const duration = Number.isFinite(video.duration) ? video.duration : 0;
				const count = Math.min(12, Math.max(1, Math.ceil(duration / 2)));
				const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
				const canvas = document.createElement("canvas");
				canvas.width = Math.round(video.videoWidth * scale);
				canvas.height = Math.round(video.videoHeight * scale);
				const context = canvas.getContext("2d");
				if (!context) throw new Error("Canvas unavailable");
				const frames = [];
				for (let index = 0; index < count; index++) {
					const time = (duration * (index + 0.5)) / count;
					await new Promise((resolve) => {
						video.onseeked = resolve;
						setTimeout(resolve, 5000);
						video.currentTime = time;
					});
					context.drawImage(video, 0, 0, canvas.width, canvas.height);
					frames.push({ time, data: canvas.toDataURL("image/jpeg", 0.8).split(",")[1] });
				}
				await api.captureDone(payload.request, JSON.stringify({ duration, frames }), null);
			} catch (error) {
				await api.captureDone(payload.request, null, errorMessage(error));
			} finally {
				video.removeAttribute("src");
				video.load();
			}
		});
		const rendered = listen<{ request: string; html: string; width: number; height: number }>("render-html", async ({ payload }) => {
			try {
				await api.captureDone(payload.request, await renderHtml(payload.html, payload.width, payload.height), null);
			} catch (error) {
				await api.captureDone(payload.request, null, errorMessage(error));
			}
		});
		const stopCollab = listenCollab();
		const linked = onOpenUrl(openJoinLinks);
		const opened = listen<ProjectMeta>("open-project", (event) => useStore.getState().openProject(event.payload));
		const assetReady = listen<{ project: string; path: string; error: string | null }>("asset-ready", ({ payload }) => {
			if (payload.error) {
				toast.add({ title: t("An image could not be generated"), description: payload.error, type: "error" });
				return;
			}
			useStore.setState((state) => ({ assetVersions: { ...state.assetVersions, [payload.path]: Date.now() } }));
		});
		return () => {
			window.removeEventListener("keydown", listener);
			stopCollab();
			opened.then((stop) => stop());
			linked.then((stop) => stop());
			captured.then((stop) => stop());
			rendered.then((stop) => stop());
			videoFrames.then((stop) => stop());
			assetReady.then((stop) => stop());
		};
	}, []);

	if (!ready) return <div data-tauri-drag-region className="h-svh bg-background" />;

	return (
		<>
			{project ? <DesignPage key={project.id} project={project} /> : <HomePage />}
			<SettingsDialog />
			<CommandPalette />
			<ImagePreview />
		</>
	);
}
