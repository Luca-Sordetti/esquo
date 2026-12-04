import { DialogDescription, DialogTitle } from "@/components/ui/dialog";

export function SettingsSection({
	title,
	description,
	actions,
	children,
}: {
	title: string;
	description: string;
	actions?: React.ReactNode;
	children: React.ReactNode;
}) {
	return (
		<div className="flex flex-col gap-8">
			<div className="flex items-start justify-between gap-6">
				<div className="min-w-0">
					<DialogTitle className="text-[20px] font-semibold tracking-tight">{title}</DialogTitle>
					<DialogDescription className="mt-1 max-w-md text-[14px] text-muted-foreground text-pretty">{description}</DialogDescription>
				</div>
				<div className="flex shrink-0 items-center gap-2">{actions}</div>
			</div>
			{children}
		</div>
	);
}
