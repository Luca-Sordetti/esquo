import { frameContent, localBounds } from "@/canvas/geometry";
import { listen } from "@tauri-apps/api/event";
import { memo, useEffect, useState } from "react";
import { create } from "zustand";
import { MousePointer2Icon } from "@/components/icons";
import { toast } from "@/components/ui/toast";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { pageOf, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

export type Presence = {
	name?: string;
	page?: string | null;
	x?: number | null;
	y?: number | null;
	selection?: string[];
	away?: boolean;
	view?: { x: number; y: number; width: number; height: number };
};

export type CollabStatus = "connecting" | "online" | "offline" | "removed";

export const useCollab = create<{
	status: Record<string, CollabStatus>;
	peers: Record<string, Record<string, Presence>>;
	following: string | null;
	invite: string | null;
}>(() => ({ status: {}, peers: {}, following: null, invite: null }));

const peerColors = [
	"var(--color-orange-500)",
	"var(--color-fuchsia-500)",
	"var(--color-cyan-500)",
	"var(--color-lime-500)",
	"var(--color-pink-500)",
	"var(--color-indigo-400)",
];

export function peerColor(peer: string) {
	let hash = 0;
	for (const char of peer) hash = (hash * 31 + char.charCodeAt(0)) | 0;
	return peerColors[Math.abs(hash) % peerColors.length];
}

export function openJoinLinks(urls: string[] | null) {
	const link = urls?.find((url) => url.startsWith("esquo://join/"));
	if (link) useCollab.setState({ invite: link.slice("esquo://join/".length).replace(/\/$/, "") });
}

export function listenCollab() {
	const status = listen<{ project: string; status: CollabStatus }>("collab-status", ({ payload }) => {
		useCollab.setState((state) => ({ status: { ...state.status, [payload.project]: payload.status } }));
		if (payload.status === "removed") toast.add({ title: t("Collaboration ended"), description: t("This project is now a local copy."), type: "info" });
	});
	const peers = listen<{ project: string; peers: Record<string, Presence> }>("collab-peers", ({ payload }) =>
		useCollab.setState((state) => ({ peers: { ...state.peers, [payload.project]: payload.peers } })),
	);
	const peer = listen<{ project: string; peer: string; state: Presence | null }>("collab-peer", ({ payload }) =>
		useCollab.setState((state) => {
			const current = { ...state.peers[payload.project] };
			if (payload.state) current[payload.peer] = payload.state;
			else delete current[payload.peer];
			const following = payload.state || state.following !== payload.peer ? state.following : null;
			return { peers: { ...state.peers, [payload.project]: current }, following };
		}),
	);
	return () => {
		for (const stop of [status, peers, peer]) stop.then((unlisten) => unlisten());
	};
}

export const PeerCursors = memo(function PeerCursors({ page, projectId }: { page: string; projectId: string }) {
	const peers = useCollab((state) => state.peers[projectId]);
	const snapshot = useStore((state) => state.snapshot);
	const [boxes, setBoxes] = useState<{ key: string; color: string; x: number; y: number; width: number; height: number }[]>([]);

	useEffect(() => {
		const frame = requestAnimationFrame(() => {
			const next: typeof boxes = [];
			for (const [peer, presence] of Object.entries(peers ?? {})) {
				for (const id of presence.selection ?? []) {
					let owner = id;
					while (snapshot.nodes.get(owner)?.parent && snapshot.nodes.has(snapshot.nodes.get(owner)!.parent))
						owner = snapshot.nodes.get(owner)!.parent;
					const root = owner ? snapshot.nodes.get(owner)?.frame : undefined;
					if (!root || pageOf(snapshot, owner) !== page) continue;
					const frameEl = document.querySelector<HTMLElement>(`[data-frame="${CSS.escape(owner)}"]`);
					if (id === owner) {
						next.push({
							key: `${peer}:${id}`,
							color: peerColor(peer),
							x: root.x,
							y: root.y,
							width: root.width,
							height: frameEl?.offsetHeight ?? root.height,
						});
						continue;
					}
					const element = frameContent(owner)?.querySelector(`[data-id="${CSS.escape(id)}"]`);
					const rect = element && localBounds(element);
					if (rect)
						next.push({
							key: `${peer}:${id}`,
							color: peerColor(peer),
							x: root.x + rect.left,
							y: root.y + rect.top,
							width: rect.width,
							height: rect.height,
						});
				}
			}
			setBoxes(next);
		});
		return () => cancelAnimationFrame(frame);
	}, [peers, snapshot, page]);

	return (
		<>
			{boxes.map((box) => (
				<div
					key={box.key}
					className="pointer-events-none absolute z-10 rounded-[1px]"
					style={{ left: box.x, top: box.y, width: box.width, height: box.height, boxShadow: `0 0 0 calc(2px / var(--zoom)) ${box.color}` }}
				/>
			))}
			{Object.entries(peers ?? {}).map(([peer, presence]) => {
				if (presence.page !== page || presence.x == null || presence.y == null) return null;
				const color = peerColor(peer);
				return (
					<div
						key={peer}
						className={cn(
							"pointer-events-none absolute z-10 flex origin-top-left items-start transition-[left,top,opacity] duration-100 ease-linear",
							presence.away && "opacity-50",
						)}
						style={{ left: presence.x, top: presence.y, transform: "scale(calc(1 / var(--zoom)))", color }}
					>
						<MousePointer2Icon className="size-5 fill-current stroke-black/40" />
						<span
							className="mt-4 -ml-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap text-white shadow-sm"
							style={{ background: color }}
						>
							{presence.away ? t("{name} · away", { name: presence.name ?? t("Guest") }) : (presence.name ?? t("Guest"))}
						</span>
					</div>
				);
			})}
		</>
	);
});

export function PeerAvatars({ projectId }: { projectId: string }) {
	const peers = useCollab((state) => state.peers[projectId]);
	const following = useCollab((state) => state.following);
	const entries = Object.entries(peers ?? {});
	if (entries.length === 0) return null;
	return (
		<div className="flex items-center -space-x-1.5 px-1">
			{entries.slice(0, 5).map(([peer, presence]) => {
				const name = presence.name ?? t("Guest");
				const active = following === peer;
				const label = active ? t("Stop following {name}", { name }) : t("Follow {name}", { name });
				return (
					<Tooltip key={peer}>
						<TooltipTrigger
							render={
								<button
									type="button"
									aria-label={label}
									aria-pressed={active}
									onClick={() => {
										useStore.setState({ following: null });
										useCollab.setState({ following: active ? null : peer });
									}}
									className={cn(
										"relative flex size-6 items-center justify-center rounded-full text-[11px] font-semibold text-white ring-2 ring-background transition-[transform,opacity] duration-150 ease-out hover:z-10 hover:scale-110 aria-pressed:z-10",
										presence.away && "opacity-50",
									)}
									style={{
										background: peerColor(peer),
										boxShadow: active ? `0 0 0 2px var(--background), 0 0 0 4px ${peerColor(peer)}` : undefined,
									}}
								/>
							}
						>
							{name.slice(0, 1).toUpperCase()}
						</TooltipTrigger>
						<TooltipContent>{presence.away ? t("{label} · in another tab", { label }) : label}</TooltipContent>
					</Tooltip>
				);
			})}
		</div>
	);
}
