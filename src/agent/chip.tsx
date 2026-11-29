import { mergeAttributes, Node } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { BookmarkIcon, FileTextIcon, FrameIcon } from "lucide-react";
import type { Chip } from "@/agent/chat";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { Truncated } from "@/components/truncated";

const imageTypes = ["png", "jpg", "jpeg", "gif", "webp"];

export function ChipView({ chip }: { chip: Chip }) {
	if (chip.kind === "node") {
		return (
			<span className="mx-0.5 inline-flex h-5 max-w-[min(14rem,100%)] items-center gap-1 rounded-md bg-primary/10 px-1.5 align-middle text-xs font-medium text-primary select-none">
				<FrameIcon className="size-3 shrink-0" />
				<Truncated text={chip.name} />
			</span>
		);
	}
	let preview: string | null = null;
	let className = "mx-0.5 inline-flex h-5 max-w-[min(18rem,100%)] items-center gap-1.5 rounded-md bg-muted px-1 align-middle text-xs select-none";
	let content: React.ReactNode;
	if (chip.kind === "reference") {
		preview = chip.image && convertFileSrc(chip.image);
		className =
			"mx-0.5 inline-flex h-5 max-w-[min(14rem,100%)] items-center gap-1 rounded-md bg-violet-400/10 px-1 align-middle text-xs font-medium text-violet-400 select-none";
		content = (
			<>
				{preview ? <img src={preview} alt="" className="size-3.5 shrink-0 rounded-sm object-cover" /> : <BookmarkIcon className="size-3 shrink-0" />}
				<Truncated text={chip.name} />
			</>
		);
	} else {
		const size = chip.size >= 1048576 ? `${(chip.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(chip.size / 1024))} KB`;
		if (imageTypes.includes(chip.name.split(".").pop()?.toLowerCase() ?? "")) preview = convertFileSrc(chip.path);
		content = (
			<>
				{preview ? (
					<img src={preview} alt="" className="size-3.5 shrink-0 rounded-sm object-cover" />
				) : (
					<FileTextIcon className="size-3 shrink-0 text-muted-foreground" />
				)}
				<Truncated text={chip.name} className="text-sky-400" />
				<span className="shrink-0 text-muted-foreground">{size}</span>
			</>
		);
	}
	if (!preview) return <span className={className}>{content}</span>;
	return (
		<Dialog>
			<DialogTrigger render={<button type="button" className={cn(className, "cursor-zoom-in transition-opacity hover:opacity-80")} />}>
				{content}
			</DialogTrigger>
			<DialogContent className="grid-rows-[auto_minmax(0,1fr)] gap-3 p-3 h-[min(56rem,calc(100dvh-4rem))] w-[min(64rem,calc(100vw-4rem))] max-w-none sm:max-w-none">
				<DialogTitle className="truncate pr-8 text-sm">{chip.name}</DialogTitle>
				<img src={preview} alt={chip.name} className="size-full min-h-0 rounded-lg object-contain" />
			</DialogContent>
		</Dialog>
	);
}

export const ChipNode = Node.create({
	name: "chip",
	group: "inline",
	inline: true,
	atom: true,
	selectable: true,
	addAttributes() {
		return { chip: { default: null }, auto: { default: false } };
	},
	parseHTML() {
		return [{ tag: "span[data-chip]" }];
	},
	renderHTML({ HTMLAttributes }) {
		return ["span", mergeAttributes(HTMLAttributes, { "data-chip": "" })];
	},
	addNodeView() {
		return ReactNodeViewRenderer(({ node }) => (
			<NodeViewWrapper as="span">
				<ChipView chip={node.attrs.chip as Chip} />
			</NodeViewWrapper>
		));
	},
});
