import { save } from "@tauri-apps/plugin-dialog";
import { useEffect, useState } from "react";
import { capture, isResponsive } from "@/canvas/frame";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useRetained } from "@/hooks/use-retained";
import { api, errorMessage } from "@/lib/api";
import { t } from "@/lib/i18n";
import { type Override, type Snapshot, useStore } from "@/lib/store";

type Options = { format: "mp4" | "gif"; size: 1080 | 720; mobile: boolean; seconds: number; transition: "fade" | "slide" | "none" };

const TRANSITION = 0.5;

function links(snapshot: Snapshot, id: string, overrides?: Record<string, Override>): string[] {
	const node = snapshot.nodes.get(id);
	if (!node) return [];
	if (node.tag === "instance") return node.component ? links(snapshot, node.component, node.overrides) : [];
	const link = overrides?.[id]?.attrs?.["data-link"] ?? node.attrs["data-link"];
	return [...(typeof link === "string" ? [link] : []), ...node.children.flatMap((child) => links(snapshot, child, overrides))];
}

function flowOf(snapshot: Snapshot, roots: string[]) {
	if (roots.length > 1)
		return roots.toSorted((a, b) => {
			const [first, second] = [snapshot.nodes.get(a)?.frame, snapshot.nodes.get(b)?.frame];
			return (first?.y ?? 0) - (second?.y ?? 0) || (first?.x ?? 0) - (second?.x ?? 0);
		});
	const flow = [...roots];
	const pending = [...roots];
	while (pending.length > 0 && flow.length < 20) {
		const next = links(snapshot, pending[pending.length - 1]).find((id) => snapshot.roots.includes(id) && !flow.includes(id));
		if (!next) {
			pending.pop();
			continue;
		}
		flow.push(next);
		pending.push(next);
	}
	return flow;
}

async function render(flow: string[], options: Options, onProgress: (done: number, total: number) => void) {
	const { snapshot } = useStore.getState();
	const portrait = options.mobile || flow.every((id) => (snapshot.nodes.get(id)?.frame?.width ?? 0) < 600);
	const [width, height] = portrait ? [(options.size * 9) / 16, options.size].map(Math.round) : [Math.round((options.size * 16) / 9), options.size];
	const fps = options.format === "gif" ? 15 : 30;
	const images: HTMLImageElement[] = [];
	for (const id of flow) {
		const node = snapshot.nodes.get(id);
		const mobile = options.mobile && isResponsive(node);
		const frameWidth = mobile ? 390 : (node?.frame?.width ?? width);
		const data = await capture(id, "jpeg", width / frameWidth, mobile);
		const image = new Image();
		image.src = `data:image/jpeg;base64,${data}`;
		await image.decode();
		images.push(image);
	}
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext("2d", { willReadFrequently: options.format === "gif" });
	if (!context) throw new Error("Canvas is not available");
	const scrolls = images.map((image) => Math.max(0, image.naturalHeight - height));
	const durations = scrolls.map((scroll) => (scroll > 0 ? 1.6 + Math.min(10, Math.max(2, scroll / 500)) : options.seconds));
	const offset = (index: number, time: number) => {
		if (scrolls[index] === 0) return 0;
		const progress = Math.min(1, Math.max(0, (time - 0.8) / (durations[index] - 1.6)));
		return scrolls[index] * (progress < 0.5 ? 2 * progress * progress : 1 - (-2 * progress + 2) ** 2 / 2);
	};
	const draw = (index: number, time: number, x = 0) => {
		const image = images[index];
		const top = image.naturalHeight < height ? (height - image.naturalHeight) / 2 : -offset(index, time);
		context.drawImage(image, x, top);
	};
	const steps: { index: number; time: number; blend: number }[] = [];
	for (const [index, duration] of durations.entries()) {
		for (let frame = 0; frame < Math.round(duration * fps); frame++) steps.push({ index, time: frame / fps, blend: 0 });
		if (index < durations.length - 1 && options.transition !== "none")
			for (let frame = 1; frame <= Math.round(TRANSITION * fps); frame++)
				steps.push({ index, time: duration, blend: frame / Math.round(TRANSITION * fps) });
	}
	const paint = ({ index, time, blend }: (typeof steps)[number]) => {
		context.fillStyle = "#000";
		context.fillRect(0, 0, width, height);
		if (blend === 0) return draw(index, time);
		const eased = blend < 0.5 ? 2 * blend * blend : 1 - (-2 * blend + 2) ** 2 / 2;
		if (options.transition === "slide") {
			draw(index, time, -eased * width);
			return draw(index + 1, 0, (1 - eased) * width);
		}
		draw(index, time);
		context.globalAlpha = eased;
		draw(index + 1, 0);
		context.globalAlpha = 1;
	};

	if (options.format === "gif") {
		const { GIFEncoder, applyPalette, quantize } = await import("gifenc");
		const gif = GIFEncoder();
		for (const [position, step] of steps.entries()) {
			paint(step);
			const { data } = context.getImageData(0, 0, width, height);
			const palette = quantize(data, 256);
			gif.writeFrame(applyPalette(data, palette), width, height, { palette, delay: 1000 / fps });
			if (position % 5 === 0) {
				onProgress(position, steps.length);
				await new Promise((resolve) => setTimeout(resolve));
			}
		}
		gif.finish();
		return gif.bytes();
	}
	const { BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH } = await import("mediabunny");
	const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
	const source = new CanvasSource(canvas, { codec: "avc", quality: QUALITY_HIGH });
	output.addVideoTrack(source, { frameRate: fps });
	await output.start();
	for (const [position, step] of steps.entries()) {
		paint(step);
		await source.add(position / fps, 1 / fps);
		if (position % 15 === 0) onProgress(position, steps.length);
	}
	await output.finalize();
	if (!output.target.buffer) throw new Error("The encoder returned no video");
	return new Uint8Array(output.target.buffer);
}

