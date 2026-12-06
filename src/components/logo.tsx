import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
	return (
		<svg viewBox="-1 0 78 80" fill="currentColor" aria-hidden="true" className={cn("size-5", className)}>
			<path d="M-0.75 0.75H12.75V14.25H-0.75ZM1.75 3.25V11.75H10.25V3.25ZM53.75 0.75H67.25V14.25H53.75ZM56.25 3.25V11.75H64.75V3.25ZM-0.75 55.25H12.75V68.75H-0.75ZM1.75 57.75V66.25H10.25V57.75ZM11.5 7.5H55V15.5H11.5ZM11.5 54H52.5V62H11.5ZM6 13H14V56.5H6ZM52.5 13H60.5V54H52.5Z" />
			<path d="M60.5 62L61.5 77L65.5 73L69.5 79L72.5 77L68.5 71.5L74 71Z" />
		</svg>
	);
}
