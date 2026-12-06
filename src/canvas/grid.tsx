import { memo } from "react";
import { create } from "zustand";
import { pageOf, useStore } from "@/lib/store";

type Layout = { columns: number; gutter: number; margin: number; max?: number };

const layouts: { slide: Layout; desktop: Layout; tablet: Layout; mobile: Layout } = {
	slide: { columns: 12, gutter: 32, margin: 96 },
	desktop: { columns: 12, gutter: 24, margin: 80, max: 1280 },
	tablet: { columns: 8, gutter: 24, margin: 32 },
	mobile: { columns: 4, gutter: 16, margin: 16 },
};

const useGrids = create<{ shown: Record<string, string[]> }>(() => ({ shown: {} }));

function shownIn(projectId: string) {
	const cached = useGrids.getState().shown[projectId];
	if (cached) return cached;
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(`grid:${projectId}`) ?? "[]");
		return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
	} catch {
		return [];
	}
}

export function gridShown(ids: string[]) {
	const projectId = useStore.getState().project?.id;
	if (!projectId || ids.length === 0) return false;
	const shown = shownIn(projectId);
	return ids.every((id) => shown.includes(id));
}

export function toggleLayoutGrid(ids?: string[]) {
	const { project, snapshot, selection, page } = useStore.getState();
	const picked = selection.filter((id) => snapshot.roots.includes(id));
	const active = snapshot.pages.some((item) => item.id === page) ? page : snapshot.pages[0].id;
	const targets = ids ?? (picked.length > 0 ? picked : snapshot.roots.filter((id) => pageOf(snapshot, id) === active));
	if (!project || targets.length === 0) return;
	const projectId = project.id;
	const shown = shownIn(projectId);
	const next = gridShown(targets) ? shown.filter((id) => !targets.includes(id)) : [...new Set([...shown, ...targets])];
	useGrids.setState((state) => ({ shown: { ...state.shown, [projectId]: next } }));
	try {
		localStorage.setItem(`grid:${projectId}`, JSON.stringify(next));
	} catch {}
}

export const LayoutGrid = memo(function LayoutGrid({ id, kind, width }: { id: string; kind?: string; width: number }) {
	const projectId = useStore((state) => state.project?.id ?? "");
	const visible = useGrids((state) => (state.shown[projectId] ?? shownIn(projectId)).includes(id));
	if (!visible) return null;
	let layout = layouts.mobile;
	if (kind === "slide") layout = layouts.slide;
	else if (width >= 1024) layout = layouts.desktop;
	else if (width >= 600) layout = layouts.tablet;
	return (
		<div className="pointer-events-none absolute inset-0 flex justify-center" style={{ paddingInline: layout.margin }}>
			<div className="flex size-full" style={{ gap: layout.gutter, maxWidth: layout.max }}>
				{Array.from({ length: layout.columns }, (_, index) => (
					<div key={index} className="flex-1 bg-grid-column" />
				))}
			</div>
		</div>
	);
});
