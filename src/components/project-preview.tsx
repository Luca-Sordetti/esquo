import { convertFileSrc } from "@tauri-apps/api/core";
import tailwind from "@tailwindcss/browser?raw";
import { useEffect, useRef, useState } from "react";
import { ProjectIcon } from "@/components/project-icon";
import type { ProjectMeta } from "@/lib/api";

type Preview = { width: number; html: string; theme?: string; dark?: boolean };

export function ProjectPreview({ project }: { project: ProjectMeta }) {
	const ref = useRef<HTMLDivElement>(null);
	const [preview, setPreview] = useState<Preview | null>(null);
	const [width, setWidth] = useState(0);

	useEffect(() => {
		fetch(`${convertFileSrc(`${project.path}/preview.json`)}?v=${project.updated}`)
			.then((response) => (response.ok ? response.json() : null))
			.then((data: Preview | null) => {
				if (!data) return setPreview(null);
				const body = new DOMParser().parseFromString(data.html, "text/html").body;
				for (const element of body.querySelectorAll("[src^='assets/']"))
					element.setAttribute("src", convertFileSrc(`${project.path}/${element.getAttribute("src")}`));
				setPreview({ width: data.width, html: body.innerHTML, theme: data.theme, dark: data.dark });
			})
			.catch(() => setPreview(null));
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
					srcDoc={`<!doctype html><html${preview.dark ? ' class="dark"' : ""}><head><meta charset="utf-8" /><style>html,body{margin:0;overflow:hidden}</style><style type="text/tailwindcss">${preview.theme ?? ""}</style><script>${tailwind.replaceAll("</script", "<\\/script")}</script></head><body>${preview.html}</body></html>`}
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
