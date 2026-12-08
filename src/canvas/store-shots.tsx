import { open } from "@tauri-apps/plugin-dialog";
import { useState } from "react";
import { send } from "@/agent/chat";
import { capture, isResponsive, MOBILE_HEIGHT, MOBILE_WIDTH } from "@/canvas/frame";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useRetained } from "@/hooks/use-retained";
import { api, errorMessage } from "@/lib/api";
import { t } from "@/lib/i18n";
import { type Snapshot, useStore } from "@/lib/store";

const PLATFORMS = {
	ios: { label: "App Store", size: "iPhone 6.9″, 1320×2868", width: 1320, height: 2868 },
	android: { label: "Google Play", size: "Phone, 1080×1920", width: 1080, height: 1920 },
} as const;

type Platform = keyof typeof PLATFORMS;

const rr = (x: number, y: number, width: number, height: number, r: number) =>
	`M${x + r} ${y}H${x + width - r}A${r} ${r} 0 0 1 ${x + width} ${y + r}V${y + height - r}A${r} ${r} 0 0 1 ${x + width - r} ${y + height}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + height - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;

const DEVICES: Record<Platform, { name: string; svg: string }> = {
	ios: {
		name: "iphone",
		svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 434 900"><defs><linearGradient id="t" x1="0" x2="1"><stop offset="0" stop-color="#8e8d8a"/><stop offset=".04" stop-color="#d9d7d2"/><stop offset=".5" stop-color="#b9b7b2"/><stop offset=".96" stop-color="#d9d7d2"/><stop offset="1" stop-color="#8e8d8a"/></linearGradient><linearGradient id="b" x1="0" x2="1"><stop offset="0" stop-color="#6f6e6b"/><stop offset=".5" stop-color="#c8c6c1"/><stop offset="1" stop-color="#6f6e6b"/></linearGradient><mask id="m"><rect width="434" height="900" fill="#fff"/><path d="${rr(16, 13, 402, 874, 55)}"/></mask></defs><g fill="url(#b)"><rect x="0" y="170" width="5" height="34" rx="2"/><rect x="0" y="235" width="5" height="64" rx="2"/><rect x="0" y="315" width="5" height="64" rx="2"/><rect x="429" y="260" width="5" height="100" rx="2"/></g><g mask="url(#m)"><path d="${rr(3, 0, 428, 900, 68)}" fill="url(#t)"/><path d="${rr(4.5, 1.5, 425, 897, 66.5)}" fill="none" stroke="#fff" stroke-opacity=".35"/><path d="${rr(6.5, 3.5, 421, 893, 64.5)}" fill="#050505"/><path d="${rr(15, 12, 404, 876, 56)}" fill="none" stroke="#1c1c1e" stroke-width="2"/></g><rect x="154" y="24" width="126" height="37" rx="18.5" fill="#000"/><circle cx="262" cy="42.5" r="7" fill="#0b0d14"/><circle cx="262" cy="42.5" r="3" fill="#141a2b"/></svg>`,
	},
	android: {
		name: "pixel",
		svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 439 948"><defs><linearGradient id="a" x1="0" x2="1"><stop offset="0" stop-color="#1d1d20"/><stop offset=".03" stop-color="#4a4a4e"/><stop offset=".5" stop-color="#36363a"/><stop offset=".97" stop-color="#4a4a4e"/><stop offset="1" stop-color="#1d1d20"/></linearGradient><mask id="m"><rect width="439" height="948" fill="#fff"/><path d="${rr(12, 12, 412, 924, 40)}"/></mask></defs><g fill="#3a3a3e"><rect x="433" y="230" width="6" height="70" rx="2"/><rect x="433" y="330" width="6" height="110" rx="2"/></g><g mask="url(#m)"><path d="${rr(0, 0, 436, 948, 52)}" fill="url(#a)"/><path d="${rr(1.5, 1.5, 433, 945, 50.5)}" fill="none" stroke="#fff" stroke-opacity=".18"/><path d="${rr(3, 3, 430, 942, 49)}" fill="#060606"/></g><circle cx="218" cy="32" r="11" fill="#000"/><circle cx="218" cy="32" r="11" fill="none" stroke="#1f1f22" stroke-width="1.5"/><circle cx="218" cy="32" r="4" fill="#10131c"/></svg>`,
	},
};

