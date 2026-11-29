import { SidebarHeader } from "@/components/ui/sidebar";

export function PanelHeader({ title, action, children }: { title: string; action?: React.ReactNode; children?: React.ReactNode }) {
	return (
		<SidebarHeader className="gap-3 p-3">
			<div className="flex h-7 items-center justify-between gap-2 px-1">
				<div className="truncate text-base font-medium">{title}</div>
				<div className="flex items-center gap-1">{action}</div>
			</div>
			{children && <div className="flex flex-col gap-2">{children}</div>}
		</SidebarHeader>
	);
}
