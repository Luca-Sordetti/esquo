import { listen } from "@tauri-apps/api/event";
import { ArrowLeftIcon, ArrowRightIcon, RotateCwIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { GlobeIcon, XIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { api, errorMessage } from "@/lib/api";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

export const useBrowser = create<{ open: boolean }>(() => ({ open: false }));

export function useUrlImports() {
	useEffect(() => {
		const imported = listen<{ project: string; root: string; name: string }>("url-imported", ({ payload }) => {
			toast.add({ title: t("Imported {name}", { name: payload.name }), type: "success" });
			if (useStore.getState().project?.id !== payload.project) return;
			const reveal = () => {
				if (!useStore.getState().snapshot.nodes.has(payload.root)) return false;
				useStore.getState().revealNode(payload.root);
				return true;
			};
			if (reveal()) return;
			const stop = useStore.subscribe(() => reveal() && stop());
			setTimeout(stop, 5000);
		});
		return () => {
			imported.then((stop) => stop());
		};
	}, []);
}

export function ImportBrowser({ projectId }: { projectId: string }) {
	const open = useBrowser((state) => state.open);
	const viewport = useRef<HTMLDivElement>(null);
	const [address, setAddress] = useState("");
	const [started, setStarted] = useState(false);
	const [loading, setLoading] = useState(false);
	const [importing, setImporting] = useState(false);

	useEffect(() => {
		const page = listen<{ url: string; loading: boolean }>("browser-page", ({ payload }) => {
			setAddress(payload.url);
			setLoading(payload.loading);
		});
		return () => {
			page.then((stop) => stop());
		};
	}, []);

	useEffect(() => {
		if (!started) return;
		const element = viewport.current;
		if (!element) return;
		const sync = () => {
			const rect = element.getBoundingClientRect();
			api.browserBounds({ x: rect.left, y: rect.top, width: rect.width, height: rect.height }).catch(() => {});
		};
		const observer = new ResizeObserver(sync);
		observer.observe(element);
		window.addEventListener("resize", sync);
		return () => {
			observer.disconnect();
			window.removeEventListener("resize", sync);
		};
	}, [started]);

	useEffect(() => {
		if (open) return;
		setStarted(false);
		setLoading(false);
		api.browserClose();
	}, [open]);

	useEffect(
		() => () => {
			useBrowser.setState({ open: false });
			api.browserClose();
		},
		[projectId],
	);

	async function go(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const element = viewport.current;
		if (!element || !address.trim()) return;
		try {
			if (started) return await api.browserNavigate("go", address);
			const rect = element.getBoundingClientRect();
			const { project, page } = useStore.getState();
			await api.browserOpen(projectId, project?.id === projectId ? page : null, address, {
				x: rect.left,
				y: rect.top,
				width: rect.width,
				height: rect.height,
			});
			setStarted(true);
		} catch (error) {
			toast.add({ title: t("Could not open the page"), description: errorMessage(error), type: "error" });
		}
	}

	async function importPage() {
		setImporting(true);
		try {
			await api.browserImport();
		} catch (error) {
			toast.add({ title: t("Could not import the page"), description: errorMessage(error), type: "error" });
		} finally {
			setImporting(false);
		}
	}

	return (
		<aside
			aria-label={t("Import from URL")}
			inert={!open}
			className={cn(
				"absolute inset-y-0 right-0 z-30 flex w-[min(1000px,70vw)] flex-col border-l bg-background shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
				open ? "translate-x-0" : "translate-x-full",
			)}
		>
			<form onSubmit={go} className="flex h-12 shrink-0 items-center gap-1 border-b px-2">
				<Button type="button" variant="ghost" size="icon-sm" aria-label={t("Back")} disabled={!started} onClick={() => api.browserNavigate("back")}>
					<ArrowLeftIcon />
				</Button>
				<Button
					type="button"
					variant="ghost"
					size="icon-sm"
					aria-label={t("Forward")}
					disabled={!started}
					onClick={() => api.browserNavigate("forward")}
				>
					<ArrowRightIcon />
				</Button>
				<Button type="button" variant="ghost" size="icon-sm" aria-label={t("Reload")} disabled={!started} onClick={() => api.browserNavigate("reload")}>
					{loading ? <Spinner /> : <RotateCwIcon />}
				</Button>
				<Input
					value={address}
					onChange={(event) => setAddress(event.target.value)}
					onFocus={(event) => event.target.select()}
					required
					placeholder={t("Website address, e.g. example.com")}
					className="mx-1 h-8 flex-1"
				/>
				<Button type="button" size="sm" disabled={!started || importing} onClick={importPage}>
					{importing && <Spinner />}
					{t("Import this page")}
				</Button>
				<Button type="button" variant="ghost" size="icon-sm" aria-label={t("Close")} onClick={() => useBrowser.setState({ open: false })}>
					<XIcon />
				</Button>
			</form>
			<div ref={viewport} className="relative min-h-0 flex-1 bg-muted/40">
				{!started && (
					<div className="flex h-full flex-col items-center justify-center gap-2 px-8 text-center text-sm text-muted-foreground">
						<GlobeIcon className="size-6" />
						<p className="max-w-80">
							{t(
								"Open a page, sign in or close banners if needed, then click Import this page. Its desktop and mobile layouts and hover states become an editable screen.",
							)}
						</p>
					</div>
				)}
			</div>
		</aside>
	);
}
