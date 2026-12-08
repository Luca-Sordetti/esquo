import { frameContent, localBounds } from "@/canvas/geometry";
import { DownloadIcon, EyeIcon, MessageSquarePlusIcon, MousePointer2Icon } from "@/components/icons";
import {
	CheckIcon,
	ChevronDownIcon,
	CopyIcon,
	FileIcon,
	LayoutGridIcon,
	LinkIcon,
	MinusIcon,
	PlayIcon,
	PlusIcon,
	ScanIcon,
	Trash2Icon,
	MousePointerClickIcon,
} from "@/components/icons";
import {
	AccessibilityIcon,
	Columns3Icon,
	CopyPlusIcon,
	FlipHorizontal2Icon,
	FlipVertical2Icon,
	HistoryIcon,
	LanguagesIcon,
	RefreshCwIcon,
	QrCodeIcon,
	RotateCwIcon,
	RulerIcon,
	SmartphoneIcon,
} from "lucide-react";
import { viewOnPhone } from "@/canvas/phone";
import { TranslateDialog } from "@/canvas/translate";
import { VideoDialog } from "@/canvas/video";
import { exportStoreShots, refreshStoreShots, StoreDialog, storeShots } from "@/canvas/store-shots";
import { AccessibilityPanel, checkAccessibility, checkConsistency } from "@/canvas/accessibility";
import { layerCommands } from "@/canvas/commands";
import { Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
	copySelection,
	copySvg,
	deleteSelection,
	designStates,
	exportCode,
	exportPdf,
	exportSelection,
	matchingLayers,
	previewScreen,
	selectMatching,
	tidyUp,
	transformable,
	transformSelection,
} from "@/canvas/actions";
import { FlowArrows } from "@/canvas/flows";
import { PeerCursors, peerColor, type Presence, useCollab } from "@/canvas/collab";
import { CompareDialog, type Comparison } from "@/canvas/compare";
import { CommentBar, CommentPins, toggleComments, useComments } from "@/canvas/comments";
import { Redlines } from "@/canvas/redlines";
import { editImage, IMAGE_ASPECTS, ImageVariationsDialog, imageTarget, vectorizeImage } from "@/canvas/image-actions";
import { ImageIcon } from "@/components/icons";
import { CanvasGeometry, measuredHeights } from "@/canvas/geometry";
import { gridShown, toggleLayoutGrid } from "@/canvas/grid";
import { CropBar, croppable, startCrop } from "@/canvas/crop";
import { photoOf, SPRITE_MAX, spriteLayer } from "@/canvas/sprites";

import { Frame, isFixed, isResponsive, type PanInput, type WheelInput, pointer } from "@/canvas/frame";
import { agentColors, isRunning } from "@/agent/chat";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { api, type Checkpoint } from "@/lib/api";
import { pageOf, useStore } from "@/lib/store";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type View = { x: number; y: number; zoom: number };

export const views = new Map<string, View>();

export const visions = {
	none: { label: t("Normal vision"), filter: undefined },
	protanopia: { label: t("Protanopia"), filter: "url(#vision-protanopia)" },
	deuteranopia: { label: t("Deuteranopia"), filter: "url(#vision-deuteranopia)" },
	tritanopia: { label: t("Tritanopia"), filter: "url(#vision-tritanopia)" },
	achromatopsia: { label: t("Achromatopsia"), filter: "grayscale(1)" },
	blurred: { label: t("Blurred vision"), filter: "blur(3px)" },
	contrast: { label: t("Low contrast"), filter: "contrast(0.5) brightness(1.15)" },
} satisfies Record<string, { label: string; filter: string | undefined }>;

export type Vision = keyof typeof visions;

export const canvasCommands: {
	current: {
		translate: (roots: string[]) => void;
		film: (roots: string[]) => void;
		market: (roots: string[]) => void;
		compare: (comparison: Comparison) => void;
		toggleFlows: () => void;
		changeVision: (vision: Vision) => void;
		openMenu: (x: number, y: number) => void;
	} | null;
} = { current: null };

const AgentCursors = memo(function AgentCursors({ page }: { page: string }) {
	const cursors = useStore((state) => state.cursors);
	const snapshot = useStore((state) => state.snapshot);
	const [points, setPoints] = useState<Record<string, { x: number; y: number }>>({});

	useEffect(() => {
		const frame = requestAnimationFrame(() => {
			const next: Record<string, { x: number; y: number }> = {};
			for (const [id, cursor] of Object.entries(cursors)) {
				const root = snapshot.nodes.get(cursor.root)?.frame;
				if (!root || pageOf(snapshot, cursor.root) !== page) continue;
				const element = frameContent(cursor.root)?.querySelector(`[data-id="${CSS.escape(cursor.node)}"]`);
				const rect = element && localBounds(element);
				next[id] = rect
					? {
							x: root.x + rect.left + Math.min(rect.width, 320) * 0.5,
							y: root.y + rect.top + Math.min(rect.height, 160) * 0.5,
						}
					: { x: root.x + 48, y: root.y + 48 };
			}
			setPoints(next);
		});
		return () => cancelAnimationFrame(frame);
	}, [cursors, snapshot, page]);

	return Object.entries(cursors).map(([id, cursor]) => {
		const point = points[id];
		if (!point) return null;
		const color = agentColors[cursor.slot % agentColors.length];
		return (
			<div
				key={id}
				className="pointer-events-none absolute z-10 flex origin-top-left items-start transition-[left,top] duration-500 ease-out"
				style={{ left: point.x, top: point.y, transform: "scale(calc(1 / var(--zoom)))" }}
			>
				<MousePointer2Icon className={cn("size-5 fill-current stroke-black/40", color.text)} />
				<span className={cn("mt-4 -ml-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap text-black shadow-sm", color.bg)}>
					{cursor.label}
				</span>
			</div>
		);
	});
});

