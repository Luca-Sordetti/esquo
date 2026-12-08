import { convertFileSrc } from "@tauri-apps/api/core";
import { previewCss } from "@/canvas/styles";
import { useEffect, useRef, useState } from "react";
import { ProjectIcon } from "@/components/project-icon";
import type { ProjectMeta } from "@/lib/api";

type Preview = { width: number; html: string; theme?: string; dark?: boolean; class?: string };

type Card = { width: number; document: string };
const cards = new Map<string, { updated: number; card: Card }>();
let preparing = Promise.resolve();

export function ProjectPreview({ project }: { project: ProjectMeta }) {
	const ref = useRef<HTMLDivElement>(null);
	const [preview, setPreview] = useState<Card | null>(null);
	const [width, setWidth] = useState(0);

	useEffect(() => {
		const host = ref.current;
		if (!host) return;
		let generation = 0;
		const observer = new IntersectionObserver(
			([entry]) => {
				const current = ++generation;
				if (!entry.isIntersecting) {
					setPreview(null);
					return;
				}
				preparing = preparing
					.then(async () => {
						if (current !== generation) return;
						await new Promise<void>((resolve) => {
							if (typeof requestIdleCallback === "function") requestIdleCallback(() => resolve(), { timeout: 150 });
							else setTimeout(resolve, 16);
						});
						if (current !== generation) return;
						const cached = cards.get(project.path);
						if (cached?.updated === project.updated) {
							setPreview(cached.card);
							return;
						}
						const response = await fetch(`${convertFileSrc(`${project.path}/preview.json`)}?v=${project.updated}`);
						if (!response.ok || current !== generation) return;
						const data: Preview = await response.json();
						if (!(data.width > 0) || !data.html || current !== generation) return;
						const template = document.createElement("template");
						template.innerHTML = data.html;
						const classes = new Set<string>();
						for (const element of template.content.querySelectorAll("[class]")) for (const name of element.classList) classes.add(name);
						for (const element of template.content.querySelectorAll("[src^='assets/']"))
							element.setAttribute("src", convertFileSrc(`${project.path}/${element.getAttribute("src")}`));
						for (const element of template.content.querySelectorAll("script,iframe,object,embed,animate,animateMotion,animateTransform,set"))
							element.remove();
						for (const element of template.content.querySelectorAll("[autoplay]")) element.removeAttribute("autoplay");
						const css = await previewCss(data.theme ?? "", classes);
						if (current !== generation) return;
						const card = {
							width: data.width,
							document: `<!doctype html><html class="${data.class ?? (data.dark ? "dark" : "")}"><head><meta charset="utf-8"><style>${css.replace(/<\/style/gi, "<\\/style")}</style><style>html,body{margin:0;overflow:hidden}*,*::before,*::after{animation-play-state:paused!important}</style></head><body>${template.innerHTML}</body></html>`,
						};
						cards.delete(project.path);
						cards.set(project.path, { updated: project.updated, card });
						if (cards.size > 32) cards.delete(cards.keys().next().value!);
						setPreview(card);
					})
					.catch(() => {
						if (current === generation) setPreview(null);
					});
			},
			{ rootMargin: "80px" },
		);
		setPreview(null);
		observer.observe(host);
		return () => {
			++generation;
			observer.disconnect();
		};
	}, [project.path, project.updated]);

	useEffect(() => {
		const element = ref.current;
		if (!element) return;
		const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
		observer.observe(element);
		return () => observer.disconnect();
	}, []);

	const scale = preview ? width / preview.width : 1;

	return (
		<div ref={ref} className="relative aspect-16/10 overflow-hidden bg-muted/40 after:absolute after:inset-0">
			{preview ? (
				<iframe
					title={project.name}
					loading="lazy"
					tabIndex={-1}
					sandbox="allow-same-origin"
					srcDoc={preview.document}
					className="pointer-events-none absolute top-0 left-0 origin-top-left bg-white animate-in fade-in-0 duration-300"
					style={{ width: preview.width, height: (preview.width * 10) / 16, transform: `scale(${scale})` }}
				/>
			) : (
				<div className="flex h-full items-center justify-center">
					<ProjectIcon project={project} className="size-12 rounded-xl text-lg" />
				</div>
			)}
		</div>
	);
}
