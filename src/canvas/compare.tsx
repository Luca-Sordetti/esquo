import { useEffect, useState } from "react";
import { restoreCheckpoint } from "@/canvas/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useRetained } from "@/hooks/use-retained";
import { api, type Checkpoint } from "@/lib/api";
import { useStore } from "@/lib/store";
import { t } from "@/lib/i18n";

export type Comparison = { root: string; version: Checkpoint };

export function CompareDialog({ comparison, onClose }: { comparison: Comparison | null; onClose: () => void }) {
	const shown = useRetained(comparison);
	const [mode, setMode] = useState<"side" | "slider">("side");
	const [split, setSplit] = useState(50);
	const [urls, setUrls] = useState<[string, string] | null>(null);
	const [paneWidth, setPaneWidth] = useState(0);
	const node = useStore((state) => (shown ? state.snapshot.nodes.get(shown.root) : undefined));

	useEffect(() => {
		const project = useStore.getState().project;
		if (!comparison || !project) return;
		setUrls(null);
		setSplit(50);
		Promise.all([api.previewUrl(project.id, comparison.root, comparison.version.id), api.previewUrl(project.id, comparison.root, null)])
			.then(setUrls)
			.catch(() => setUrls(null));
	}, [comparison]);

	const width = node?.frame?.width ?? 1440;
	const rendered =
		(shown?.root ? document.querySelector<HTMLElement>(`[data-frame="${CSS.escape(shown.root)}"]`)?.offsetHeight : undefined) ?? node?.frame?.height ?? 900;
	const height = Math.max(rendered * 1.5, rendered + 800);
	const columns = mode === "side" ? 2 : 1;
	const scale = paneWidth > 0 ? Math.min(1, (paneWidth - (columns - 1) * 12) / columns / width) : 0;

	const pane = (url: string, label: string, clip?: string) => (
		<div className="absolute inset-0 overflow-hidden" style={clip ? { clipPath: clip } : undefined}>
			<iframe
				title={label}
				src={url}
				scrolling="no"
				className="pointer-events-none origin-top-left border-0 bg-white"
				style={{ width, height, transform: `scale(${scale})` }}
			/>
		</div>
	);

	return (
		<Dialog open={comparison !== null} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="flex h-[min(46rem,calc(100dvh-2rem))] w-[min(72rem,calc(100vw-2rem))] flex-col gap-3 sm:max-w-none">
				<DialogHeader className="flex-row items-center justify-between gap-3 pr-8">
					<DialogTitle className="truncate">{t("{name} versions", { name: node?.name || t("Frame") })}</DialogTitle>
					<ToggleGroup value={[mode]} onValueChange={(value) => value[0] && setMode(value[0] as "side" | "slider")} variant="outline" size="sm">
						<ToggleGroupItem value="side">{t("Side by side")}</ToggleGroupItem>
						<ToggleGroupItem value="slider">{t("Slider")}</ToggleGroupItem>
					</ToggleGroup>
				</DialogHeader>
				<div className="grid grid-cols-2 gap-3 text-xs text-muted-foreground">
					<span>{t("Before “{label}”", { label: shown?.version.label ?? "" })}</span>
					<span className={mode === "side" ? "" : "text-right"}>{t("Current")}</span>
				</div>
				<div
					ref={(element) => {
						if (!element) return;
						const observer = new ResizeObserver(() => setPaneWidth(element.clientWidth));
						observer.observe(element);
						return () => observer.disconnect();
					}}
					className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto rounded-lg bg-muted"
				>
					{urls && scale > 0 && mode === "side" && (
						<div className="grid grid-cols-2 gap-3" style={{ height: height * scale }}>
							<div className="relative">{pane(urls[0], t("Earlier version"))}</div>
							<div className="relative">{pane(urls[1], t("Current version"))}</div>
						</div>
					)}
					{urls && scale > 0 && mode === "slider" && (
						<div className="relative" style={{ height: height * scale }}>
							{pane(urls[1], t("Current version"))}
							{pane(urls[0], t("Earlier version"), `inset(0 calc(100% - ${(split / 100) * width * scale}px) 0 0)`)}
							<div
								className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-primary"
								style={{ left: `${(split / 100) * width * scale}px` }}
							/>
						</div>
					)}
				</div>
				{mode === "slider" && (
					<input
						type="range"
						min={0}
						max={100}
						value={split}
						aria-label={t("Compare position")}
						onChange={(event) => setSplit(Number(event.target.value))}
						className="w-full accent-primary"
					/>
				)}
				<DialogFooter>
					<Button variant="outline" onClick={onClose}>
						{t("Close")}
					</Button>
					<Button
						onClick={() => {
							if (!shown) return;
							restoreCheckpoint(shown.version.id, shown.root);
							onClose();
						}}
					>
						{t("Restore this version")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
