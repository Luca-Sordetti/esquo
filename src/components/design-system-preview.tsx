import type { DesignSystem } from "@/lib/api";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

export function DesignSystemPreview({ system, className }: { system: DesignSystem; className?: string }) {
	const { tokens } = system;
	const colors = Object.entries(tokens)
		.filter(([name]) => name.startsWith("--color-"))
		.map(([, value]) => value);
	const font = tokens["--font-display"] ?? tokens["--font-sans"];
	const background = tokens["--color-background"] ?? "#ffffff";
	const foreground = tokens["--color-foreground"] ?? "#0a0a0a";
	const primary = tokens["--color-primary"] ?? colors[0] ?? "#0a0a0a";

	return (
		<div className={cn("flex flex-col justify-between gap-3 p-4", className)} style={{ background, color: foreground }}>
			<div className="flex items-baseline justify-between gap-3">
				<span className="text-3xl font-semibold" style={{ fontFamily: font }}>
					Aa
				</span>
				<span
					className="truncate px-3 py-1 text-xs font-medium"
					style={{
						background: primary,
						color: tokens["--color-primary-foreground"] ?? "#ffffff",
						borderRadius: tokens["--radius-control"] ?? "6px",
						fontFamily: tokens["--font-sans"],
					}}
				>
					{t("Button")}
				</span>
			</div>
			<div className="flex flex-wrap gap-1.5">
				{colors.slice(0, 10).map((color, index) => (
					<span key={index} className="size-5 rounded-full ring-1 ring-black/10" style={{ background: color }} />
				))}
			</div>
		</div>
	);
}
