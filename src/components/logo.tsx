import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cn("size-5", className)}>
			<path d="M3 8V3h5M16 3h5v5M3 16v5h5" stroke="currentColor" strokeWidth="2.25" strokeLinecap="square" />
			<path d="M11.5 11.5 21.5 15.2l-4.4 1.9-1.9 4.4z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
			<path d="M8.5 5.5c.35 1.75 1.25 2.65 3 3-1.75.35-2.65 1.25-3 3-.35-1.75-1.25-2.65-3-3 1.75-.35 2.65-1.25 3-3z" fill="#FF5B1F" />
		</svg>
	);
}