async function shoot(id: string) {
	const { project, snapshot } = useStore.getState();
	const node = snapshot.nodes.get(id);
	if (!project || !node?.frame) return;
	const mobile = isResponsive(node);
	const width = mobile ? MOBILE_WIDTH : node.frame.width;
	const height = mobile ? MOBILE_HEIGHT : node.frame.height;
	const image = new Image();
	image.src = `data:image/png;base64,${await capture(id, "png", 3, mobile)}`;
	await image.decode();
	const canvas = document.createElement("canvas");
	canvas.width = width * 3;
	canvas.height = height * 3;
	canvas.getContext("2d")?.drawImage(image, 0, 0);
	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
	if (!blob) throw new Error("Could not encode the screenshot");
	const path = await api.pasteAsset(project.id, blob, "png", id);
	useStore.setState((state) => ({ assetVersions: { ...state.assetVersions, [path]: Date.now() } }));
	return path;
}

export function storeShots(snapshot: Snapshot) {
	const sources = new Set<string>();
	for (const node of snapshot.nodes.values()) {
		const src = node.attrs.src;
		if (typeof src === "string" && src.startsWith("assets/store/")) sources.add(src.slice(13).replace(/\.png$/, ""));
	}
	const page = snapshot.pages.find((item) => item.name.trim().toLowerCase() === "store")?.id;
	const frames = snapshot.roots.filter((id) => {
		const node = snapshot.nodes.get(id);
		return (
			node?.page === page && Object.values(PLATFORMS).some((platform) => node?.frame?.width === platform.width && node.frame.height === platform.height)
		);
	});
	return { sources: [...sources].filter((id) => snapshot.nodes.has(id)), frames };
}

export async function refreshStoreShots() {
	const { sources } = storeShots(useStore.getState().snapshot);
	const progress = toast.add({
		title: sources.length === 1 ? t("Refreshing 1 screenshot…") : t("Refreshing {count} screenshots…", { count: sources.length }),
		type: "loading",
		timeout: 0,
	});
	try {
		for (const id of sources) await shoot(id);
		toast.update(progress, { title: t("Screenshots refreshed"), type: "success", timeout: 4000 });
	} catch (error) {
		toast.update(progress, { title: t("Could not refresh the screenshots"), description: errorMessage(error), type: "error", timeout: 8000 });
	}
}

export async function exportStoreShots() {
	const { snapshot } = useStore.getState();
	const { frames } = storeShots(snapshot);
	const folder = await open({ directory: true, title: t("Export store screenshots to") });
	if (typeof folder !== "string") return;
	const progress = toast.add({ title: t("Exporting {count} screenshots…", { count: frames.length }), type: "loading", timeout: 0 });
	try {
		const ordered = frames.toSorted((a, b) => {
			const [first, second] = [snapshot.nodes.get(a)?.frame, snapshot.nodes.get(b)?.frame];
			return (first?.y ?? 0) - (second?.y ?? 0) || (first?.x ?? 0) - (second?.x ?? 0);
		});
		const counts: Record<string, number> = {};
		for (const id of ordered) {
			const frame = snapshot.nodes.get(id)?.frame;
			const platform = Object.values(PLATFORMS).find((item) => item.width === frame?.width && item.height === frame.height);
			if (!platform) continue;
			counts[platform.label] = (counts[platform.label] ?? 0) + 1;
			await api.writeExport(`${folder}/${platform.label}/${String(counts[platform.label]).padStart(2, "0")}.png`, await capture(id, "png", 1));
		}
		toast.update(progress, { title: t("Exported {count} screenshots", { count: ordered.length }), description: folder, type: "success", timeout: 5000 });
	} catch (error) {
		toast.update(progress, { title: t("Could not export the screenshots"), description: errorMessage(error), type: "error", timeout: 8000 });
	}
}