export function Canvas() {
	const ref = useRef<HTMLDivElement>(null);
	const projectId = useStore((state) => state.project?.id ?? "");
	const restored = useRef(views.has(projectId));
	const view = useRef<View>(views.get(projectId) ?? { x: 80, y: 80, zoom: 0.5 });
	const world = useRef<HTMLDivElement>(null);

	const spriteCanvasRef = useRef<HTMLCanvasElement>(null);

	const gridRef = useRef<HTMLDivElement>(null);
	const boardsRef = useRef<HTMLDivElement>(null);
	const percent = useRef<HTMLSpanElement>(null);
	const [hideTitles, setHideTitles] = useState(view.current.zoom < 0.15);
	const settling = useRef(0);
	const interactingRef = useRef(false);
	const boardsCountRef = useRef(0);
	const canvasRect = useRef({ left: 0, top: 0, width: 0, height: 0 });
	const [mounted, setMounted] = useState<string[]>([]);
	const [active, setActive] = useState("");
	const refresh = useRef<() => void>(() => {});
	const heights = measuredHeights(projectId);
	const snapshot = useStore((state) => state.snapshot);
	const selection = useStore((state) => state.selection);
	const select = useStore((state) => state.select);
	const selectMany = useStore((state) => state.selectMany);
	const activePage = useStore((state) => state.page);
	const reveal = useStore((state) => state.reveal);
	const following = useStore((state) => state.following);
	const followed = useStore((state) => (state.following ? state.cursors[state.following] : undefined));
	const presence = useRef<{ state: Presence | null; cursor: { x: number; y: number } | null }>({ state: null, cursor: null });
	const leader = useCollab((state) => (state.following ? state.peers[projectId]?.[state.following] : undefined));
	const leaderId = useCollab((state) => state.following);
	const leaderTarget = leader ? JSON.stringify([leader.page, leader.view ?? [leader.x, leader.y]]) : null;
	const page = snapshot.pages.some((item) => item.id === activePage) ? (activePage as string) : snapshot.pages[0].id;
	const roots = useMemo(() => snapshot.roots.filter((id) => pageOf(snapshot, id) === page), [snapshot, page]);
	const rootSet = useMemo(() => new Set(roots), [roots]);
	const boards = useMemo(() => {
		const groups: { x: number; y: number; right: number; bottom: number }[] = [];
		for (const id of roots) {
			const node = snapshot.nodes.get(id);
			const frame = node?.frame;
			if (node?.kind !== "component" || !frame) continue;
			let box = {
				x: frame.x,
				y: frame.y,
				right: frame.x + frame.width,
				bottom: frame.y + Math.max(frame.height, heights.get(`${id}:d`) ?? 0, 40),
			};
			for (let index = groups.length - 1; index >= 0; index--) {
				const group = groups[index];
				if (box.x - 240 > group.right || group.x - 240 > box.right || box.y - 240 > group.bottom || group.y - 240 > box.bottom) continue;
				box = {
					x: Math.min(box.x, group.x),
					y: Math.min(box.y, group.y),
					right: Math.max(box.right, group.right),
					bottom: Math.max(box.bottom, group.bottom),
				};
				groups.splice(index, 1);
				index = groups.length;
			}
			groups.push(box);
		}
		return groups.map((group) => ({ x: group.x - 64, y: group.y - 96, width: group.right - group.x + 128, height: group.bottom - group.y + 160 }));
	}, [roots, snapshot]);
	const currentPage = snapshot.pages.find((item) => item.id === page) ?? snapshot.pages[0];
	const setPage = useStore((state) => state.setPage);
	const drag = useRef<{ x: number; y: number } | null>(null);
	const navigation = useRef(0);
	const pending = useRef<View | null>(null);
	const inputFrame = useRef(0);
	const [panning, setPanning] = useState(false);
	const [space, setSpace] = useState(false);
	const [marquee, setMarquee] = useState<{ x: number; y: number; toX: number; toY: number; additive: boolean } | null>(null);
	const [menu, setMenu] = useState({ open: false, x: 0, y: 0 });
	const [versions, setVersions] = useState<Checkpoint[] | null>(null);
	const [comparison, setComparison] = useState<Comparison | null>(null);
	const [translating, setTranslating] = useState<string[] | null>(null);
	const [filming, setFilming] = useState<string[] | null>(null);
	const [marketing, setMarketing] = useState<string[] | null>(null);
	const project = useStore((state) => state.project);
	const commenting = useComments((state) => state.active);
	const running = useStore((state) => isRunning(state.chat));
	const [flows, setFlows] = useState(() => {
		try {
			return localStorage.getItem("canvas:flows") === "true";
		} catch {
			return false;
		}
	});
	const [vision, setVision] = useState<Vision>(() => {
		try {
			const saved = localStorage.getItem("canvas:vision");
			return saved && saved in visions ? (saved as Vision) : "none";
		} catch {
			return "none";
		}
	});

	const toggleFlows = () => {
		setFlows(!flows);
		try {
			localStorage.setItem("canvas:flows", String(!flows));
		} catch {}
	};
	const changeVision = (value: Vision) => {
		setVision(value);
		try {
			localStorage.setItem("canvas:vision", value);
		} catch {}
	};

	useEffect(() => {
		canvasCommands.current = {
			translate: setTranslating,
			film: setFilming,
			market: setMarketing,
			compare: setComparison,
			toggleFlows,
			changeVision,
			openMenu: (x, y) => setMenu({ open: true, x, y }),
		};
		return () => {
			canvasCommands.current = null;
		};
	});

	useEffect(() => {
		const track = (event: PointerEvent) => {
			pointer.client = { x: event.clientX, y: event.clientY };
		};
		pointer.at = () => {
			const rect = ref.current?.getBoundingClientRect() ?? new DOMRect();
			const client = pointer.client;
			const inside = client && client.x >= rect.left && client.x <= rect.right && client.y >= rect.top && client.y <= rect.bottom;
			const x = inside ? client.x : rect.left + rect.width / 2;
			const y = inside ? client.y : rect.top + rect.height / 2;
			const { x: left, y: top, zoom } = view.current;
			return { x: (x - rect.left - left) / zoom, y: (y - rect.top - top) / zoom };
		};
		pointer.toClient = (worldX: number, worldY: number) => {
			const rect = canvasRect.current;
			const { x, y, zoom } = view.current;
			return { x: rect.left + x + worldX * zoom, y: rect.top + y + worldY * zoom };
		};
		pointer.toWorld = (clientX: number, clientY: number) => {
			const rect = canvasRect.current;
			const { x, y, zoom } = view.current;
			return { x: (clientX - rect.left - x) / zoom, y: (clientY - rect.top - y) / zoom };
		};
		window.addEventListener("pointermove", track);
		return () => {
			window.removeEventListener("pointermove", track);
			pointer.at = null;
			pointer.toClient = null;
			pointer.toWorld = null;
		};
	}, []);

	useEffect(() => {
		let last = "";
		const timer = setInterval(() => {
			if (!projectId || useCollab.getState().status[projectId] !== "online") return;
			const rect = ref.current?.getBoundingClientRect();
			const client = pointer.client;
			const inside = rect && client && client.x >= rect.left && client.x <= rect.right && client.y >= rect.top && client.y <= rect.bottom;
			const { x, y, zoom } = view.current;
			const state = {
				page,
				x: inside ? Math.round((client.x - rect.left - x) / zoom) : null,
				y: inside ? Math.round((client.y - rect.top - y) / zoom) : null,
				selection: useStore.getState().selection,
				view: rect && {
					x: Math.round(-x / zoom),
					y: Math.round(-y / zoom),
					width: Math.round(rect.width / zoom),
					height: Math.round(rect.height / zoom),
				},
			};
			if (state.x !== null && state.y !== null) presence.current.cursor = { x: state.x, y: state.y };
			presence.current.state = state;
			const key = JSON.stringify(state);
			if (key === last) return;
			last = key;
			api.collabPresence(projectId, state);
		}, 80);
		return () => clearInterval(timer);
	}, [projectId, page]);

	useEffect(
		() => () => {
			const { state, cursor } = presence.current;
			if (!state || useCollab.getState().status[projectId] !== "online") return;
			api.collabPresence(projectId, { ...state, ...cursor, away: true });
		},
		[projectId],
	);

	const geometry = useMemo(() => new CanvasGeometry(snapshot, roots, heights), [snapshot, roots, heights]);
	const assets = useStore((state) => state.assetVersions);
	const ghost = useStore((state) => state.ghost);
	const moving = useStore((state) => state.moving);
	const { photos, photoIds, htmlGeometry, largestPhoto, order } = useMemo(() => {
		const photos: string[] = [],
			html: string[] = [],
			order = new Map<string, number>();
		let largestPhoto = 0;
		for (const [index, id] of roots.entries()) {
			order.set(id, index);
			if (!photoOf(snapshot, id)) {
				html.push(id);
				continue;
			}
			photos.push(id);
			const box = geometry.bounds(id);
			if (box) largestPhoto = Math.max(largestPhoto, box.width, box.height);
		}
		return { photos, photoIds: new Set(photos), largestPhoto, order, htmlGeometry: photos.length ? new CanvasGeometry(snapshot, html, heights) : geometry };
	}, [geometry, snapshot, roots, heights]);
	const primary = selection.at(-1);
	let editing = primary;
	while (editing && snapshot.nodes.get(editing)?.parent) editing = snapshot.nodes.get(editing)?.parent;
	boardsCountRef.current = boards.length;
	const lastQuery = useRef<View | null>(null);
	const lastPaint = useRef({ zoom: NaN, percent: -1 });
	const rasterZoomRef = useRef(view.current.zoom);
	const mountFrame = useRef(0);
	const mountedRef = useRef<string[]>([]);
	refresh.current = () => {
		const camera = view.current,
			{ width, height } = canvasRect.current;
		const index = largestPhoto * camera.zoom * devicePixelRatio > SPRITE_MAX ? geometry : htmlGeometry;
		const near = index.query(camera, width, height, 0.35);
		const ids = near.filter((id) => {
			if (!photoIds.has(id) || id === editing || id === active) return true;
			const box = geometry.bounds(id);
			return !!box && Math.max(box.width, box.height) * camera.zoom * devicePixelRatio > SPRITE_MAX;
		});
		for (const id of [editing, active]) if (id && rootSet.has(id) && !ids.includes(id)) ids.push(id);
		if (photos.length && ids.length) {
			const html = new Set(ids);
			for (const id of html) {
				for (const box of [geometry.bounds(id), geometry.bounds(id, true)]) {
					if (!box) continue;
					for (const other of geometry.intersect(box.x + 0.001, box.y + 0.001, box.x + box.width - 0.001, box.y + box.height - 0.001)) {
						if (photoIds.has(other) && order.get(other)! > order.get(id)!) html.add(other);
					}
				}
			}
			ids.splice(0, ids.length, ...[...html].sort((a, b) => order.get(a)! - order.get(b)!));
		}
		const old = mountedRef.current;
		const keep = new Set(old);
		const desired = new Set(ids);
		const retained: string[] = [];
		const candidates = old.filter((id) => rootSet.has(id) && !photoIds.has(id) && !desired.has(id));
		if (candidates.length > 0) {
			const budget = Math.max(0, 32 - ids.length);
			if (interactingRef.current && budget > 0) {
				retained.push(...candidates.slice(0, budget));
			} else if (budget > 0) {
				const loose = new Set(htmlGeometry.query(camera, width, height, 0.85));
				for (const id of candidates) {
					if (loose.has(id) && retained.length < budget) retained.push(id);
				}
			}
		}
		const missing = ids.filter((id) => !keep.has(id));
		if (missing.length > 0) {
			const visible = new Set(index.query(camera, width, height));
			missing.sort((a, b) => Number(visible.has(b)) - Number(visible.has(a)));
			const batch = interactingRef.current ? 1 : 2;
			for (const id of missing.slice(0, batch)) keep.add(id);
			if (missing.length > batch && !mountFrame.current)
				mountFrame.current = requestAnimationFrame(() => {
					mountFrame.current = 0;
					refresh.current();
				});
		}
		if (editing) keep.add(editing);
		if (active) keep.add(active);
		const target = retained.length > 0 ? [...ids, ...retained].sort((a, b) => order.get(a)! - order.get(b)!) : ids;
		const next = target.filter((id) => keep.has(id));
		if (old.length === next.length && next.every((id, i) => old[i] === id)) return;
		mountedRef.current = next;
		setMounted(next);
	};
	function paint(next: View) {
		const transform = `translate(${next.x}px, ${next.y}px) scale(${next.zoom})`;
		const zoomChanged = lastPaint.current.zoom !== next.zoom;
		if (world.current) {
			world.current.style.transform = transform;
			if (zoomChanged) world.current.style.setProperty("--zoom", String(next.zoom));
		}
		if (boardsCountRef.current > 0 && boardsRef.current) {
			boardsRef.current.style.transform = transform;
			if (zoomChanged) boardsRef.current.style.setProperty("--zoom", String(next.zoom));
		}
		const grid = gridRef.current;
		if (grid) {
			const spacing = 24 * next.zoom * 4 ** Math.max(0, Math.ceil(Math.log(0.5 / next.zoom) / Math.log(4)));
			if (zoomChanged) grid.style.backgroundSize = `${spacing}px ${spacing}px`;
			grid.style.transform = `translate(${(((next.x + 128) % spacing) + spacing) % spacing}px,${(((next.y + 128) % spacing) + spacing) % spacing}px)`;
		}
		const pct = Math.round(next.zoom * 100);
		if (percent.current && pct !== lastPaint.current.percent) percent.current.textContent = pct + "%";
		lastPaint.current = { zoom: next.zoom, percent: pct };
		spriteLayer.paint(next);
	}
	function setView(next: View) {
		if (world.current) {
			const ratio = next.zoom / (rasterZoomRef.current || next.zoom);
			const fresh = !interactingRef.current || ratio > 1.15 || ratio < 0.5;
			const want = fresh ? "" : "transform";
			if (fresh) rasterZoomRef.current = next.zoom;
			if (world.current.style.willChange !== want) world.current.style.willChange = want;
		}
		view.current = next;
		views.set(projectId, next);
		paint(next);
		const previous = lastQuery.current,
			{ width, height } = canvasRect.current;
		if (
			!previous ||
			Math.abs(previous.zoom / next.zoom - 1) > 0.09 ||
			Math.abs(previous.x / previous.zoom - next.x / next.zoom) * next.zoom > width * 0.15 ||
			Math.abs(previous.y / previous.zoom - next.y / next.zoom) * next.zoom > height * 0.15
		) {
			lastQuery.current = next;
			refresh.current();
		}
		clearTimeout(settling.current);
		settling.current = window.setTimeout(() => {
			interactingRef.current = false;
			rasterZoomRef.current = view.current.zoom;
			if (world.current && world.current.style.willChange) world.current.style.willChange = "";
			spriteLayer.setInteracting(false);
			setHideTitles(view.current.zoom < 0.15);
			refresh.current();
		}, 180);
	}
	function queueView(next: View) {
		navigation.current++;
		pending.current = next;
		if (inputFrame.current) return;
		inputFrame.current = requestAnimationFrame(() => {
			inputFrame.current = 0;
			const queued = pending.current;
			pending.current = null;
			if (queued) {
				interactingRef.current = true;
				spriteLayer.setInteracting(true);
				setView(queued);
			}
		});
	}
	function panBy(dx: number, dy: number) {
		const v = pending.current ?? view.current;
		queueView({ ...v, x: v.x + dx, y: v.y + dy });
	}
	useLayoutEffect(() => {
		const el = ref.current,
			canvas = spriteCanvasRef.current;
		if (!el) return;
		spriteLayer.attach(canvas);
		const resize = () => {
			const { left, top, width, height } = el.getBoundingClientRect();
			canvasRect.current = { left, top, width, height };
			world.current?.style.setProperty("--canvas-pixel", `${1 / devicePixelRatio}px`);
			spriteLayer.resize(width, height);
			paint(view.current);
			refresh.current();
		};
		resize();
		const observer = new ResizeObserver(resize);
		observer.observe(el);
		return () => {
			observer.disconnect();
			cancelAnimationFrame(mountFrame.current);
			mountFrame.current = 0;
			cancelAnimationFrame(inputFrame.current);
			clearTimeout(settling.current);
			spriteLayer.setInteracting(false);
			spriteLayer.detach(canvas);
		};
	}, []);
	useLayoutEffect(() => {
		refresh.current();
		const stop = geometry.observe(() => refresh.current());
		const stopHtml = htmlGeometry !== geometry ? htmlGeometry.observe(() => refresh.current()) : null;
		return () => {
			stop();
			stopHtml?.();
		};
	}, [geometry, htmlGeometry, editing, active]);
	useLayoutEffect(() => {
		if (boards.length === 0 || !boardsRef.current) return;
		const { x, y, zoom } = view.current;
		boardsRef.current.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
		boardsRef.current.style.setProperty("--zoom", String(zoom));
	}, [boards.length]);
	useLayoutEffect(() => spriteLayer.scene({ ids: photos, snapshot, path: project?.path ?? "", versions: assets }), [photos, snapshot, project?.path, assets]);
	useLayoutEffect(() => spriteLayer.mask(new Set(mounted)), [mounted]);
	useLayoutEffect(() => spriteLayer.select(selection), [selection]);
	useLayoutEffect(() => spriteLayer.setMoving(moving), [moving]);
	function handlePan({ phase, x, y }: PanInput) {
		if (phase === "start") {
			useStore.setState({ following: null });
			useCollab.setState({ following: null });
			drag.current = { x, y };
			setPanning(true);
			return;
		}
		if (!drag.current) return;
		if (phase === "end") {
			drag.current = null;
			setPanning(false);
			return;
		}
		const dx = x - drag.current.x;
		const dy = y - drag.current.y;
		drag.current = { x, y };
		panBy(dx, dy);
	}

	function zoomAt(factor: number, clientX?: number, clientY?: number) {
		const rect = canvasRect.current.width > 0 ? canvasRect.current : ref.current?.getBoundingClientRect();
		if (!rect) return;
		const v = pending.current ?? view.current;
		const x = (clientX ?? rect.left + rect.width / 2) - rect.left,
			y = (clientY ?? rect.top + rect.height / 2) - rect.top;
		const zoom = Math.max(0.05, Math.min(4, v.zoom * factor));
		queueView({ zoom, x: x - ((x - v.x) * zoom) / v.zoom, y: y - ((y - v.y) * zoom) / v.zoom });
	}
	function handleWheel({ deltaX, deltaY, zoom, pinch, clientX, clientY }: WheelInput) {
		if (useStore.getState().following) useStore.setState({ following: null });
		if (useCollab.getState().following) useCollab.setState({ following: null });
		if (zoom) return zoomAt(Math.exp(-Math.max(-40, Math.min(40, deltaY)) * (pinch ? 0.01 : 0.0025)), clientX, clientY);
		panBy(-deltaX, -deltaY);
	}

	const wheel = useRef(handleWheel);
	wheel.current = handleWheel;
	const [frameEvents] = useState(() => ({
		onActivate: setActive,
	}));

	useEffect(() => {
		if (!menu.open) return;
		const close = () => setMenu((current) => ({ ...current, open: false }));
		const stop = useStore.subscribe((state, previous) => state.selection !== previous.selection && close());
		window.addEventListener("blur", close);
		return () => {
			stop();
			window.removeEventListener("blur", close);
		};
	}, [menu.open]);

	useEffect(() => {
		const element = ref.current;
		if (!element) return;
		const listener = (event: WheelEvent) => {
			event.preventDefault();
			const panel = event.target instanceof Element ? event.target.closest("[data-scroll]") : null;
			if (panel) {
				if (!event.ctrlKey && !event.metaKey) panel.querySelector("[data-scroll-area]")?.scrollBy(event.deltaX, event.deltaY);
				return;
			}
			setMenu((current) => (current.open ? { ...current, open: false } : current));
			wheel.current({
				deltaX: event.deltaX,
				deltaY: event.deltaY,
				zoom: event.ctrlKey || event.metaKey,
				pinch: event.ctrlKey,
				clientX: event.clientX,
				clientY: event.clientY,
			});
		};
		element.addEventListener("wheel", listener, { passive: false });
		return () => element.removeEventListener("wheel", listener);
	}, []);

	useEffect(() => {
		const typing = (event: KeyboardEvent) => {
			const origin = event.composedPath()[0];
			return origin instanceof Element && origin.closest("input, textarea, [contenteditable]");
		};
		const down = (event: KeyboardEvent) => {
			if (event.code === "KeyG" && event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && !typing(event)) {
				event.preventDefault();
				return toggleLayoutGrid();
			}
			if (event.code === "KeyA" && event.altKey && (event.metaKey || event.ctrlKey) && !event.shiftKey && !typing(event)) {
				event.preventDefault();
				return selectMatching();
			}
			if (event.code !== "Space" || typing(event)) return;
			event.preventDefault();
			setSpace(true);
		};
		const up = (event: KeyboardEvent) => event.code === "Space" && setSpace(false);
		const blur = () => setSpace(false);
		window.addEventListener("keydown", down);
		window.addEventListener("keyup", up);
		window.addEventListener("blur", blur);
		return () => {
			window.removeEventListener("keydown", down);
			window.removeEventListener("keyup", up);
			window.removeEventListener("blur", blur);
		};
	}, []);

	const fitPage = useRef(() => undefined as void);
	fitPage.current = () => fit();

	useEffect(() => {
		setActive("");
		if (!restored.current) return fitPage.current();
		restored.current = false;
	}, [page]);

	useEffect(() => {
		const frame = reveal && useStore.getState().snapshot.nodes.get(reveal.id)?.frame;
		const rect = ref.current?.getBoundingClientRect();
		if (!frame || !rect) return;
		const from = view.current;
		const zoom = Math.max(0.05, Math.min(from.zoom, (rect.width - 160) / frame.width, (rect.height - 160) / Math.max(frame.height, 400)));
		const to = { zoom, x: rect.width / 2 - (frame.x + frame.width / 2) * zoom, y: rect.height / 2 - (frame.y + Math.max(frame.height, 400) / 2) * zoom };
		const generation = ++navigation.current;
		const start = performance.now();
		let animation = 0;
		const step = (now: number) => {
			if (navigation.current !== generation) return;
			const t = Math.min(1, (now - start) / 400);
			const eased = 1 - (1 - t) ** 3;
			setView({ zoom: from.zoom + (to.zoom - from.zoom) * eased, x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased });
			if (t < 1) animation = requestAnimationFrame(step);
		};
		animation = requestAnimationFrame(step);
		return () => cancelAnimationFrame(animation);
	}, [reveal]);

	useEffect(() => {
		if (!followed) return;
		const { snapshot: latest, page: shown } = useStore.getState();
		const target = pageOf(latest, followed.root);
		const moved = target === shown ? {} : { page: target, selected: null, selection: [], part: null };
		useStore.setState({ ...moved, reveal: { id: followed.root, at: Date.now() } });
	}, [followed?.root]);

	useEffect(() => () => useCollab.setState({ following: null }), [projectId]);

	useEffect(() => {
		const rect = ref.current?.getBoundingClientRect();
		if (!leader || !rect) return;
		const { snapshot: latest, page: shown } = useStore.getState();
		if (leader.page && leader.page !== shown && latest.pages.some((item) => item.id === leader.page))
			useStore.setState({ page: leader.page, selected: null, selection: [], part: null });
		const from = view.current;
		let to: View;
		if (leader.view) {
			const zoom = Math.max(0.05, Math.min(4, rect.width / leader.view.width, rect.height / leader.view.height));
			to = {
				zoom,
				x: rect.width / 2 - (leader.view.x + leader.view.width / 2) * zoom,
				y: rect.height / 2 - (leader.view.y + leader.view.height / 2) * zoom,
			};
		} else if (leader.x != null && leader.y != null) {
			to = { zoom: from.zoom, x: rect.width / 2 - leader.x * from.zoom, y: rect.height / 2 - leader.y * from.zoom };
		} else return;
		const generation = ++navigation.current;
		const start = performance.now();
		let animation = 0;
		const step = (now: number) => {
			if (navigation.current !== generation) return;
			const t = Math.min(1, (now - start) / 300);
			const eased = 1 - (1 - t) ** 3;
			setView({ zoom: from.zoom + (to.zoom - from.zoom) * eased, x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased });
			if (t < 1) animation = requestAnimationFrame(step);
		};
		animation = requestAnimationFrame(step);
		return () => cancelAnimationFrame(animation);
	}, [leaderTarget]);

	function fit() {
		navigation.current++;
		pending.current = null;
		const rect = ref.current?.getBoundingClientRect();
		const bounds = geometry.extent;
		if (!rect || !bounds) return setView({ x: 80, y: 80, zoom: 0.5 });
		const zoom = Math.max(0.05, Math.min(1, (rect.width - 100) / Math.max(1, bounds.width), (rect.height - 100) / Math.max(1, bounds.height)));
		setView({ zoom, x: (rect.width - bounds.width * zoom) / 2 - bounds.x * zoom, y: (rect.height - bounds.height * zoom) / 2 - bounds.y * zoom });
	}

	function finishMarquee(box: NonNullable<typeof marquee>) {
		const container = ref.current?.getBoundingClientRect();
		if (!container) return;
		const left = Math.min(box.x, box.toX) + container.left;
		const right = Math.max(box.x, box.toX) + container.left;
		const top = Math.min(box.y, box.toY) + container.top;
		const bottom = Math.max(box.y, box.toY) + container.top;
		const { x, y, zoom } = view.current;
		if (right - left < 3 && bottom - top < 3) {
			const wx = (box.x - x) / zoom;
			const wy = (box.y - y) / zoom;
			const hit = spriteLayer.hit(wx, wy);
			if (hit) select(hit, null, box.additive);
			else if (!box.additive) select(null);
			return;
		}
		const worldLeft = (Math.min(box.x, box.toX) - x) / zoom;
		const worldRight = (Math.max(box.x, box.toX) - x) / zoom;
		const worldTop = (Math.min(box.y, box.toY) - y) / zoom;
		const worldBottom = (Math.max(box.y, box.toY) - y) / zoom;
		const hits = geometry.intersect(worldLeft, worldTop, worldRight, worldBottom);
		selectMany(box.additive ? [...new Set([...useStore.getState().selection, ...hits])] : hits);
	}

	const local = (event: React.PointerEvent) => {
		const rect = event.currentTarget.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	};

	const count = selection.length;
	const pickedRoots = selection.filter((id) => rootSet.has(id));
	const tidyTargets = pickedRoots.length > 1 ? pickedRoots : roots;
	const gridTargets = pickedRoots.length > 0 ? pickedRoots : roots;
	const slides = useMemo(() => roots.filter((id) => snapshot.nodes.get(id)?.kind === "slide"), [roots, snapshot]);
	const versionRoot = count === 1 && pickedRoots.length === 1 ? pickedRoots[0] : null;
	const layer = count > 0 && pickedRoots.length === 0;
	const pdfTargets = pickedRoots.length > 0 ? pickedRoots : slides;
	const store = menu.open ? storeShots(snapshot) : { sources: [], frames: [] };
	const filmable = pickedRoots.filter((id) => isFixed(snapshot.nodes.get(id)));
	const translatable = pickedRoots.filter((id) => snapshot.nodes.get(id)?.kind !== "component");
	const matching = menu.open ? matchingLayers() : [];

	return (
		<div
			ref={ref}
			className={cn("relative min-h-0 flex-1 cursor-default overflow-hidden bg-stage [contain:layout_paint]", space && "cursor-grab")}
			onContextMenu={(event) => {
				event.preventDefault();
				const rect = event.currentTarget.getBoundingClientRect();
				const { x, y, zoom } = view.current;
				const wx = (event.clientX - rect.left - x) / zoom;
				const wy = (event.clientY - rect.top - y) / zoom;
				const hit = event.target === event.currentTarget ? spriteLayer.hit(wx, wy) : null;
				if (hit && !useStore.getState().selection.includes(hit)) select(hit);
				setMenu({ open: true, x: event.clientX, y: event.clientY });
			}}
			onPointerDown={(event) => {
				const background = event.target === event.currentTarget;
				if (event.button === 1 || (event.button === 0 && space)) {
					event.preventDefault();
					event.currentTarget.setPointerCapture(event.pointerId);
					handlePan({ phase: "start", x: event.clientX, y: event.clientY });
					return;
				}
				if (event.button !== 0 || !background) return;
				const point = local(event);
				useComments.setState({ draft: null, open: null });
				event.currentTarget.setPointerCapture(event.pointerId);
				setMarquee({ x: point.x, y: point.y, toX: point.x, toY: point.y, additive: event.shiftKey || event.metaKey });
			}}
			onPointerMove={(event) => {
				if (drag.current) return handlePan({ phase: "move", x: event.clientX, y: event.clientY });
				if (!marquee) return;
				const point = local(event);
				setMarquee({ ...marquee, toX: point.x, toY: point.y });
			}}
			onPointerUp={(event) => {
				if (drag.current) return handlePan({ phase: "end", x: event.clientX, y: event.clientY });
				if (!marquee) return;
				finishMarquee(marquee);
				setMarquee(null);
			}}
		>
			<svg aria-hidden className="absolute size-0">
				<filter id="vision-protanopia">
					<feColorMatrix values="0.152286 1.052583 -0.204868 0 0 0.114503 0.786281 0.099216 0 0 -0.003882 -0.048116 1.051998 0 0 0 0 0 1 0" />
				</filter>
				<filter id="vision-deuteranopia">
					<feColorMatrix values="0.367322 0.860646 -0.227968 0 0 0.280085 0.672501 0.047413 0 0 -0.01182 0.04294 0.968881 0 0 0 0 0 1 0" />
				</filter>
				<filter id="vision-tritanopia">
					<feColorMatrix values="1.255528 -0.076749 -0.178779 0 0 -0.078411 0.930809 0.147602 0 0 0.004733 0.691367 0.3039 0 0 0 0 0 1 0" />
				</filter>
			</svg>
			<div
				ref={gridRef}
				data-grid
				className="pointer-events-none absolute -inset-32 will-change-transform"
				style={{
					backgroundImage: "radial-gradient(color-mix(in oklch, var(--foreground) 10%, transparent) 1px, transparent 1px)",
				}}
			/>
			<div className="pointer-events-none absolute inset-0 isolate z-0" style={{ filter: visions[vision].filter }}>
				<div ref={boardsRef} className={cn("absolute top-0 left-0 origin-top-left", boards.length > 0 ? "[transform:translateZ(0)]" : "hidden")}>
					{boards.map((board) => (
						<div
							key={`${board.x}:${board.y}`}
							className="absolute bg-white"
							style={{
								left: board.x,
								top: board.y,
								width: board.width,
								height: board.height,
								boxShadow: "0 0 0 calc(1px / var(--zoom)) var(--frame-edge)",
							}}
						>
							<div
								className="absolute bottom-full left-0 origin-bottom-left pb-1 text-xs whitespace-nowrap text-muted-foreground"
								style={{ transform: "scale(calc(1 / var(--zoom)))" }}
							>
								{t("Components")}
							</div>
						</div>
					))}
				</div>
				<canvas ref={spriteCanvasRef} className={cn("absolute inset-0 size-full", photos.length === 0 && "hidden")} />

				<div ref={world} data-world className="pointer-events-none absolute top-0 left-0 origin-top-left">
					<div className="pointer-events-auto">
						<div data-frames>
							{mounted.map((id) => {
								const interactive = id === editing || id === active;
								return (
									<Fragment key={id}>
										<Frame id={id} hideTitle={hideTitles} interactive={interactive} {...frameEvents} />
										{isResponsive(snapshot.nodes.get(id)) && (
											<Frame mobile id={id} hideTitle={hideTitles} interactive={interactive} {...frameEvents} />
										)}
									</Fragment>
								);
							})}
						</div>
						{ghost?.map((box, index) => (
							<div
								key={index}
								className="pointer-events-none absolute rounded-[calc(4px/var(--zoom))] bg-primary/10 shadow-[0_0_0_calc(1.5px/var(--zoom))_var(--primary)]"
								style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
							/>
						))}
						{flows && <FlowArrows page={page} />}
						<AgentCursors page={page} />
						<PeerCursors page={page} projectId={projectId} />
						<CommentPins page={page} projectId={projectId} />
						<Redlines />
					</div>
				</div>
			</div>

			{marquee && (
				<div
					data-marquee
					className="pointer-events-none absolute border border-primary bg-primary/10"
					style={{
						left: Math.min(marquee.x, marquee.toX),
						top: Math.min(marquee.y, marquee.toY),
						width: Math.abs(marquee.toX - marquee.x),
						height: Math.abs(marquee.toY - marquee.y),
					}}
				/>
			)}

			{(panning || space) && (
				<div
					className={cn("absolute inset-0 z-20", panning ? "cursor-grabbing" : "cursor-grab")}
					onPointerDown={(event) => {
						if (event.button !== 0 && event.button !== 1) return;
						event.preventDefault();
						event.stopPropagation();
						event.currentTarget.setPointerCapture(event.pointerId);
						handlePan({ phase: "start", x: event.clientX, y: event.clientY });
					}}
				/>
			)}

			<DropdownMenu open={menu.open} onOpenChange={(open) => setMenu((current) => ({ ...current, open }))}>
				<DropdownMenuContent
					anchor={{ getBoundingClientRect: () => DOMRect.fromRect({ x: menu.x, y: menu.y, width: 0, height: 0 }) }}
					sideOffset={2}
					className="w-max min-w-56 whitespace-nowrap"
				>
					{count > 0 && (
						<>
							<DropdownMenuGroup>
								<DropdownMenuLabel>{count === 1 ? t("1 selected") : t("{count} selected", { count })}</DropdownMenuLabel>
								{menu.open &&
									layerCommands
										.filter((group) => group.some((item) => item.enabled()))
										.map((group) => (
											<Fragment key={group[0].id}>
												{group
													.filter((item) => group[0].id === "copy" || item.enabled())
													.map((item) => (
														<DropdownMenuItem key={item.id} disabled={!item.enabled()} onClick={() => item.run()}>
															{item.label}
															{item.shortcut && <DropdownMenuShortcut>{item.shortcut}</DropdownMenuShortcut>}
														</DropdownMenuItem>
													))}
												<DropdownMenuSeparator />
											</Fragment>
										))}
								{!layer && (
									<DropdownMenuItem disabled={count !== 1} onClick={previewScreen}>
										<PlayIcon />
										{t("Preview")}
									</DropdownMenuItem>
								)}
								{!layer && (
									<DropdownMenuItem disabled={count !== 1} onClick={viewOnPhone}>
										<QrCodeIcon />
										{t("View on phone")}
									</DropdownMenuItem>
								)}
								{matching.length > 0 && (
									<DropdownMenuItem disabled={matching.length < 2} onClick={selectMatching}>
										<MousePointerClickIcon />
										{t("Select matching layers")}
										<DropdownMenuShortcut>⌥⌘A</DropdownMenuShortcut>
									</DropdownMenuItem>
								)}
								{menu.open && transformable() && (
									<DropdownMenuSub>
										<DropdownMenuSubTrigger>
											<RotateCwIcon />
											{t("Transform")}
										</DropdownMenuSubTrigger>
										<DropdownMenuSubContent className="w-max min-w-48 whitespace-nowrap">
											<DropdownMenuItem onClick={() => transformSelection("flip-x")}>
												<FlipHorizontal2Icon />
												{t("Flip horizontal")}
												<DropdownMenuShortcut>⇧H</DropdownMenuShortcut>
											</DropdownMenuItem>
											<DropdownMenuItem onClick={() => transformSelection("flip-y")}>
												<FlipVertical2Icon />
												{t("Flip vertical")}
												<DropdownMenuShortcut>⇧V</DropdownMenuShortcut>
											</DropdownMenuItem>
											<DropdownMenuItem onClick={() => transformSelection("rotate")}>
												<RotateCwIcon />
												{t("Rotate 90°")}
												<DropdownMenuShortcut>⇧R</DropdownMenuShortcut>
											</DropdownMenuItem>
										</DropdownMenuSubContent>
									</DropdownMenuSub>
								)}
								<DropdownMenuSub>
									<DropdownMenuSubTrigger>
										<CopyIcon />
										{t("Copy as")}
									</DropdownMenuSubTrigger>
									<DropdownMenuSubContent className="w-48">
										<DropdownMenuItem disabled={count !== 1} onClick={copySelection}>
											PNG
											<DropdownMenuShortcut>2x</DropdownMenuShortcut>
										</DropdownMenuItem>
										<DropdownMenuItem disabled={count !== 1} onClick={copySvg}>
											SVG
											<DropdownMenuShortcut className="tracking-normal">Figma</DropdownMenuShortcut>
										</DropdownMenuItem>
										{versionRoot && (
											<>
												<DropdownMenuSeparator />
												<DropdownMenuGroup>
													<DropdownMenuLabel>{t("Code")}</DropdownMenuLabel>
													<DropdownMenuItem onClick={() => exportCode(versionRoot, "react", false)}>React</DropdownMenuItem>
													<DropdownMenuItem onClick={() => exportCode(versionRoot, "vue", false)}>Vue</DropdownMenuItem>
													<DropdownMenuItem onClick={() => exportCode(versionRoot, "html", false)}>HTML</DropdownMenuItem>
												</DropdownMenuGroup>
											</>
										)}
									</DropdownMenuSubContent>
								</DropdownMenuSub>
								<DropdownMenuSub>
									<DropdownMenuSubTrigger>
										<DownloadIcon />
										{t("Export as")}
									</DropdownMenuSubTrigger>
									<DropdownMenuSubContent className="w-48">
										<DropdownMenuItem onClick={() => exportSelection("png")}>
											PNG
											<DropdownMenuShortcut>2x</DropdownMenuShortcut>
										</DropdownMenuItem>
										<DropdownMenuItem onClick={() => exportSelection("jpeg")}>
											JPG
											<DropdownMenuShortcut>2x</DropdownMenuShortcut>
										</DropdownMenuItem>
										<DropdownMenuItem onClick={() => exportSelection("svg")}>SVG</DropdownMenuItem>
										{pdfTargets.length > 0 && (
											<DropdownMenuItem onClick={() => exportPdf(pdfTargets)}>
												{pdfTargets === slides ? t("PDF (all slides)") : "PDF"}
											</DropdownMenuItem>
										)}
										{filmable.length > 0 && filmable.length === count && (
											<DropdownMenuItem onClick={() => setFilming(filmable)}>{t("Video…")}</DropdownMenuItem>
										)}
										{store.frames.length > 0 && <DropdownMenuItem onClick={exportStoreShots}>{t("Store screenshots…")}</DropdownMenuItem>}
										{versionRoot && (
											<>
												<DropdownMenuSeparator />
												<DropdownMenuGroup>
													<DropdownMenuLabel>{t("Code to folder")}</DropdownMenuLabel>
													<DropdownMenuItem onClick={() => exportCode(versionRoot, "react", true)}>React…</DropdownMenuItem>
													<DropdownMenuItem onClick={() => exportCode(versionRoot, "vue", true)}>Vue…</DropdownMenuItem>
													<DropdownMenuItem onClick={() => exportCode(versionRoot, "html", true)}>HTML…</DropdownMenuItem>
												</DropdownMenuGroup>
											</>
										)}
									</DropdownMenuSubContent>
								</DropdownMenuSub>
								{versionRoot && (
									<DropdownMenuItem onClick={() => checkAccessibility(versionRoot)}>
										<AccessibilityIcon />
										{t("Check accessibility")}
									</DropdownMenuItem>
								)}
								{versionRoot && (
									<DropdownMenuItem onClick={() => checkConsistency(versionRoot)}>
										<RulerIcon />
										{t("Check consistency")}
									</DropdownMenuItem>
								)}
								{versionRoot && (
									<DropdownMenuItem disabled={running} onClick={() => designStates(versionRoot)}>
										<CopyPlusIcon />
										{t("Design states")}
									</DropdownMenuItem>
								)}
								{filmable.length > 0 && filmable.length === count && (
									<DropdownMenuItem disabled={running} onClick={() => setMarketing(filmable)}>
										<SmartphoneIcon />
										{t("Store screenshots…")}
									</DropdownMenuItem>
								)}
								{store.sources.length > 0 && (
									<DropdownMenuItem onClick={refreshStoreShots}>
										<RefreshCwIcon />
										{t("Refresh store screenshots")}
									</DropdownMenuItem>
								)}
								{translatable.length > 0 && translatable.length === count && (
									<DropdownMenuItem disabled={running} onClick={() => setTranslating(translatable)}>
										<LanguagesIcon />
										{t("Translate…")}
									</DropdownMenuItem>
								)}
								{menu.open && imageTarget() && (
									<DropdownMenuSub>
										<DropdownMenuSubTrigger>
											<ImageIcon />
											{t("Image")}
										</DropdownMenuSubTrigger>
										<DropdownMenuSubContent className="w-48">
											{croppable() && (
												<DropdownMenuItem onClick={startCrop}>
													{t("Crop")}
													<DropdownMenuShortcut>↵</DropdownMenuShortcut>
												</DropdownMenuItem>
											)}
											<DropdownMenuItem onClick={() => editImage("remove-background")}>{t("Remove background")}</DropdownMenuItem>
											<DropdownMenuItem onClick={() => editImage("variations")}>{t("Variations…")}</DropdownMenuItem>
											<DropdownMenuItem onClick={vectorizeImage}>{t("Vectorize")}</DropdownMenuItem>
											<DropdownMenuSeparator />
											<DropdownMenuGroup>
												<DropdownMenuLabel>{t("Extend to")}</DropdownMenuLabel>
												{IMAGE_ASPECTS.map((aspect) => (
													<DropdownMenuItem key={aspect} onClick={() => editImage("extend", aspect)}>
														{aspect}
													</DropdownMenuItem>
												))}
											</DropdownMenuGroup>
										</DropdownMenuSubContent>
									</DropdownMenuSub>
								)}
								{versionRoot && (
									<DropdownMenuSub
										onOpenChange={(open) => {
											if (!open || !project) return;
											setVersions(null);
											api.frameVersions(project.id, versionRoot)
												.then(setVersions)
												.catch(() => setVersions([]));
										}}
									>
										<DropdownMenuSubTrigger>
											<HistoryIcon />
											{t("Version history")}
										</DropdownMenuSubTrigger>
										<DropdownMenuSubContent className="w-72">
											{versions === null && <DropdownMenuItem disabled>{t("Loading…")}</DropdownMenuItem>}
											{versions?.length === 0 && <DropdownMenuItem disabled>{t("No earlier versions")}</DropdownMenuItem>}
											{versions?.map((version) => (
												<DropdownMenuItem key={version.id} onClick={() => setComparison({ root: versionRoot, version })}>
													<span className="min-w-0 flex-1 truncate">{t("Before “{label}”", { label: version.label })}</span>
													<DropdownMenuShortcut>
														{new Date(version.created * 1000).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}
													</DropdownMenuShortcut>
												</DropdownMenuItem>
											))}
										</DropdownMenuSubContent>
									</DropdownMenuSub>
								)}
							</DropdownMenuGroup>
							<DropdownMenuSeparator />
						</>
					)}
					{count === 0 && pdfTargets.length > 0 && (
						<DropdownMenuItem onClick={() => exportPdf(pdfTargets)}>
							<DownloadIcon />
							{pdfTargets === slides ? t("Export slides as PDF") : t("Export as PDF")}
						</DropdownMenuItem>
					)}
					{!layer && (
						<DropdownMenuItem disabled={tidyTargets.length < 2} onClick={() => tidyUp(tidyTargets)}>
							<LayoutGridIcon />
							{tidyTargets === roots ? t("Tidy up page") : t("Tidy up selection")}
						</DropdownMenuItem>
					)}
					{!layer && (
						<DropdownMenuItem disabled={gridTargets.length === 0} onClick={() => toggleLayoutGrid(gridTargets)}>
							<Columns3Icon />
							{gridShown(gridTargets) ? t("Hide layout grid") : t("Show layout grid")}
							<DropdownMenuShortcut>⌃G</DropdownMenuShortcut>
						</DropdownMenuItem>
					)}
					{count > 0 && (
						<>
							{!layer && <DropdownMenuSeparator />}
							<DropdownMenuItem variant="destructive" onClick={deleteSelection}>
								<Trash2Icon />
								{t("Delete")}
								<DropdownMenuShortcut>⌫</DropdownMenuShortcut>
							</DropdownMenuItem>
						</>
					)}
				</DropdownMenuContent>
			</DropdownMenu>

			<CropBar />
			{following && (
				<div
					className="pointer-events-none absolute inset-0 z-30"
					style={{ boxShadow: `inset 0 0 0 2px ${agentColors[(followed?.slot ?? 0) % agentColors.length].css}` }}
				>
					<div
						className="pointer-events-auto absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full py-1 pr-1 pl-3 text-xs font-medium text-black shadow-sm"
						style={{ background: agentColors[(followed?.slot ?? 0) % agentColors.length].css }}
					>
						{followed?.label ? t("Following {name}", { name: followed.label }) : t("Following the agent")}
						<button
							type="button"
							className="rounded-full bg-black/10 px-2 py-0.5 hover:bg-black/20"
							onClick={() => useStore.setState({ following: null })}
						>
							{t("Stop")}
						</button>
					</div>
				</div>
			)}

			{leaderId && (
				<div className="pointer-events-none absolute inset-0 z-30" style={{ boxShadow: `inset 0 0 0 2px ${peerColor(leaderId)}` }}>
					<div
						className="pointer-events-auto absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full py-1 pr-1 pl-3 text-xs font-medium text-white shadow-sm"
						style={{ background: peerColor(leaderId) }}
					>
						{t("Following {name}", { name: leader?.name ?? t("Guest") })}
						<button
							type="button"
							className="rounded-full bg-white/20 px-2 py-0.5 hover:bg-white/30"
							onClick={() => useCollab.setState({ following: null })}
						>
							{t("Stop")}
						</button>
					</div>
				</div>
			)}

			{roots.length === 0 && (
				<Empty className="pointer-events-none absolute inset-0">
					<EmptyHeader>
						<EmptyTitle>{t("An empty canvas")}</EmptyTitle>
						<EmptyDescription>{t("Describe a landing page, an app screen, a dashboard or a deck in the agent panel.")}</EmptyDescription>
					</EmptyHeader>
				</Empty>
			)}

			<DropdownMenu>
				<DropdownMenuTrigger
					aria-label={t("Current page: {name}", { name: currentPage.name })}
					className="absolute top-3 left-4 z-10 flex h-9 transform-gpu max-w-[calc(100%-2rem)] items-center gap-2 rounded-full border bg-background pr-2.5 pl-3 text-sm transition-colors duration-150 ease-out hover:bg-muted dark:bg-card"
				>
					<FileIcon className="size-4 shrink-0 text-muted-foreground" />
					<span className="truncate font-medium">{currentPage.name}</span>
					<span className="shrink-0 text-muted-foreground">{roots.length === 1 ? t("1 frame") : t("{count} frames", { count: roots.length })}</span>
					<ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start" className="w-56">
					<DropdownMenuGroup>
						<DropdownMenuLabel>{t("Pages")}</DropdownMenuLabel>
						{snapshot.pages.map((item) => (
							<DropdownMenuItem key={item.id} onClick={() => setPage(item.id)}>
								<FileIcon />
								<span className="min-w-0 flex-1 truncate">{item.name}</span>
								{item.id === page && <CheckIcon />}
							</DropdownMenuItem>
						))}
					</DropdownMenuGroup>
				</DropdownMenuContent>
			</DropdownMenu>

			<CommentBar />
			<AccessibilityPanel />
			<CompareDialog comparison={comparison} onClose={() => setComparison(null)} />
			<TranslateDialog roots={translating} onClose={() => setTranslating(null)} />
			<VideoDialog roots={filming} onClose={() => setFilming(null)} />
			<StoreDialog roots={marketing} onClose={() => setMarketing(null)} />
			<ImageVariationsDialog />

			<div className="absolute right-4 bottom-4 z-10 flex h-9 transform-gpu items-center gap-0.5 rounded-full border bg-background px-1 text-sm dark:bg-card">
				<Button
					variant="ghost"
					size="icon-sm"
					className={cn("rounded-full text-muted-foreground", commenting && "bg-selected text-selected-foreground")}
					aria-label={t("Comment (C)")}
					aria-pressed={commenting}
					title={t("Comment (C)")}
					onClick={() => toggleComments()}
				>
					<MessageSquarePlusIcon />
				</Button>
				<Button
					variant="ghost"
					size="icon-sm"
					className={cn("rounded-full text-muted-foreground", flows && "bg-selected text-selected-foreground")}
					aria-label={t("Show prototype links")}
					aria-pressed={flows}
					title={t("Show prototype links")}
					onClick={toggleFlows}
				>
					<LinkIcon />
				</Button>
				<DropdownMenu>
					<DropdownMenuTrigger
						render={
							<Button
								variant="ghost"
								size="icon-sm"
								className={cn("rounded-full text-muted-foreground", vision !== "none" && "bg-selected text-selected-foreground")}
								aria-label={t("Vision simulation")}
								title={t("Vision simulation")}
							/>
						}
					>
						<EyeIcon />
					</DropdownMenuTrigger>
					<DropdownMenuContent side="top" align="end" className="w-48">
						<DropdownMenuRadioGroup value={vision} onValueChange={changeVision}>
							<DropdownMenuLabel>{t("Simulate")}</DropdownMenuLabel>
							{(Object.keys(visions) as Vision[]).map((key) => (
								<DropdownMenuRadioItem key={key} value={key}>
									{visions[key].label}
								</DropdownMenuRadioItem>
							))}
						</DropdownMenuRadioGroup>
					</DropdownMenuContent>
				</DropdownMenu>
				<span className="mx-0.5 h-4 w-px bg-border" />
				<Button variant="ghost" size="icon-sm" className="rounded-full text-muted-foreground" aria-label={t("Zoom out")} onClick={() => zoomAt(0.8)}>
					<MinusIcon />
				</Button>
				<span ref={percent} className="w-11 text-center tabular-nums" />
				<Button variant="ghost" size="icon-sm" className="rounded-full text-muted-foreground" aria-label={t("Zoom in")} onClick={() => zoomAt(1.25)}>
					<PlusIcon />
				</Button>
				<span className="mx-0.5 h-4 w-px bg-border" />
				<Button variant="ghost" size="icon-sm" className="rounded-full text-muted-foreground" aria-label={t("Zoom to fit")} onClick={fit}>
					<ScanIcon />
				</Button>
			</div>
			{import.meta.env.DEV && <FrameRate />}
		</div>
	);
}

function FrameRate() {
	const ref = useRef<HTMLSpanElement>(null);

	useEffect(() => {
		let frame = 0;
		let count = 0;
		let slowest = 0;
		let last = performance.now();
		let since = last;
		let seen = "";
		const tick = (now: number) => {
			count++;
			slowest = Math.max(slowest, now - last);
			last = now;
			if (now - since >= 500) {
				const view = document.querySelector<HTMLElement>("[data-world]")?.style.transform ?? "";
				if (ref.current && view !== seen) ref.current.textContent = `${Math.round((count * 1000) / (now - since))} fps · ${Math.round(slowest)} ms`;
				seen = view;
				count = 0;
				slowest = 0;
				since = now;
			}
			frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, []);

	return (
		<span
			ref={ref}
			data-frame-rate
			className="pointer-events-none absolute top-3 right-4 z-10 flex h-9 transform-gpu items-center rounded-full border bg-background px-3 text-sm text-muted-foreground tabular-nums dark:bg-card"
		/>
	);
}
