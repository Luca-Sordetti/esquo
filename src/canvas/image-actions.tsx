import { convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect } from "react";
import { create } from "zustand";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { useRetained } from "@/hooks/use-retained";
import { api, errorMessage, type ImageAction } from "@/lib/api";
import { t } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { toNode } from "@/canvas/svg-html";

const ASPECTS = {
	"1:1": "aspect-square",
	"4:3": "aspect-[4/3]",
	"3:2": "aspect-[3/2]",
	"16:9": "aspect-video",
	"9:16": "aspect-[9/16]",
	"2:3": "aspect-[2/3]",
} as const;

export type ImageAspect = keyof typeof ASPECTS;
export const IMAGE_ASPECTS = Object.keys(ASPECTS) as ImageAspect[];

type ImageTarget = { id: string; instance: string | null; source: string };

const useVariations = create<{ target: ImageTarget | null; paths: string[]; failed: string[] }>(() => ({ target: null, paths: [], failed: [] }));

export function imageTarget(): ImageTarget | null {
	const { snapshot, selected, part, selection } = useStore.getState();
	if (selection.length !== 1 || !selected) return null;
	const node = snapshot.nodes.get(part ?? selected);
	if (!node) return null;
	const patch = part ? snapshot.nodes.get(selected)?.overrides?.[part] : undefined;
	const className = patch?.class ?? node.class;
	const source = node.tag === "img" ? String(patch?.attrs?.src ?? node.attrs.src ?? "") : (/url\(['"]?(assets\/[^'")]+)/.exec(className)?.[1] ?? "");
	if (!source.startsWith("assets/")) return null;
	return { id: node.id, instance: part ? selected : null, source };
}

async function replaceImage(target: ImageTarget, path: string, aspect?: ImageAspect) {
	const { project, snapshot } = useStore.getState();
	const node = snapshot.nodes.get(target.id);
	const instance = target.instance ? snapshot.nodes.get(target.instance) : undefined;
	if (!project || !node || (target.instance && !instance)) return;
	const overrides = instance?.overrides ?? {};
	const patch = instance ? overrides[target.id] : undefined;
	const current = patch?.class ?? node.class;
	const className = current
		.split(/\s+/)
		.map((token) => (aspect && token.startsWith("aspect-") ? ASPECTS[aspect] : token.replaceAll(target.source, path)))
		.join(" ");
	const changes = {
		...(className !== current && { class: className }),
		...(node.tag === "img" && { attrs: { ...patch?.attrs, src: path } }),
	};
	const op = instance
		? { op: "update" as const, id: instance.id, overrides: { ...overrides, [target.id]: { ...patch, ...changes } } }
		: { op: "update" as const, id: node.id, ...changes };
	const report = await api.applyOps(project.id, [op]).catch((error) => ({ applied: [], failed: [{ index: 0, error: errorMessage(error) }] }));
	for (const failed of report.failed) toast.add({ title: t("Could not replace the image"), description: failed.error, type: "error" });
}

export async function editImage(action: ImageAction, aspect?: ImageAspect) {
	const { project } = useStore.getState();
	const target = imageTarget();
	if (!project || !target) return;
	try {
		let ratio: string = aspect ?? "1:1";
		if (!aspect) {
			const image = new Image();
			image.src = convertFileSrc(`${project.path}/${target.source}`);
			await image.decode();
			ratio = `${image.naturalWidth}:${image.naturalHeight}`;
		}
		const paths = await api.editImage(project.id, target.source, action, ratio);
		if (action === "variations") {
			useVariations.setState({ target, paths, failed: [] });
			return;
		}
		await replaceImage(target, paths[0], aspect);
		toast.add({
			title: action === "extend" ? t("Extending to {aspect}", { aspect: aspect ?? "" }) : t("Removing the background"),
			description: t("The image updates in about a minute."),
		});
	} catch (error) {
		toast.add({ title: t("Could not edit the image"), description: errorMessage(error), type: "error" });
	}
}

export async function vectorizeImage() {
	const { project, snapshot } = useStore.getState();
	const target = imageTarget();
	const node = target && snapshot.nodes.get(target.id);
	if (!project || !target || !node) return;
	const parent = node.parent ? snapshot.nodes.get(node.parent) : undefined;
	if (target.instance || node.tag !== "img" || !parent)
		return toast.add({ title: t("Could not vectorize"), description: t("Vectorize works on image layers outside components."), type: "error" });
	const progress = toast.add({ title: t("Vectorizing the image…"), type: "loading", timeout: 0 });
	try {
		const svg = await api.vectorizeImage(project.id, target.source);
		const vector = toNode(new DOMParser().parseFromString(svg, "image/svg+xml").documentElement);
		if (!vector) throw new Error(t("The traced SVG could not be read."));
		const cover = /(^|\s)object-cover(\s|$)/.test(node.class);
		const report = await api.applyOps(project.id, [
			{ op: "delete", id: node.id },
			{
				op: "insert",
				parent: parent.id,
				index: parent.children.indexOf(node.id),
				node: {
					...vector,
					id: node.id,
					class: node.class,
					attrs: { ...vector.attrs, preserveAspectRatio: cover ? "xMidYMid slice" : "xMidYMid meet" },
				},
			},
		]);
		if (report.failed.length > 0) throw new Error(report.failed[0].error);
		toast.update(progress, { title: t("Image vectorized"), type: "success", timeout: 4000 });
	} catch (error) {
		toast.update(progress, { title: t("Could not vectorize"), description: errorMessage(error), type: "error", timeout: 6000 });
	}
}

export function ImageVariationsDialog() {
	const state = useVariations();
	const shown = useRetained(state.target ? state : null);
	const project = useStore((store) => store.project);
	const versions = useStore((store) => store.assetVersions);

	useEffect(() => {
		const stop = listen<{ path: string; error: string | null }>("asset-ready", ({ payload }) => {
			if (payload.error && useVariations.getState().paths.includes(payload.path))
				useVariations.setState((current) => ({ failed: [...current.failed, payload.path] }));
		});
		return () => {
			stop.then((unlisten) => unlisten());
		};
	}, []);

	const close = () => useVariations.setState({ target: null });
	const url = (path: string) => convertFileSrc(`${project?.path}/${path}`) + (versions[path] ? `?v=${versions[path]}` : "");

	return (
		<Dialog open={state.target !== null} onOpenChange={(open) => !open && close()}>
			<DialogContent className="sm:max-w-xl">
				<DialogHeader>
					<DialogTitle>{t("Variations")}</DialogTitle>
					<DialogDescription>{t("Pick one to replace the image. They take about a minute to render; closing keeps the original.")}</DialogDescription>
				</DialogHeader>
				{shown && (
					<div className="grid grid-cols-2 gap-3">
						{[shown.target?.source ?? "", ...shown.paths].map((path, index) => {
							const failed = shown.failed.includes(path);
							const ready = index === 0 || (versions[path] !== undefined && !failed);
							return (
								<button
									key={path}
									type="button"
									disabled={!ready}
									onClick={() => {
										if (index > 0 && shown.target) replaceImage(shown.target, path);
										close();
									}}
									className="group relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-muted ring-1 ring-border transition-shadow duration-150 ease-out enabled:hover:ring-2 enabled:hover:ring-primary"
								>
									{ready && <img src={url(path)} alt="" className="size-full object-contain" />}
									{!ready && !failed && <Spinner className="text-muted-foreground" />}
									{failed && <span className="px-4 text-xs text-muted-foreground">{t("Could not generate this variation")}</span>}
									<span className="absolute top-2 left-2 rounded-md bg-background/90 px-1.5 py-0.5 text-xs font-medium text-foreground">
										{index === 0 ? t("Original") : t("Variation {index}", { index })}
									</span>
								</button>
							);
						})}
					</div>
				)}
			</DialogContent>
		</Dialog>
	);
}