export function StoreDialog({ roots, onClose }: { roots: string[] | null; onClose: () => void }) {
	const shown = useRetained(roots);
	const [platforms, setPlatforms] = useState<Platform[]>(["ios", "android"]);
	const [style, setStyle] = useState("");
	async function create() {
		const { project, snapshot } = useStore.getState();
		const screens = shown ?? [];
		if (!project || screens.length === 0 || platforms.length === 0) return;
		const note = style.trim();
		const targets = platforms;
		onClose();
		const progress = toast.add({
			title: screens.length === 1 ? t("Capturing 1 screen…") : t("Capturing {count} screens…", { count: screens.length }),
			type: "loading",
			timeout: 0,
		});
		try {
			const frames: string[] = [];
			for (const platform of targets) {
				const path = await api.pasteAsset(project.id, new Blob([DEVICES[platform].svg]), "svg", DEVICES[platform].name);
				frames.push(`${PLATFORMS[platform].label} ${PLATFORMS[platform].width}x${PLATFORMS[platform].height} with ${path}`);
			}
			const shots: string[] = [];
			for (const id of screens) {
				const path = await shoot(id);
				if (path) shots.push(path);
			}
			toast.update(progress, {
				title: t("Screens captured"),
				description: t("The agent is designing the store screenshots."),
				type: "success",
				timeout: 4000,
			});
			send(
				[
					{ type: "text", text: "Read the store-screenshots skill and design App Store / Google Play screenshots for " },
					...screens.flatMap((id, index) => [
						...(index > 0 ? [{ type: "text" as const, text: ", " }] : []),
						{ type: "chip" as const, kind: "node" as const, id, name: snapshot.nodes.get(id)?.name || id },
					]),
					{
						type: "text",
						text: ` at ${frames.join(" and ")} as the device frame. Their screenshots, in that order: ${shots.join(", ")}.${note ? ` Style: ${note}` : ""}`,
					},
				],
				{ solo: true },
			);
		} catch (error) {
			toast.update(progress, { title: t("Could not capture the screens"), description: errorMessage(error), type: "error", timeout: 8000 });
		}
	}

	return (
		<Dialog open={roots !== null} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>{t("Store screenshots")}</DialogTitle>
					<DialogDescription>
						{t(
							"The agent designs a marketing frame per screen on a Store page, with a headline and the real screen in a device. Export them from Export as › Store screenshots.",
						)}
					</DialogDescription>
				</DialogHeader>
				<Field>
					<FieldLabel>{t("Stores")}</FieldLabel>
					<ToggleGroup multiple value={platforms} onValueChange={(value) => setPlatforms(value as Platform[])} variant="outline" size="sm">
						{(Object.keys(PLATFORMS) as Platform[]).map((platform) => (
							<ToggleGroupItem key={platform} value={platform}>
								{PLATFORMS[platform].label}
							</ToggleGroupItem>
						))}
					</ToggleGroup>
					<p className="text-xs text-muted-foreground">
						{platforms.map((platform) => t("{store}: {size}", { store: PLATFORMS[platform].label, size: t(PLATFORMS[platform].size) })).join(" · ")}
					</p>
				</Field>
				<Field>
					<FieldLabel htmlFor="store-style">{t("Style (optional)")}</FieldLabel>
					<Input id="store-style" placeholder={t("Bold gradient, playful")} value={style} onChange={(event) => setStyle(event.target.value)} />
				</Field>
				<DialogFooter>
					<Button variant="outline" onClick={onClose}>
						{t("Cancel")}
					</Button>
					<Button disabled={platforms.length === 0} onClick={create}>
						{t("Create")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