async function exportVideo(flow: string[], options: Options) {
	const { project, snapshot } = useStore.getState();
	if (!project) return;
	const name = snapshot.nodes.get(flow[0])?.name || project.name;
	const path = await save({ defaultPath: `${name}.${options.format}`, filters: [{ name: options.format.toUpperCase(), extensions: [options.format] }] });
	if (!path) return;
	const progress = toast.add({
		title: flow.length === 1 ? t("Capturing 1 screen…") : t("Capturing {count} screens…", { count: flow.length }),
		type: "loading",
		timeout: 0,
	});
	try {
		const bytes = await render(flow, options, (done, total) =>
			toast.update(progress, { title: t("Encoding {percent}%…", { percent: Math.round((done / total) * 100) }) }),
		);
		let binary = "";
		for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
		await api.writeExport(path, btoa(binary));
		toast.update(progress, { title: t("Exported {name}", { name: path.split("/").pop() ?? "" }), type: "success", timeout: 5000 });
	} catch (error) {
		toast.update(progress, { title: t("Could not export the video"), description: errorMessage(error), type: "error", timeout: 8000 });
	}
}

export function VideoDialog({ roots, onClose }: { roots: string[] | null; onClose: () => void }) {
	const shown = useRetained(roots);
	const snapshot = useStore((state) => state.snapshot);
	const [options, setOptions] = useState<Options>({ format: "mp4", size: 1080, mobile: false, seconds: 2.5, transition: "fade" });
	const [mp4, setMp4] = useState(true);
	const flow = shown ? flowOf(snapshot, shown) : [];
	const responsive = flow.some((id) => isResponsive(snapshot.nodes.get(id)));
	const format = mp4 ? options.format : "gif";

	useEffect(() => {
		import("mediabunny")
			.then(({ canEncodeVideo }) => canEncodeVideo("avc", { width: 1920, height: 1080 }))
			.then(setMp4)
			.catch(() => setMp4(false));
	}, []);

	return (
		<Dialog open={roots !== null} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>{t("Export video")}</DialogTitle>
					<DialogDescription>
						{flow.length === 1
							? t("One screen. Link screens with Link to, or select several, to export a flow.")
							: t("{count} screens: {names}", { count: flow.length, names: flow.map((id) => snapshot.nodes.get(id)?.name || id).join(" → ") })}
					</DialogDescription>
				</DialogHeader>
				<Field>
					<FieldLabel>{t("Format")}</FieldLabel>
					<ToggleGroup
						value={[format]}
						onValueChange={(value) =>
							value[0] && setOptions({ ...options, format: value[0] as Options["format"], size: value[0] === "gif" ? 720 : 1080 })
						}
						variant="outline"
						size="sm"
					>
						<ToggleGroupItem value="mp4" disabled={!mp4}>
							MP4
						</ToggleGroupItem>
						<ToggleGroupItem value="gif">GIF</ToggleGroupItem>
					</ToggleGroup>
				</Field>
				<Field>
					<FieldLabel>{t("Size")}</FieldLabel>
					<ToggleGroup
						value={[String(options.size)]}
						onValueChange={(value) => value[0] && setOptions({ ...options, size: Number(value[0]) as Options["size"] })}
						variant="outline"
						size="sm"
					>
						<ToggleGroupItem value="1080">1080p</ToggleGroupItem>
						<ToggleGroupItem value="720">720p</ToggleGroupItem>
					</ToggleGroup>
				</Field>
				<Field>
					<FieldLabel>{t("Transition")}</FieldLabel>
					<ToggleGroup
						value={[options.transition]}
						onValueChange={(value) => value[0] && setOptions({ ...options, transition: value[0] as Options["transition"] })}
						variant="outline"
						size="sm"
					>
						<ToggleGroupItem value="fade">{t("Fade")}</ToggleGroupItem>
						<ToggleGroupItem value="slide">{t("Slide")}</ToggleGroupItem>
						<ToggleGroupItem value="none">{t("None")}</ToggleGroupItem>
					</ToggleGroup>
				</Field>
				<Field>
					<FieldLabel>{t("Seconds per screen")}</FieldLabel>
					<ToggleGroup
						value={[String(options.seconds)]}
						onValueChange={(value) => value[0] && setOptions({ ...options, seconds: Number(value[0]) })}
						variant="outline"
						size="sm"
					>
						{[1.5, 2.5, 4].map((seconds) => (
							<ToggleGroupItem key={seconds} value={String(seconds)}>
								{t("{seconds} s", { seconds })}
							</ToggleGroupItem>
						))}
					</ToggleGroup>
				</Field>
				{responsive && (
					<Field orientation="horizontal" className="justify-between">
						<FieldLabel htmlFor="video-mobile">{t("Mobile view")}</FieldLabel>
						<Switch id="video-mobile" checked={options.mobile} onCheckedChange={(mobile) => setOptions({ ...options, mobile })} />
					</Field>
				)}
				<p className="text-xs text-muted-foreground">{t("Pages taller than the video scroll from top to bottom.")}</p>
				<DialogFooter>
					<Button variant="outline" onClick={onClose}>
						{t("Cancel")}
					</Button>
					<Button
						disabled={flow.length === 0}
						onClick={() => {
							exportVideo(flow, { ...options, format });
							onClose();
						}}
					>
						{t("Export")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
