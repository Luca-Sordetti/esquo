import { Node } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { FileTextIcon } from "@/components/icons";
import { BookmarkIcon, BookOpenIcon, FrameIcon, PlayIcon, XIcon } from "@/components/icons";
import { useEffect } from "react";
import type { Chip } from "@/agent/chat";
import { create } from "zustand";
import { Button } from "@/components/ui/button";
import { useRetained } from "@/hooks/use-retained";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Truncated } from "@/components/truncated";
import { t } from "@/lib/i18n";

const imageTypes = ["png", "jpg", "jpeg", "gif", "webp"];
const videoTypes = ["mp4", "mov", "m4v", "webm"];

function LayerChip({ id, name }: { id: string; name: string }) {
	const exists = useStore((state) => state.snapshot.nodes.has(id));
	return (
		<span
			role={exists ? "button" : undefined}
			onClick={exists ? () => useStore.getState().revealNode(id) : undefined}
			className={cn(
				"mx-0.5 inline-flex h-5 max-w-[min(14rem,100%)] items-center gap-1 rounded-full bg-bubble px-2 align-middle text-xs font-medium text-foreground select-none [&>svg]:text-primary",
				exists && "cursor-pointer transition-colors duration-150 ease-out hover:bg-primary/15",
			)}
		>
			<FrameIcon className="size-3 shrink-0" />
			<Truncated text={name} />
		</span>
	);
}

export function ChipView({ chip }: { chip: Chip }) {
	if (!["file", "node", "reference", "skill"].includes(chip?.kind) || typeof chip.name !== "string") return null;
	if (chip.kind === "skill") {
		return (
			<span className="mx-0.5 inline-flex h-5 max-w-[min(14rem,100%)] items-center gap-1 rounded-md bg-primary/10 px-1.5 align-middle text-xs font-medium text-primary select-none">
				<BookOpenIcon className="size-3 shrink-0" />
				<Truncated text={`/${chip.name}`} />
			</span>
		);
	}
	if (chip.kind === "node") return <LayerChip id={chip.id} name={chip.name} />;
	let preview: string | null = null;
	let video = false;
	let className = "mx-0.5 inline-flex h-5 max-w-[min(18rem,100%)] items-center gap-1.5 rounded-md bg-muted px-1 align-middle text-xs select-none";
	let content: React.ReactNode;
	if (chip.kind === "reference") {
		preview = chip.image && convertFileSrc(chip.image);
		className =
			"mx-0.5 inline-flex h-5 max-w-[min(14rem,100%)] items-center gap-1 rounded-md bg-violet-500/10 px-1 align-middle text-xs font-medium text-violet-600 select-none dark:text-violet-400";
		content = (
			<>
				{preview ? <img src={preview} alt="" className="size-3.5 shrink-0 rounded-sm object-cover" /> : <BookmarkIcon className="size-3 shrink-0" />}
				<Truncated text={chip.name} />
			</>
		);
	} else {
		const size = chip.size >= 1048576 ? `${(chip.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(chip.size / 1024))} KB`;
		const extension = chip.path.split(".").pop()?.toLowerCase() ?? "";
		video = videoTypes.includes(extension);
		if (video || imageTypes.includes(extension)) preview = convertFileSrc(chip.path);
		let icon = <FileTextIcon className="size-3 shrink-0 text-muted-foreground" />;
		if (video) icon = <PlayIcon className="size-3 shrink-0 text-muted-foreground" />;
		else if (preview) icon = <img src={preview} alt="" className="size-3.5 shrink-0 rounded-sm object-cover" />;
		content = (
			<>
				{icon}
				<Truncated text={chip.name} className="text-sky-600 dark:text-sky-400" />
				<span className="shrink-0 text-muted-foreground">{size}</span>
			</>
		);
	}
	if (!preview) return <span className={className}>{content}</span>;
	const image = { src: preview, name: chip.name, video };
	return (
		<button
			type="button"
			className={cn(className, "cursor-zoom-in transition-opacity hover:opacity-80")}
			onMouseDown={(event) => event.preventDefault()}
			onClick={(event) => {
				event.stopPropagation();
				usePreview.setState({ image });
			}}
		>
			{content}
		</button>
	);
}

const usePreview = create<{ image: { src: string; name: string; video: boolean } | null }>(() => ({ image: null }));

export function ImagePreview() {
	const image = usePreview((state) => state.image);
	const shown = useRetained(image);
	const open = image !== null;

	useEffect(() => {
		if (!open) return;
		const close = (event: KeyboardEvent) => event.key === "Escape" && usePreview.setState({ image: null });
		window.addEventListener("keydown", close);
		return () => window.removeEventListener("keydown", close);
	}, [open]);

	return (
		<div
			role="dialog"
			aria-modal="true"
			aria-hidden={!open}
			aria-label={shown?.name}
			onClick={() => usePreview.setState({ image: null })}
			className={cn(
				"fixed inset-0 z-50 flex items-center justify-center bg-black/60 transition-opacity duration-200 ease-out",
				open ? "opacity-100" : "pointer-events-none opacity-0",
			)}
		>
			{shown && (
				<div
					onClick={(event) => event.stopPropagation()}
					className="grid h-[min(56rem,calc(100dvh-4rem))] w-[min(64rem,calc(100vw-4rem))] grid-rows-[auto_minmax(0,1fr)] gap-3 rounded-xl bg-popover p-3 text-sm ring-1 ring-foreground/10"
				>
					<div className="flex items-center gap-2">
						<span className="min-w-0 flex-1 truncate font-medium">{shown.name}</span>
						<Button variant="ghost" size="icon-sm" aria-label={t("Close")} onClick={() => usePreview.setState({ image: null })}>
							<XIcon />
						</Button>
					</div>
					{shown.video ? (
						open && <video src={shown.src} controls autoPlay className="size-full min-h-0 rounded-lg bg-black object-contain" />
					) : (
						<img src={shown.src} alt={shown.name} className="size-full min-h-0 rounded-lg object-contain" />
					)}
				</div>
			)}
		</div>
	);
}

export const ChipNode = Node.create({
	name: "chip",
	group: "inline",
	inline: true,
	atom: true,
	selectable: true,
	addAttributes() {
		return {
			chip: {
				default: null,
				parseHTML: (element) => JSON.parse(element.getAttribute("data-chip") ?? "null"),
				renderHTML: (attributes) => ({ "data-chip": JSON.stringify(attributes.chip) }),
			},
			auto: { default: false, parseHTML: () => false, renderHTML: () => ({}) },
		};
	},
	parseHTML() {
		return [
			{
				tag: "span[data-chip]",
				getAttrs: (element) => {
					try {
						const chip = JSON.parse(element.getAttribute("data-chip") ?? "null");
						return typeof chip?.kind === "string" ? null : false;
					} catch {
						return false;
					}
				},
			},
		];
	},
	renderHTML({ node, HTMLAttributes }) {
		return ["span", HTMLAttributes, (node.attrs.chip as Chip | null)?.name ?? ""];
	},
	renderText({ node }) {
		return (node.attrs.chip as Chip | null)?.name ?? "";
	},
	addNodeView() {
		return ReactNodeViewRenderer(({ node }) => (
			<NodeViewWrapper as="span">
				<ChipView chip={node.attrs.chip as Chip} />
			</NodeViewWrapper>
		));
	},
});
