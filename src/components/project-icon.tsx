import { convertFileSrc } from "@tauri-apps/api/core";
import type { ProjectMeta } from "@/lib/api";
import { cn } from "@/lib/utils";

export function ProjectIcon({ project, className }: { project: ProjectMeta; className?: string }) {
	if (project.icon) {
		return <img src={convertFileSrc(`${project.path}/${project.icon}`)} alt="" className={cn("size-8 shrink-0 rounded-lg object-cover", className)} />;
	}

	return (
		<div
			className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-sm font-medium text-secondary-foreground", className)}
		>
			{project.name.trim().charAt(0).toUpperCase() || "?"}
		</div>
	);
}
