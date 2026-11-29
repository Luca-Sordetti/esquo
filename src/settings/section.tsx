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
		<div className="flex flex-col gap-6">
			<div className="flex items-start justify-between gap-4 pr-8">
				<div className="flex flex-col gap-1">
					<DialogTitle className="text-base">{title}</DialogTitle>
					<DialogDescription>{description}</DialogDescription>
				</div>
				<div className="flex shrink-0 items-center gap-1.5">{actions}</div>
			</div>
			{children}
		</div>
	);
}
